import pool from "../config/db.js";
import { v4 as uuidv4 } from "uuid";
import {
    assertTenantPayoutProfileComplete,
    payoutProfileToSnapshot,
    payoutSnapshotToProfile,
} from "./payoutProfile.js";
import {
    executePaystackWithdrawal,
    applyPaystackTransferResult,
} from "../services/paystackPayout.js";
import {
    getMaxWithdrawalAmount,
    getMinWithdrawalAmount,
    getWithdrawalLimits,
    isAutoWithdrawalEnabled,
    isPaystackConfigured,
} from "../services/paymentGateway.js";

const SUCCESS_STATUSES = new Set(["success", "paid", "completed"]);
const RESERVED_SETTLEMENT_STATUSES = new Set(["requested", "pending", "processing"]);
function settlementChangedError() {
    const err = new Error("This withdrawal was just updated by someone else. Refresh and try again.");
    err.status = 409;
    return err;
}

function toMoney(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100) / 100;
}

function assertWithdrawalAmountWithinCaps(amount) {
    const minAmount = getMinWithdrawalAmount();
    const maxAmount = getMaxWithdrawalAmount();
    if (amount < minAmount) {
        throw new Error(`Minimum withdrawal amount is GHS ${minAmount.toFixed(2)}.`);
    }
    if (maxAmount != null && amount > maxAmount + 0.001) {
        throw new Error(`Maximum withdrawal amount is GHS ${maxAmount.toFixed(2)}.`);
    }
}

/**
 * Runs fn(client) in a transaction holding the tenant's settlement lock, so a balance check and
 * the withdrawal it allows can't interleave with another request for the same shop.
 */
async function withTenantSettlementLock(tenantId, fn) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`tenant_settlement:${tenantId}`]);
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
    } finally {
        client.release();
    }
}

/**
 * MoMo refunds are paid from Shopynn's Paystack balance, so the shop must still hold enough
 * unwithdrawn collections to cover one. Call inside the return's transaction: the lock is held
 * until it commits, so a withdrawal can't take the same money in between.
 */
export const assertGatewayRefundCovered = async (client, tenantId, amount) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`tenant_settlement:${tenantId}`]);
    const summary = await getTenantSettlementSummaryService(tenantId, client);
    if (toMoney(amount) > summary.available_balance + 0.01) {
        const err = new Error(
            `Your Shopynn balance (GHS ${summary.available_balance.toFixed(2)}) can't cover this MoMo refund because the money has already been withdrawn or is being withdrawn. Refund in cash or store credit instead.`
        );
        err.status = 400;
        err.code = "MOMO_REFUND_EXCEEDS_BALANCE";
        throw err;
    }
};

async function sumDigitalCollections(tenantId, db = pool) {
    const res = await db.query(
        `SELECT COALESCE(SUM(
            CASE
              WHEN lower(coalesce(p.fee_payer, 'customer')) = 'shop'
                THEN GREATEST(0, coalesce(p.face_amount, p.amount) - coalesce(p.fee_amount, 0))
              WHEN p.face_amount IS NOT NULL THEN p.face_amount
              ELSE p.amount
            END
         ), 0)::numeric AS total
         FROM payments p
         WHERE p.tenant_id = $1
           AND (p.order_id IS NOT NULL OR p.sale_id IS NOT NULL)
           AND lower(coalesce(p.status, '')) = ANY($2::text[])
           AND lower(coalesce(p.payment_method_type, '')) <> 'cash'`,
        [tenantId, [...SUCCESS_STATUSES]]
    );
    return toMoney(res.rows[0]?.total);
}

/**
 * MoMo/card refunds are paid back through Shopynn's Paystack balance, so they come out of what the
 * shop can withdraw. Cash and store-credit refunds don't touch collected funds. Pending refunds count
 * too: the money may already be on its way back to the customer.
 */
async function sumGatewayRefunds(tenantId, db = pool) {
    const res = await db.query(
        `SELECT COALESCE(SUM(refund_amount), 0)::numeric AS total
         FROM returns
         WHERE tenant_id = $1
           AND status = 'completed'
           AND lower(coalesce(refund_method, '')) = 'momo'
           AND lower(coalesce(refund_status, '')) IN ('pending', 'completed')`,
        [tenantId]
    );
    return toMoney(res.rows[0]?.total);
}

async function sumSettlements(tenantId, statuses, db = pool) {
    const list = [...statuses];
    const res = await db.query(
        `SELECT COALESCE(SUM(amount), 0)::numeric AS total
         FROM tenant_settlements
         WHERE tenant_id = $1
           AND lower(status) = ANY($2::text[])`,
        [tenantId, list]
    );
    return toMoney(res.rows[0]?.total);
}

export const getTenantSettlementSummaryService = async (tenantId, db = pool) => {
    // Sequential: a transaction client can't run queries in parallel.
    const grossCollected = await sumDigitalCollections(tenantId, db);
    const momoRefunded = await sumGatewayRefunds(tenantId, db);
    const settledPaid = await sumSettlements(tenantId, ["paid"], db);
    const reservedPending = await sumSettlements(tenantId, [...RESERVED_SETTLEMENT_STATUSES], db);
    const digitalCollected = toMoney(Math.max(0, grossCollected - momoRefunded));
    const availableBalance = toMoney(Math.max(0, digitalCollected - settledPaid - reservedPending));
    const limits = getWithdrawalLimits();
    return {
        digital_collected: digitalCollected,
        momo_refunded: momoRefunded,
        settled_paid: settledPaid,
        pending_settlements: reservedPending,
        available_balance: availableBalance,
        currency: "GHS",
        min_withdrawal: limits.min_amount,
        max_withdrawal: limits.max_amount,
        auto_withdrawal: limits.auto_withdrawal,
    };
};

export const listTenantSettlementsService = async (tenantId, { limit = 50 } = {}) => {
    const cap = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const res = await pool.query(
        `SELECT ts.id, ts.tenant_id, ts.amount, ts.currency, ts.status, ts.note, ts.payout_reference,
                ts.source, ts.requested_by, ts.payout_snapshot, ts.rejection_reason,
                ts.payout_channel, ts.paystack_transfer_code, ts.paystack_transfer_reference,
                ts.created_by, ts.paid_by, ts.paid_at, ts.created_at, ts.updated_at,
                u.first_name AS created_by_first_name, u.last_name AS created_by_last_name,
                pu.first_name AS paid_by_first_name, pu.last_name AS paid_by_last_name,
                ru.first_name AS requested_by_first_name, ru.last_name AS requested_by_last_name
         FROM tenant_settlements ts
         LEFT JOIN users u ON u.id = ts.created_by
         LEFT JOIN users pu ON pu.id = ts.paid_by
         LEFT JOIN users ru ON ru.id = ts.requested_by
         WHERE ts.tenant_id = $1
         ORDER BY ts.created_at DESC
         LIMIT $2`,
        [tenantId, cap]
    );
    return res.rows;
};

export const createTenantSettlementService = async (user, tenantId, body = {}) => {
    const amount = toMoney(body.amount);
    if (!amount || amount <= 0) {
        throw new Error("Settlement amount must be greater than zero.");
    }
    assertWithdrawalAmountWithinCaps(amount);
    const note = body.note != null ? String(body.note).trim() : "";
    return withTenantSettlementLock(tenantId, async (db) => {
        const summary = await getTenantSettlementSummaryService(tenantId, db);
        const available = toMoney(summary.available_balance);
        if (available <= 0) {
            throw new Error("No available balance to pay out.");
        }
        if (amount > available + 0.01) {
            throw new Error(
                `Amount exceeds available balance (GHS ${available.toFixed(2)}).`
            );
        }
        const res = await db.query(
            `INSERT INTO tenant_settlements (
                id, tenant_id, amount, currency, status, note, source, created_by, created_at, updated_at
             ) VALUES ($1, $2, $3, 'GHS', 'pending', $4, 'admin', $5, now(), now())
             RETURNING *`,
            [uuidv4(), tenantId, amount, note || null, user?.id || null]
        );
        return res.rows[0];
    });
};

async function assertNoInFlightMerchantWithdrawal(tenantId, db = pool) {
    const res = await db.query(
        `SELECT id FROM tenant_settlements
         WHERE tenant_id = $1
           AND source = 'merchant'
           AND lower(status) = ANY($2::text[])
         LIMIT 1`,
        [tenantId, ["requested", "pending", "processing"]]
    );
    if (res.rows[0]) {
        throw new Error("You already have a withdrawal in progress. Wait for it to complete before requesting another.");
    }
}

export const requestMerchantWithdrawalService = async (user, tenantId, body = {}) => {
    const amount = toMoney(body.amount);
    if (!amount || amount <= 0) {
        throw new Error("Withdrawal amount must be greater than zero.");
    }
    assertWithdrawalAmountWithinCaps(amount);
    const profile = await assertTenantPayoutProfileComplete(tenantId);
    const note = body.note != null ? String(body.note).trim() : "";
    const snapshot = payoutProfileToSnapshot(profile);
    const id = uuidv4();
    // Instant merchant Paystack send is opt-in only; default is ops review (`requested`).
    const autoPay = isAutoWithdrawalEnabled();
    const transferReference = autoPay ? `wd_${id.replace(/-/g, "").slice(0, 24)}` : null;
    const initialStatus = autoPay ? "processing" : "requested";

    const settlement = await withTenantSettlementLock(tenantId, async (db) => {
        await assertNoInFlightMerchantWithdrawal(tenantId, db);
        const summary = await getTenantSettlementSummaryService(tenantId, db);
        if (amount > summary.available_balance + 0.01) {
            throw new Error(
                `Amount exceeds available balance (GHS ${summary.available_balance.toFixed(2)}).`
            );
        }
        const insertRes = await db.query(
            `INSERT INTO tenant_settlements (
                id, tenant_id, amount, currency, status, note, source, requested_by, payout_snapshot,
                payout_channel, paystack_transfer_reference, created_at, updated_at
             ) VALUES ($1, $2, $3, 'GHS', $4, $5, 'merchant', $6, $7::jsonb, $8, $9, now(), now())
             RETURNING *`,
            [
                id,
                tenantId,
                amount,
                initialStatus,
                note || null,
                user?.id || null,
                JSON.stringify(snapshot),
                autoPay ? "paystack" : "manual",
                transferReference,
            ]
        );
        return insertRes.rows[0];
    });

    if (!autoPay) {
        return settlement;
    }

    try {
        const transferResult = await executePaystackWithdrawal({
            tenantId,
            settlement: { ...settlement, paystack_transfer_reference: transferReference },
            profile,
        });
        return applyPaystackTransferResult(settlement.id, transferResult, { userId: user?.id || null });
    } catch (error) {
        await pool.query(
            `UPDATE tenant_settlements
             SET status = 'failed',
                 rejection_reason = $2,
                 updated_at = now()
             WHERE id = $1 AND lower(status) = 'processing'`,
            [settlement.id, String(error.message || "Paystack payout failed.").slice(0, 500)]
        );
        throw error;
    }
};

/**
 * Merchant re-queues a failed withdrawal for ops review (does not fire Paystack).
 * Destination is re-frozen from the current payout profile after step-up.
 */
export const retryMerchantWithdrawalService = async (user, tenantId, settlementId) => {
    const profile = await assertTenantPayoutProfileComplete(tenantId);
    const snapshot = payoutProfileToSnapshot(profile);

    return withTenantSettlementLock(tenantId, async (db) => {
        const existing = await db.query(
            `SELECT * FROM tenant_settlements WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
            [settlementId, tenantId]
        );
        const current = existing.rows[0];
        if (!current) throw new Error("Withdrawal not found.");
        if (String(current.source || "").toLowerCase() !== "merchant") {
            throw new Error("This withdrawal cannot be retried.");
        }
        if (String(current.status || "").toLowerCase() !== "failed") {
            throw new Error("Only failed withdrawals can be retried.");
        }

        await assertNoInFlightMerchantWithdrawal(tenantId, db);

        const amount = toMoney(current.amount);
        assertWithdrawalAmountWithinCaps(amount);
        const summary = await getTenantSettlementSummaryService(tenantId, db);
        if (amount > summary.available_balance + 0.01) {
            throw new Error(
                `Amount exceeds available balance (GHS ${summary.available_balance.toFixed(2)}).`
            );
        }

        const res = await db.query(
            `UPDATE tenant_settlements
             SET status = 'requested',
                 rejection_reason = NULL,
                 payout_channel = 'manual',
                 payout_snapshot = $2::jsonb,
                 paystack_transfer_reference = NULL,
                 paystack_transfer_code = NULL,
                 payout_reference = NULL,
                 updated_at = now()
             WHERE id = $1 AND lower(status) = 'failed'
             RETURNING *`,
            [settlementId, JSON.stringify(snapshot)]
        );
        if (!res.rows[0]) throw settlementChangedError();
        return res.rows[0];
    });
};

/**
 * Ops approve: claim requested → processing and send via Paystack using the frozen snapshot.
 * If Paystack is unavailable, leave as `pending` for offline mark-paid.
 */
export const approveTenantSettlementService = async (user, settlementId) => {
    const existing = await pool.query(`SELECT * FROM tenant_settlements WHERE id = $1 LIMIT 1`, [settlementId]);
    const row = existing.rows[0];
    if (!row) return null;
    const status = String(row.status).toLowerCase();
    if (status === "paid") throw new Error("Settlement is already marked as paid.");
    if (status === "rejected") throw new Error("Rejected withdrawals cannot be approved.");
    if (status !== "requested" && status !== "failed") {
        throw new Error("Only requested or failed withdrawals can be approved.");
    }

    const amount = toMoney(row.amount);
    assertWithdrawalAmountWithinCaps(amount);

    const transferReference = `wd_${String(settlementId).replace(/-/g, "").slice(0, 20)}_${Date.now()
        .toString(36)
        .slice(-6)}`;
    const canPaystack =
        isPaystackConfigured() ||
        process.env.PAYSTACK_ALLOW_STUB === "true" ||
        (process.env.NODE_ENV !== "production" && process.env.PAYSTACK_AUTO_WITHDRAWAL_STUB === "true");

    const locked = await withTenantSettlementLock(row.tenant_id, async (db) => {
        // Failed rows released reservation; re-check balance. Requested rows already reserve the amount.
        if (status === "failed") {
            const summary = await getTenantSettlementSummaryService(row.tenant_id, db);
            if (amount > summary.available_balance + 0.01) {
                throw new Error(
                    `Amount exceeds available balance (GHS ${summary.available_balance.toFixed(2)}).`
                );
            }
        }

        if (!canPaystack) {
            const res = await db.query(
                `UPDATE tenant_settlements
                 SET status = 'pending',
                     created_by = COALESCE(created_by, $2),
                     payout_channel = COALESCE(payout_channel, 'manual'),
                     rejection_reason = NULL,
                     updated_at = now()
                 WHERE id = $1 AND lower(status) = ANY($3::text[])
                 RETURNING *`,
                [settlementId, user?.id || null, [status]]
            );
            if (!res.rows[0]) throw settlementChangedError();
            return { settlement: res.rows[0], payNow: false };
        }

        const res = await db.query(
            `UPDATE tenant_settlements
             SET status = 'processing',
                 created_by = COALESCE(created_by, $2),
                 payout_channel = 'paystack',
                 paystack_transfer_reference = $3,
                 paystack_transfer_code = NULL,
                 payout_reference = NULL,
                 rejection_reason = NULL,
                 updated_at = now()
             WHERE id = $1 AND lower(status) = ANY($4::text[])
             RETURNING *`,
            [settlementId, user?.id || null, transferReference, [status]]
        );
        if (!res.rows[0]) throw settlementChangedError();
        return { settlement: res.rows[0], payNow: true };
    });

    if (!locked.payNow) {
        return locked.settlement;
    }

    const snapshotProfile = payoutSnapshotToProfile(locked.settlement.payout_snapshot);
    if (!snapshotProfile?.payout_method) {
        await pool.query(
            `UPDATE tenant_settlements
             SET status = 'failed',
                 rejection_reason = $2,
                 updated_at = now()
             WHERE id = $1 AND lower(status) = 'processing'`,
            [settlementId, "Missing payout destination snapshot."]
        );
        throw new Error("Missing payout destination snapshot.");
    }

    try {
        const transferResult = await executePaystackWithdrawal({
            tenantId: locked.settlement.tenant_id,
            settlement: {
                ...locked.settlement,
                paystack_transfer_reference: transferReference,
            },
            profile: snapshotProfile,
            persistRecipient: false,
        });
        return applyPaystackTransferResult(settlementId, transferResult, { userId: user?.id || null });
    } catch (error) {
        await pool.query(
            `UPDATE tenant_settlements
             SET status = 'failed',
                 rejection_reason = $2,
                 updated_at = now()
             WHERE id = $1 AND lower(status) = 'processing'`,
            [settlementId, String(error.message || "Paystack payout failed.").slice(0, 500)]
        );
        throw error;
    }
};

export const rejectTenantSettlementService = async (user, settlementId, body = {}) => {
    const existing = await pool.query(`SELECT * FROM tenant_settlements WHERE id = $1 LIMIT 1`, [settlementId]);
    const row = existing.rows[0];
    if (!row) return null;
    const status = String(row.status).toLowerCase();
    if (status === "paid") throw new Error("Paid settlements cannot be rejected.");
    if (status === "rejected") throw new Error("Settlement is already rejected.");
    if (status !== "requested") throw new Error("Only requested withdrawals can be rejected.");
    const reason = body.reason != null ? String(body.reason).trim() : "";
    const res = await pool.query(
        `UPDATE tenant_settlements
         SET status = 'rejected',
             rejection_reason = $2,
             updated_at = now()
         WHERE id = $1 AND lower(status) = 'requested'
         RETURNING *`,
        [settlementId, reason || null]
    );
    if (!res.rows[0]) throw settlementChangedError();
    return res.rows[0];
};

export const listAdminWithdrawalRequestsService = async ({ status = "requested", limit = 50 } = {}) => {
    const cap = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const statusFilter = String(status || "requested").toLowerCase();
    const res = await pool.query(
        `SELECT ts.id, ts.tenant_id, ts.amount, ts.currency, ts.status, ts.note, ts.payout_reference,
                ts.source, ts.requested_by, ts.payout_snapshot, ts.rejection_reason,
                ts.payout_channel, ts.paystack_transfer_code, ts.paystack_transfer_reference,
                ts.created_at, ts.updated_at, ts.paid_at,
                t.name AS tenant_name, t.organization AS tenant_organization,
                ru.first_name AS requested_by_first_name, ru.last_name AS requested_by_last_name
         FROM tenant_settlements ts
         JOIN tenants t ON t.id = ts.tenant_id
         LEFT JOIN users ru ON ru.id = ts.requested_by
         WHERE ts.source = 'merchant'
           AND lower(ts.status) = $1
         ORDER BY ts.created_at ASC
         LIMIT $2`,
        [statusFilter, cap]
    );
    return res.rows;
};

export const markTenantSettlementPaidService = async (user, settlementId, body = {}) => {
    const existing = await pool.query(`SELECT * FROM tenant_settlements WHERE id = $1 LIMIT 1`, [settlementId]);
    const row = existing.rows[0];
    if (!row) return null;
    if (String(row.status).toLowerCase() === "paid") {
        throw new Error("Settlement is already marked as paid.");
    }
    if (String(row.status).toLowerCase() === "requested") {
        throw new Error("Approve the withdrawal request before marking it paid.");
    }
    if (String(row.status).toLowerCase() === "processing") {
        throw new Error("Payout is still processing on Paystack.");
    }
    if (String(row.status).toLowerCase() === "failed") {
        throw new Error("Failed payouts cannot be marked paid. Ask the merchant to submit a new withdrawal.");
    }
    if (String(row.status).toLowerCase() === "rejected") {
        throw new Error("Rejected settlements cannot be marked paid.");
    }
    if (String(row.status).toLowerCase() === "cancelled") {
        throw new Error("Cancelled settlements cannot be marked paid.");
    }
    const payoutReference =
        body.payout_reference != null ? String(body.payout_reference).trim() : "";
    const note = body.note != null ? String(body.note).trim() : "";
    const res = await pool.query(
        `UPDATE tenant_settlements
         SET status = 'paid',
             payout_reference = COALESCE(NULLIF($2, ''), payout_reference),
             note = CASE WHEN $3 <> '' THEN $3 ELSE note END,
             paid_by = $4,
             paid_at = now(),
             updated_at = now()
         WHERE id = $1 AND lower(status) = $5
         RETURNING *`,
        [settlementId, payoutReference, note, user?.id || null, String(row.status).toLowerCase()]
    );
    if (!res.rows[0]) throw settlementChangedError();
    return res.rows[0];
};

/** Ops: after checking Paystack, mark a stuck `processing` withdrawal failed (releases reserved balance). */
export const markTenantSettlementFailedService = async (user, settlementId, body = {}) => {
    const existing = await pool.query(`SELECT * FROM tenant_settlements WHERE id = $1 LIMIT 1`, [settlementId]);
    const row = existing.rows[0];
    if (!row) return null;
    if (String(row.status).toLowerCase() !== "processing") {
        throw new Error("Only processing payouts can be marked failed after ops review.");
    }
    const reason =
        body.reason != null
            ? String(body.reason).trim().slice(0, 500)
            : "Marked failed by ops after checking Paystack.";
    const res = await pool.query(
        `UPDATE tenant_settlements
         SET status = 'failed',
             rejection_reason = $2,
             updated_at = now()
         WHERE id = $1 AND lower(status) = 'processing'
         RETURNING *`,
        [settlementId, reason || "Marked failed by ops after checking Paystack."]
    );
    if (!res.rows[0]) throw settlementChangedError();
    return res.rows[0];
};
