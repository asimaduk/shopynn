import crypto from "crypto";
import { v4 as uuidv4 } from "uuid";
import pool from "../config/db.js";
import {
    checkTransactionStatus,
    extractHubtelMeta,
    getVasCallbackUrl,
    inquireDestination,
    isHubtelVasConfigured,
    listBundles,
    parseHubtelResponseCode,
    purchaseCommissionService,
} from "../services/hubtelVas.js";
import { getVasService, listVasCatalog, VAS_SERVICES } from "../services/hubtelVasCatalog.js";
import {
    applyPlatformVasGate,
    filterVasCatalogForTenant,
    getVasTenantAccessFromSettings,
    isVasServiceEnabled,
} from "../utils/vasTenantAccess.js";
import { getPlatformVasAccessSettingsService } from "./platformSettings.js";

async function loadTenantVasAccess(tenantId) {
    const platform = await getPlatformVasAccessSettingsService();
    if (!tenantId) {
        return applyPlatformVasGate(getVasTenantAccessFromSettings(null), platform);
    }
    const res = await pool.query(`SELECT settings FROM tenants WHERE id = $1`, [tenantId]);
    return applyPlatformVasGate(getVasTenantAccessFromSettings(res.rows[0]?.settings), platform);
}

function assertVasServiceAllowed(vasAccess, serviceCode) {
    if (!vasAccess?.platform_enabled) {
        throw httpError("Quick Vend is temporarily unavailable. Contact Shopynn support.", 403, "VAS_PLATFORM_DISABLED");
    }
    if (!isVasServiceEnabled(vasAccess, serviceCode)) {
        throw httpError("This VAS service is not enabled for your shop. Contact Shopynn support.", 403, "VAS_SERVICE_DISABLED");
    }
}

function toMoney(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100) / 100;
}

function httpError(message, status = 400, code) {
    const err = new Error(message);
    err.status = status;
    if (code) err.code = code;
    return err;
}

async function withTenantVasLock(tenantId, fn) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`tenant_vas:${tenantId}`]);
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

export async function ensureVasWalletService(tenantId, db = pool) {
    const existing = await db.query(`SELECT * FROM vas_wallets WHERE tenant_id = $1`, [tenantId]);
    if (existing.rows[0]) return existing.rows[0];
    const id = uuidv4();
    const inserted = await db.query(
        `INSERT INTO vas_wallets (id, tenant_id, balance, currency, created_at, updated_at)
         VALUES ($1, $2, 0, 'GHS', now(), now())
         ON CONFLICT (tenant_id) DO UPDATE SET updated_at = vas_wallets.updated_at
         RETURNING *`,
        [id, tenantId]
    );
    return inserted.rows[0];
}

export async function getVasWalletService(tenantId) {
    return ensureVasWalletService(tenantId);
}

export async function listVasLedgerService(tenantId, { limit = 50, offset = 0 } = {}) {
    await ensureVasWalletService(tenantId);
    const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const off = Math.max(Number(offset) || 0, 0);
    const countRes = await pool.query(
        `SELECT count(*)::int AS total FROM vas_wallet_ledger WHERE tenant_id = $1`,
        [tenantId]
    );
    const res = await pool.query(
        `SELECT * FROM vas_wallet_ledger
         WHERE tenant_id = $1
         ORDER BY created_at DESC
         LIMIT $2 OFFSET $3`,
        [tenantId, lim, off]
    );
    return {
        items: res.rows,
        total: Number(countRes.rows[0]?.total) || 0,
        limit: lim,
        offset: off,
    };
}

export async function listVasTransactionsService(
    tenantId,
    {
        limit = 50,
        offset = 0,
        status,
        service_code,
        serviceCode,
        category,
        q,
        search,
        from,
        to,
        date_from,
        date_to,
        dateFrom,
        dateTo,
    } = {}
) {
    const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const off = Math.max(Number(offset) || 0, 0);
    const params = [tenantId];
    let where = `tenant_id = $1`;

    const statusFilter = String(status || "").trim().toUpperCase();
    if (statusFilter && statusFilter !== "ALL") {
        params.push(statusFilter);
        where += ` AND status = $${params.length}`;
    }

    const serviceFilter = String(service_code || serviceCode || "")
        .trim()
        .toUpperCase();
    if (serviceFilter && serviceFilter !== "ALL") {
        params.push(serviceFilter);
        where += ` AND upper(service_code) = $${params.length}`;
    }

    const categoryFilter = String(category || "").trim().toLowerCase();
    if (categoryFilter && categoryFilter !== "all") {
        const codes = Object.values(VAS_SERVICES)
            .filter((s) => String(s.category || "").toLowerCase() === categoryFilter)
            .map((s) => s.code);
        if (!codes.length) {
            return { items: [], total: 0, limit: lim, offset: off };
        }
        params.push(codes);
        where += ` AND service_code = ANY($${params.length})`;
    }

    const queryText = String(q || search || "").trim();
    if (queryText) {
        params.push(`%${queryText}%`);
        const p = `$${params.length}`;
        where += ` AND (
            destination ILIKE ${p}
            OR coalesce(customer_name, '') ILIKE ${p}
            OR client_reference ILIKE ${p}
            OR coalesce(hubtel_transaction_id, '') ILIKE ${p}
            OR coalesce(token, '') ILIKE ${p}
            OR coalesce(bundle_code, '') ILIKE ${p}
            OR coalesce(bundle_display, '') ILIKE ${p}
            OR service_code ILIKE ${p}
        )`;
    }

    const fromRaw = from || date_from || dateFrom;
    const toRaw = to || date_to || dateTo;
    if (fromRaw) {
        const fromStr = String(fromRaw);
        params.push(fromStr);
        // Date-only start bound uses local calendar date (not UTC midnight shift).
        where += /^\d{4}-\d{2}-\d{2}$/.test(fromStr)
            ? ` AND created_at >= $${params.length}::date`
            : ` AND created_at >= $${params.length}::timestamptz`;
    }
    if (toRaw) {
        const toStr = String(toRaw);
        params.push(toStr);
        // Date-only end bound should include the whole day.
        where += /^\d{4}-\d{2}-\d{2}$/.test(toStr)
            ? ` AND created_at < ($${params.length}::date + interval '1 day')`
            : ` AND created_at < $${params.length}::timestamptz`;
    }

    const countRes = await pool.query(
        `SELECT count(*)::int AS total FROM vas_transactions WHERE ${where}`,
        params
    );
    const total = Number(countRes.rows[0]?.total) || 0;

    params.push(lim, off);
    const res = await pool.query(
        `SELECT * FROM vas_transactions
         WHERE ${where}
         ORDER BY created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
    );
    return { items: res.rows, total, limit: lim, offset: off };
}

export async function getVasTransactionService(tenantId, id) {
    const res = await pool.query(
        `SELECT * FROM vas_transactions WHERE id = $1 AND tenant_id = $2`,
        [id, tenantId]
    );
    if (!res.rows[0]) throw httpError("VAS transaction not found.", 404);
    return res.rows[0];
}

export async function getVasCatalogService(tenantId) {
    const catalog = {
        ...listVasCatalog(),
        configured: isHubtelVasConfigured(),
    };
    const vasAccess = await loadTenantVasAccess(tenantId);
    return filterVasCatalogForTenant(catalog, vasAccess);
}

const INQUIRY_FIELD_KEYS = new Set([
    "name",
    "customername",
    "customer name",
    "accountholder",
    "account holder",
    "amountdue",
    "amount due",
    "outstanding",
    "outstandingbalance",
    "outstanding balance",
    "account",
    "accountnumber",
    "account number",
    "meter",
    "meternumber",
    "meter number",
    "sessionid",
    "session id",
    "bouquet",
    "minimum",
    "minimumamount",
    "minimum amount",
    "minamount",
    "min amount",
]);

function inquiryKey(display) {
    return String(display || "")
        .trim()
        .toLowerCase()
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ");
}

function parseMoneyLoose(value) {
    if (value == null || value === "") return null;
    const n = Number(String(value).replace(/,/g, "").replace(/[^\d.-]/g, ""));
    return Number.isFinite(n) ? toMoney(n) : null;
}

/**
 * Normalize Hubtel inquiry payloads.
 * Some services return flat objects; most return Data: [{ Display, Value, Amount }].
 * ECG returns meter options (freeform Display + Value). Bill services return named fields
 * including amountDue / minimumAmount.
 */
function normalizeInquiryPayload(json) {
    const code = parseHubtelResponseCode(json);
    const data = json?.Data ?? json?.data ?? {};
    const fields = [];
    const options = [];

    if (Array.isArray(data)) {
        const looksLikeFields = data.every((row) => INQUIRY_FIELD_KEYS.has(inquiryKey(row?.Display ?? row?.display)));
        if (looksLikeFields) {
            for (const row of data) {
                const label = String(row?.Display ?? row?.display ?? "").trim();
                const value = String(row?.Value ?? row?.value ?? "").trim();
                const amount = parseMoneyLoose(row?.Amount ?? row?.amount);
                fields.push({ key: inquiryKey(label), label, value, amount });
            }
        } else {
            for (const row of data) {
                const label = String(row?.Display ?? row?.display ?? "").trim();
                const value = String(row?.Value ?? row?.value ?? "").trim();
                const amount = parseMoneyLoose(row?.Amount ?? row?.amount);
                if (!value && !label) continue;
                options.push({
                    label: label || value,
                    value: value || label,
                    amount: amount != null ? Math.abs(amount) : null,
                });
            }
        }
    } else if (data && typeof data === "object") {
        for (const [k, v] of Object.entries(data)) {
            if (v == null || typeof v === "object") continue;
            fields.push({
                key: inquiryKey(k),
                label: k,
                value: String(v).trim(),
                amount: parseMoneyLoose(v),
            });
        }
    }

    const fieldMap = Object.fromEntries(fields.map((f) => [f.key, f]));
    const pickField = (...keys) => {
        for (const k of keys) {
            const hit = fieldMap[inquiryKey(k)];
            if (hit?.value) return hit;
        }
        return null;
    };

    const nameField = pickField("name", "customername", "customer name", "accountholder", "account holder");
    const dueField = pickField("amountdue", "amount due", "outstanding", "outstandingbalance", "outstanding balance");
    const minField = pickField("minimumamount", "minimum amount", "minamount", "min amount", "minimum");
    const sessionField = pickField("sessionid", "session id");
    const accountField = pickField("account", "accountnumber", "account number", "meter", "meternumber", "meter number");

    let customerName =
        nameField?.value ||
        data?.CustomerName ||
        data?.customerName ||
        data?.Name ||
        data?.name ||
        data?.AccountName ||
        null;
    if (!customerName && options.length === 1) {
        customerName = options[0].label;
    }

    let amountDue = dueField?.amount;
    if (amountDue == null && dueField?.value) amountDue = parseMoneyLoose(dueField.value);
    // GOtv sometimes returns a negative amountDue (credit balance) — use absolute for guidance.
    if (amountDue != null) amountDue = Math.abs(amountDue);

    let minAmount = minField?.amount;
    if (minAmount == null && minField?.value) minAmount = parseMoneyLoose(minField.value);
    if (minAmount != null) minAmount = Math.abs(minAmount);

    // Prefer amount due as the prefilled vend amount; fall back to an explicit minimum.
    const suggestedAmount =
        amountDue != null && amountDue > 0
            ? amountDue
            : minAmount != null && minAmount > 0
              ? minAmount
              : null;

    return {
        ok: code === "0000" || code === "0001",
        responseCode: code,
        message: json?.Message || json?.message || "",
        customerName,
        amountDue,
        minAmount,
        suggestedAmount,
        sessionId: sessionField?.value || null,
        accountNumber: accountField?.value || null,
        fields,
        options,
        data,
        raw: json,
    };
}

function normalizeBundlesPayload(json) {
    const code = parseHubtelResponseCode(json);
    const raw = json?.Data ?? json?.data ?? [];
    const bundles = Array.isArray(raw)
        ? raw.map((b) => ({
              display: b.Display || b.display || b.Name || b.name || String(b.Value || b.value || ""),
              value: String(b.Value ?? b.value ?? ""),
              amount: toMoney(b.Amount ?? b.amount ?? 0),
          }))
        : [];
    return {
        ok: code === "0000" || code === "0001",
        responseCode: code,
        message: json?.Message || json?.message || "",
        bundles,
        raw: json,
    };
}

export async function inquireVasDestinationService(serviceCode, destination, { mobile, tenantId } = {}) {
    const vasAccess = await loadTenantVasAccess(tenantId);
    assertVasServiceAllowed(vasAccess, serviceCode);
    const service = getVasService(serviceCode);
    if (!service) throw httpError("Unknown VAS service.", 400);
    const json = await inquireDestination(service.code, destination, { mobile });
    return {
        service: {
            code: service.code,
            label: service.label,
            inquiryRequiresMobile: Boolean(service.inquiryRequiresMobile),
            inquiryPicksAccount: Boolean(service.inquiryPicksAccount),
            vendUsesInquiryBundle: Boolean(service.vendUsesInquiryBundle),
            vendDestinationIsMobile: Boolean(service.vendDestinationIsMobile),
        },
        ...normalizeInquiryPayload(json),
    };
}

export async function listVasBundlesService(serviceCode, destination, { tenantId } = {}) {
    const vasAccess = await loadTenantVasAccess(tenantId);
    assertVasServiceAllowed(vasAccess, serviceCode);
    const service = getVasService(serviceCode);
    if (!service) throw httpError("Unknown VAS service.", 400);
    if (!service.needsBundles) throw httpError("This service does not use bundles.", 400);
    const json = await listBundles(service.code, destination);
    return { service: { code: service.code, label: service.label }, ...normalizeBundlesPayload(json) };
}

async function lockWalletRow(client, tenantId) {
    const wallet = await ensureVasWalletService(tenantId, client);
    const locked = await client.query(`SELECT * FROM vas_wallets WHERE id = $1 FOR UPDATE`, [wallet.id]);
    return locked.rows[0];
}

async function appendLedger(client, {
    walletId,
    tenantId,
    transactionId = null,
    depositRequestId = null,
    commissionWithdrawalId = null,
    entryType,
    amount,
    balanceBefore,
    balanceAfter,
    note = null,
    createdBy = null,
    idempotencyKey = null,
}) {
    await client.query(
        `INSERT INTO vas_wallet_ledger
            (id, wallet_id, tenant_id, transaction_id, deposit_request_id, commission_withdrawal_id,
             entry_type, amount, balance_before, balance_after, note, created_by, idempotency_key, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now())`,
        [
            uuidv4(),
            walletId,
            tenantId,
            transactionId,
            depositRequestId,
            commissionWithdrawalId,
            entryType,
            toMoney(amount),
            toMoney(balanceBefore),
            toMoney(balanceAfter),
            note,
            createdBy,
            idempotencyKey ? String(idempotencyKey).trim().slice(0, 100) : null,
        ]
    );
}

function commissionToFloatDailyCap() {
    const n = Number(process.env.VAS_COMMISSION_TO_FLOAT_DAILY_CAP);
    return Number.isFinite(n) && n > 0 ? toMoney(n) : 5000;
}

function commissionToFloatMaxSingle() {
    const n = Number(process.env.VAS_COMMISSION_TO_FLOAT_MAX);
    return Number.isFinite(n) && n > 0 ? toMoney(n) : 2000;
}

/** Refund amount actually taken from float (face for new vends; net_debit for legacy). */
function pendingRefundAmount(tx) {
    if (tx.float_debit_amount != null && Number.isFinite(Number(tx.float_debit_amount))) {
        return toMoney(tx.float_debit_amount);
    }
    return toMoney(tx.net_debit);
}

async function refundPendingVend(client, tx) {
    if (tx.status !== "PENDING") return tx;
    const wallet = await lockWalletRow(client, tx.tenant_id);
    const balanceBefore = toMoney(wallet.balance);
    const refund = pendingRefundAmount(tx);
    const balanceAfter = toMoney(balanceBefore + refund);
    await client.query(
        `UPDATE vas_wallets SET balance = $1, updated_at = now() WHERE id = $2`,
        [balanceAfter, wallet.id]
    );
    await appendLedger(client, {
        walletId: wallet.id,
        tenantId: tx.tenant_id,
        transactionId: tx.id,
        entryType: "REFUND",
        amount: refund,
        balanceBefore,
        balanceAfter,
        note: "Auto-refund on failed VAS vend",
    });
    const updated = await client.query(
        `UPDATE vas_transactions
         SET status = 'FAILED', updated_at = now()
         WHERE id = $1 AND status = 'PENDING'
         RETURNING *`,
        [tx.id]
    );
    return updated.rows[0] || tx;
}

async function finalizeSuccess(client, tx, meta, rawPayload) {
    if (tx.status !== "PENDING") return tx;
    const commissionFromMeta =
        meta.commission != null && Number.isFinite(Number(meta.commission))
            ? toMoney(meta.commission)
            : null;
    const updated = await client.query(
        `UPDATE vas_transactions
         SET status = 'SUCCESS',
             hubtel_transaction_id = COALESCE($2, hubtel_transaction_id),
             token = COALESCE($3, token),
             commission_amount = COALESCE($4, commission_amount),
             raw_callback_payload = COALESCE($5, raw_callback_payload),
             updated_at = now()
         WHERE id = $1 AND status = 'PENDING'
         RETURNING *`,
        [
            tx.id,
            meta.transactionId,
            meta.token,
            commissionFromMeta,
            rawPayload ? JSON.stringify(rawPayload) : null,
        ]
    );
    const row = updated.rows[0] || tx;
    if (!updated.rows[0]) return row;

    // Accrue commission only for face-debit vends (legacy net_debit already left margin in float).
    const isFaceDebit =
        row.float_debit_amount != null &&
        Number.isFinite(Number(row.float_debit_amount)) &&
        Math.abs(toMoney(row.float_debit_amount) - toMoney(row.amount)) < 0.001;
    const commission = toMoney(row.commission_amount);
    if (isFaceDebit && commission > 0) {
        const wallet = await lockWalletRow(client, row.tenant_id);
        const commissionBefore = toMoney(wallet.commission_balance);
        const commissionAfter = toMoney(commissionBefore + commission);
        await client.query(
            `UPDATE vas_wallets SET commission_balance = $1, updated_at = now() WHERE id = $2`,
            [commissionAfter, wallet.id]
        );
        await appendLedger(client, {
            walletId: wallet.id,
            tenantId: row.tenant_id,
            transactionId: row.id,
            entryType: "COMMISSION_ACCRUAL",
            amount: commission,
            balanceBefore: commissionBefore,
            balanceAfter: commissionAfter,
            note: "Commission accrued on successful vend",
        });
        return { ...row, _commission_balance: commissionAfter };
    }
    return row;
}

/**
 * Atomic debit + Hubtel purchase. Network uncertainty leaves PENDING (no auto-refund).
 */
export async function initiateVasVendService(user, body = {}) {
    const tenantId = user.tenant_id;
    const service = getVasService(body.service_code || body.serviceCode);
    if (!service) throw httpError("Unknown VAS service.", 400);
    const vasAccess = await loadTenantVasAccess(tenantId);
    assertVasServiceAllowed(vasAccess, service.code);

    let destination = String(body.destination || "").trim();
    if (!destination) throw httpError("Destination is required.", 400);
    if (service.destinationIsPhone) {
        let digits = destination.replace(/\D/g, "");
        if (digits.startsWith("233") && digits.length >= 12) digits = `0${digits.slice(3)}`;
        else if (digits.length === 9) digits = `0${digits}`;
        digits = digits.slice(0, 10);
        if (!/^0\d{9}$/.test(digits)) {
            throw httpError("Enter a valid 10-digit Ghana mobile number (e.g. 024XXXXXXX).", 400);
        }
        destination = digits;
    }

    let amount = toMoney(body.amount);
    const bundleCode = body.bundle_code || body.bundleCode || body.bundle || null;
    const bundleDisplay = body.bundle_display || body.bundleDisplay || null;
    const customerName = body.customer_name || body.customerName || null;
    const sessionId = body.session_id || body.sessionId || null;
    const minAmount = toMoney(body.min_amount ?? body.minAmount ?? 0);

    if (service.needsInquiry && !customerName) {
        throw httpError("Verify the account first and confirm the customer name.", 400);
    }
    if (service.needsInquiry && service.vendUsesInquiryBundle && !bundleCode) {
        throw httpError("Select the verified account / meter before vending.", 400);
    }
    if (service.vendDestinationIsMobile && !sessionId) {
        throw httpError("Inquiry session expired — verify the account again.", 400);
    }

    if (service.needsBundles && !bundleCode) {
        throw httpError("Select a bundle for this service.", 400);
    }

    if (!(amount > 0)) throw httpError("Amount must be greater than zero.", 400);
    if (minAmount > 0 && amount + 0.001 < minAmount) {
        throw httpError(`Amount must be at least GHS ${minAmount.toFixed(2)}.`, 400);
    }

    const commissionAmount = toMoney(amount * service.commissionRate);
    const netDebit = toMoney(amount - commissionAmount);
    if (!(netDebit >= 0)) throw httpError("Net debit must be non-negative.", 400);
    // Debit face amount from float; commission accrues to commission_balance on SUCCESS.
    const floatDebitAmount = amount;

    const clientReference = `VAS-${tenantId.slice(0, 8)}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

    const { txRecord } = await withTenantVasLock(tenantId, async (client) => {
        const wallet = await lockWalletRow(client, tenantId);
        const balanceBefore = toMoney(wallet.balance);
        if (balanceBefore + 0.001 < floatDebitAmount) {
            throw httpError(
                `Insufficient float. Available GHS ${balanceBefore.toFixed(2)}; this vend is GHS ${amount.toFixed(2)}.`,
                400,
                "INSUFFICIENT_VAS_FLOAT"
            );
        }
        const balanceAfter = toMoney(balanceBefore - floatDebitAmount);
        await client.query(
            `UPDATE vas_wallets SET balance = $1, updated_at = now() WHERE id = $2`,
            [balanceAfter, wallet.id]
        );

        const txId = uuidv4();
        const inserted = await client.query(
            `INSERT INTO vas_transactions (
                id, tenant_id, client_reference, service_code, destination, customer_name,
                amount, commission_amount, net_debit, float_debit_amount, bundle_code, bundle_display,
                status, created_by, created_at, updated_at
             ) VALUES (
                $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'PENDING',$13,now(),now()
             ) RETURNING *`,
            [
                txId,
                tenantId,
                clientReference,
                service.code,
                destination,
                customerName,
                amount,
                commissionAmount,
                netDebit,
                floatDebitAmount,
                bundleCode,
                bundleDisplay,
                user.id || null,
            ]
        );

        await appendLedger(client, {
            walletId: wallet.id,
            tenantId,
            transactionId: txId,
            entryType: "VEND_DEBIT",
            amount: -floatDebitAmount,
            balanceBefore,
            balanceAfter,
            note: `${service.label} vend`,
            createdBy: user.id || null,
        });

        return { txRecord: inserted.rows[0] };
    });

    let hubtelResponse;
    let networkUncertain = false;
    try {
        hubtelResponse = await purchaseCommissionService({
            serviceCode: service.code,
            destination,
            amount,
            clientReference,
            bundle: bundleCode,
            sessionId,
            callbackUrl: getVasCallbackUrl(),
        });
    } catch (err) {
        // Do not auto-refund on network/timeout — leave PENDING for status check / callback.
        networkUncertain = true;
        hubtelResponse = {
            ResponseCode: "NETWORK",
            Message: err?.message || "Network error talking to VAS provider",
        };
    }

    await pool.query(
        `UPDATE vas_transactions SET raw_purchase_response = $2, hubtel_transaction_id = COALESCE($3, hubtel_transaction_id), updated_at = now()
         WHERE id = $1`,
        [
            txRecord.id,
            JSON.stringify(hubtelResponse),
            extractHubtelMeta(hubtelResponse).transactionId,
        ]
    );

    const responseCode = parseHubtelResponseCode(hubtelResponse);
    const meta = extractHubtelMeta(hubtelResponse);

    if (networkUncertain) {
        const pending = await getVasTransactionService(tenantId, txRecord.id);
        return {
            transaction: pending,
            hubtel: hubtelResponse,
            warning: "PENDING_VERIFICATION",
            message: "Vend submitted but the provider did not confirm. Do not re-vend — refresh status.",
        };
    }

    if (responseCode === "0000") {
        const finalized = await withTenantVasLock(tenantId, async (client) => {
            const locked = await client.query(
                `SELECT * FROM vas_transactions WHERE id = $1 FOR UPDATE`,
                [txRecord.id]
            );
            return finalizeSuccess(client, locked.rows[0], meta, hubtelResponse);
        });
        return { transaction: finalized, hubtel: hubtelResponse };
    }

    if (responseCode === "0001") {
        // Stub async: schedule a soft finalize for local stub ECG-like flows after a short delay is not needed —
        // status refresh / webhook / pending job will complete. For stub with token, keep pending until status check.
        const pending = await getVasTransactionService(tenantId, txRecord.id);
        return {
            transaction: pending,
            hubtel: hubtelResponse,
            warning: "PENDING",
            message: "Transaction Pending — Do Not Re-vend",
        };
    }

    // Hard failure from Hubtel — refund.
    const failed = await withTenantVasLock(tenantId, async (client) => {
        const locked = await client.query(
            `SELECT * FROM vas_transactions WHERE id = $1 FOR UPDATE`,
            [txRecord.id]
        );
        const row = locked.rows[0];
        await client.query(
            `UPDATE vas_transactions SET failure_message = $2, raw_callback_payload = $3, updated_at = now() WHERE id = $1`,
            [row.id, hubtelResponse?.Message || hubtelResponse?.message || "Vend failed", JSON.stringify(hubtelResponse)]
        );
        return refundPendingVend(client, row);
    });

    return {
        transaction: failed,
        hubtel: hubtelResponse,
        warning: "FAILED",
        message: failed.failure_message || "VAS vend failed; wallet refunded.",
    };
}

export async function handleVasWebhookService(payload) {
    const meta = extractHubtelMeta(payload);
    const clientReference = meta.clientReference;
    if (!clientReference) return { ignored: true, reason: "missing_client_reference" };

    return withTenantVasLockFromReference(clientReference, async (client, tx) => {
        if (!tx) return { ignored: true, reason: "unknown_reference" };
        if (tx.status !== "PENDING") return { ignored: true, reason: "already_finalized", transaction: tx };

        const code = parseHubtelResponseCode(payload);
        if (code === "0000") {
            const success = await finalizeSuccess(client, tx, meta, payload);
            return { ok: true, transaction: success };
        }

        await client.query(
            `UPDATE vas_transactions
             SET failure_message = $2, raw_callback_payload = $3, updated_at = now()
             WHERE id = $1`,
            [tx.id, payload?.Message || payload?.message || "Failed", JSON.stringify(payload)]
        );
        const failed = await refundPendingVend(client, tx);
        return { ok: true, transaction: failed };
    });
}

async function withTenantVasLockFromReference(clientReference, fn) {
    const found = await pool.query(
        `SELECT tenant_id FROM vas_transactions WHERE client_reference = $1`,
        [clientReference]
    );
    const tenantId = found.rows[0]?.tenant_id;
    if (!tenantId) return fn(null, null);

    return withTenantVasLock(tenantId, async (client) => {
        const locked = await client.query(
            `SELECT * FROM vas_transactions WHERE client_reference = $1 FOR UPDATE`,
            [clientReference]
        );
        return fn(client, locked.rows[0] || null);
    });
}

export async function refreshVasTransactionStatusService(tenantId, id) {
    const tx = await getVasTransactionService(tenantId, id);
    if (tx.status !== "PENDING") return { transaction: tx, refreshed: false };

    let statusPayload;
    try {
        statusPayload = await checkTransactionStatus(tx.client_reference);
    } catch (err) {
        throw httpError(err?.message || "Status check failed.", err?.status || 502);
    }

    await pool.query(
        `UPDATE vas_transactions SET raw_status_payload = $2, updated_at = now() WHERE id = $1`,
        [tx.id, JSON.stringify(statusPayload)]
    );

    const meta = extractHubtelMeta(statusPayload);
    const status = String(meta.status || "").toLowerCase();
    const code = parseHubtelResponseCode(statusPayload);

    // Stub mode: treat Paid / 0000 as success and invent ECG token if needed.
    const treatSuccess =
        status === "paid" ||
        code === "0000" ||
        (statusPayload?._stub && code === "0000");

    if (treatSuccess) {
        if (statusPayload?._stub && tx.service_code === "ECG" && !meta.token) {
            meta.token = Array.from({ length: 20 }, () => Math.floor(Math.random() * 10)).join("");
        }
        // Prefer commission already recorded; Meta may not be on status endpoint.
        const finalized = await withTenantVasLock(tenantId, async (client) => {
            const locked = await client.query(
                `SELECT * FROM vas_transactions WHERE id = $1 FOR UPDATE`,
                [tx.id]
            );
            return finalizeSuccess(client, locked.rows[0], meta, statusPayload);
        });
        return { transaction: finalized, refreshed: true, statusPayload };
    }

    if (status === "refunded") {
        const failed = await withTenantVasLock(tenantId, async (client) => {
            const locked = await client.query(
                `SELECT * FROM vas_transactions WHERE id = $1 FOR UPDATE`,
                [tx.id]
            );
            await client.query(
                `UPDATE vas_transactions SET failure_message = $2, updated_at = now() WHERE id = $1`,
                [tx.id, "Provider status: Refunded"]
            );
            return refundPendingVend(client, locked.rows[0]);
        });
        return { transaction: failed, refreshed: true, statusPayload };
    }

    // Unpaid / unknown — keep PENDING
    const pending = await getVasTransactionService(tenantId, id);
    return { transaction: pending, refreshed: true, statusPayload, stillPending: true };
}

export async function createVasDepositRequestService(user, body = {}) {
    const amount = toMoney(body.amount);
    if (!(amount > 0)) throw httpError("Amount must be greater than zero.", 400);
    await ensureVasWalletService(user.tenant_id);
    const id = uuidv4();
    const res = await pool.query(
        `INSERT INTO vas_deposit_requests
            (id, tenant_id, amount, currency, status, note, payment_reference, requested_by, created_at, updated_at)
         VALUES ($1,$2,$3,'GHS','PENDING',$4,$5,$6,now(),now())
         RETURNING *`,
        [
            id,
            user.tenant_id,
            amount,
            body.note || null,
            body.payment_reference || body.paymentReference || null,
            user.id || null,
        ]
    );
    return res.rows[0];
}

export async function listVasDepositRequestsService(tenantId, { limit = 50, offset = 0, status } = {}) {
    const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const off = Math.max(Number(offset) || 0, 0);
    const params = [];
    const clauses = [];
    if (tenantId) {
        params.push(tenantId);
        clauses.push(`tenant_id = $${params.length}`);
    }
    if (status) {
        params.push(String(status).toUpperCase());
        clauses.push(`status = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const countRes = await pool.query(
        `SELECT count(*)::int AS total FROM vas_deposit_requests ${where}`,
        params
    );
    const listParams = [...params, lim, off];
    const res = await pool.query(
        `SELECT * FROM vas_deposit_requests ${where}
         ORDER BY created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
    );
    return {
        items: res.rows,
        total: Number(countRes.rows[0]?.total) || 0,
        limit: lim,
        offset: off,
    };
}

/**
 * Platform admin: credit wallet (optional linked deposit request approval).
 */
export async function creditVasWalletService(adminUser, body = {}) {
    const tenantId = body.tenant_id || body.tenantId;
    if (!tenantId) throw httpError("tenant_id is required.", 400);
    const amount = toMoney(body.amount);
    if (!(amount > 0)) throw httpError("Amount must be greater than zero.", 400);
    const depositRequestId = body.deposit_request_id || body.depositRequestId || null;
    const note = body.note || "Manual VAS wallet credit";

    return withTenantVasLock(tenantId, async (client) => {
        if (depositRequestId) {
            const reqRow = await client.query(
                `SELECT * FROM vas_deposit_requests WHERE id = $1 FOR UPDATE`,
                [depositRequestId]
            );
            const dep = reqRow.rows[0];
            if (!dep) throw httpError("Deposit request not found.", 404);
            if (dep.tenant_id !== tenantId) throw httpError("Deposit request tenant mismatch.", 400);
            if (dep.status !== "PENDING") throw httpError("Deposit request is not pending.", 400);
            await client.query(
                `UPDATE vas_deposit_requests
                 SET status = 'APPROVED', reviewed_by = $2, reviewed_at = now(),
                     review_note = $3, updated_at = now()
                 WHERE id = $1`,
                [depositRequestId, adminUser.id || null, note]
            );
        }

        const wallet = await lockWalletRow(client, tenantId);
        const balanceBefore = toMoney(wallet.balance);
        const balanceAfter = toMoney(balanceBefore + amount);
        await client.query(
            `UPDATE vas_wallets SET balance = $1, updated_at = now() WHERE id = $2`,
            [balanceAfter, wallet.id]
        );
        await appendLedger(client, {
            walletId: wallet.id,
            tenantId,
            depositRequestId,
            entryType: "DEPOSIT",
            amount,
            balanceBefore,
            balanceAfter,
            note,
            createdBy: adminUser.id || null,
        });

        return {
            wallet: { ...wallet, balance: balanceAfter },
            credited: amount,
        };
    });
}

export async function rejectVasDepositRequestService(adminUser, id, body = {}) {
    const res = await pool.query(
        `UPDATE vas_deposit_requests
         SET status = 'REJECTED', reviewed_by = $2, reviewed_at = now(),
             review_note = $3, updated_at = now()
         WHERE id = $1 AND status = 'PENDING'
         RETURNING *`,
        [id, adminUser.id || null, body.note || body.review_note || "Rejected"]
    );
    if (!res.rows[0]) throw httpError("Pending deposit request not found.", 404);
    return res.rows[0];
}

export async function getVasCommissionSummaryService(tenantId) {
    await ensureVasWalletService(tenantId);
    const wallet = await pool.query(
        `SELECT balance, commission_balance FROM vas_wallets WHERE tenant_id = $1`,
        [tenantId]
    );
    const earnedRes = await pool.query(
        `SELECT COALESCE(SUM(commission_amount), 0)::numeric AS lifetime_earned
         FROM vas_transactions
         WHERE tenant_id = $1
           AND status IN ('SUCCESS', 'REFUNDED')
           AND commission_amount > 0`,
        [tenantId]
    );
    const movedRes = await pool.query(
        `SELECT
            COALESCE(SUM(CASE WHEN entry_type = 'COMMISSION_WITHDRAW' THEN ABS(amount) ELSE 0 END), 0)::numeric AS withdrawn_total,
            COALESCE(SUM(CASE WHEN entry_type = 'COMMISSION_TO_FLOAT' THEN ABS(amount) ELSE 0 END), 0)::numeric AS to_float_total
         FROM vas_wallet_ledger
         WHERE tenant_id = $1
           AND entry_type IN ('COMMISSION_WITHDRAW', 'COMMISSION_TO_FLOAT')`,
        [tenantId]
    );
    return {
        available: toMoney(wallet.rows[0]?.commission_balance),
        float_balance: toMoney(wallet.rows[0]?.balance),
        lifetime_earned: toMoney(earnedRes.rows[0]?.lifetime_earned),
        withdrawn_total: toMoney(movedRes.rows[0]?.withdrawn_total),
        to_float_total: toMoney(movedRes.rows[0]?.to_float_total),
    };
}

export async function listVasCommissionEarningsService(tenantId, { limit = 50, offset = 0 } = {}) {
    const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const off = Math.max(Number(offset) || 0, 0);
    const countRes = await pool.query(
        `SELECT count(*)::int AS total FROM vas_transactions
         WHERE tenant_id = $1
           AND status IN ('SUCCESS', 'REFUNDED')
           AND commission_amount > 0`,
        [tenantId]
    );
    const res = await pool.query(
        `SELECT id, service_code, destination, customer_name, amount, commission_amount,
                net_debit, status, client_reference, created_at, refunded_at, refund_note
         FROM vas_transactions
         WHERE tenant_id = $1
           AND status IN ('SUCCESS', 'REFUNDED')
           AND commission_amount > 0
         ORDER BY created_at DESC
         LIMIT $2 OFFSET $3`,
        [tenantId, lim, off]
    );
    return {
        items: res.rows,
        total: Number(countRes.rows[0]?.total) || 0,
        limit: lim,
        offset: off,
    };
}

export async function transferVasCommissionToFloatService(user, body = {}) {
    const tenantId = user.tenant_id;
    const amount = toMoney(body.amount);
    if (!(amount > 0)) throw httpError("Amount must be greater than zero.", 400);

    const idempotencyKey = String(body.idempotency_key || body.idempotencyKey || body.client_request_id || "")
        .trim()
        .slice(0, 100);
    if (!idempotencyKey || idempotencyKey.length < 8) {
        throw httpError("idempotency_key is required (min 8 characters).", 400, "IDEMPOTENCY_KEY_REQUIRED");
    }

    const maxSingle = commissionToFloatMaxSingle();
    if (amount - maxSingle > 0.001) {
        throw httpError(
            `Maximum per transfer is GHS ${maxSingle.toFixed(2)}.`,
            400,
            "VAS_COMMISSION_TO_FLOAT_MAX"
        );
    }

    return withTenantVasLock(tenantId, async (client) => {
        const existing = await client.query(
            `SELECT amount, balance_after, created_at FROM vas_wallet_ledger
             WHERE tenant_id = $1 AND idempotency_key = $2 AND entry_type = 'COMMISSION_TO_FLOAT'
             LIMIT 1`,
            [tenantId, idempotencyKey]
        );
        if (existing.rows[0]) {
            const wallet = await lockWalletRow(client, tenantId);
            return {
                wallet: {
                    ...wallet,
                    balance: toMoney(wallet.balance),
                    commission_balance: toMoney(wallet.commission_balance),
                },
                transferred: toMoney(Math.abs(Number(existing.rows[0].amount))),
                replayed: true,
            };
        }

        const movedToday = await client.query(
            `SELECT COALESCE(SUM(ABS(amount)), 0)::numeric AS moved
             FROM vas_wallet_ledger
             WHERE tenant_id = $1
               AND entry_type = 'COMMISSION_TO_FLOAT'
               AND created_at >= date_trunc('day', now())`,
            [tenantId]
        );
        const alreadyMoved = toMoney(movedToday.rows[0]?.moved);
        const dailyCap = commissionToFloatDailyCap();
        const remaining = toMoney(dailyCap - alreadyMoved);
        if (remaining <= 0) {
            throw httpError(
                `Daily commission-to-float limit reached (GHS ${dailyCap.toFixed(2)}).`,
                429,
                "VAS_COMMISSION_TO_FLOAT_DAILY_CAP"
            );
        }
        if (amount - remaining > 0.001) {
            throw httpError(
                `Only GHS ${remaining.toFixed(2)} left on today's to-float limit (GHS ${dailyCap.toFixed(2)}).`,
                400,
                "VAS_COMMISSION_TO_FLOAT_DAILY_CAP"
            );
        }

        const wallet = await lockWalletRow(client, tenantId);
        const commissionBefore = toMoney(wallet.commission_balance);
        if (commissionBefore + 0.001 < amount) {
            throw httpError(
                `Insufficient commission. Available GHS ${commissionBefore.toFixed(2)}.`,
                400,
                "INSUFFICIENT_VAS_COMMISSION"
            );
        }
        const floatBefore = toMoney(wallet.balance);
        const commissionAfter = toMoney(commissionBefore - amount);
        const floatAfter = toMoney(floatBefore + amount);
        await client.query(
            `UPDATE vas_wallets
             SET balance = $1, commission_balance = $2, updated_at = now()
             WHERE id = $3`,
            [floatAfter, commissionAfter, wallet.id]
        );
        await appendLedger(client, {
            walletId: wallet.id,
            tenantId,
            entryType: "COMMISSION_TO_FLOAT",
            amount: -amount,
            balanceBefore: commissionBefore,
            balanceAfter: commissionAfter,
            note: body.note || "Commission moved to float",
            createdBy: user.id || null,
            idempotencyKey,
        });
        await appendLedger(client, {
            walletId: wallet.id,
            tenantId,
            entryType: "DEPOSIT",
            amount,
            balanceBefore: floatBefore,
            balanceAfter: floatAfter,
            note: body.note || "Commission credited to float",
            createdBy: user.id || null,
        });
        return {
            wallet: { ...wallet, balance: floatAfter, commission_balance: commissionAfter },
            transferred: amount,
            replayed: false,
        };
    });
}

export async function createVasCommissionWithdrawalService(user, body = {}) {
    const tenantId = user.tenant_id;
    const amount = toMoney(body.amount);
    if (!(amount > 0)) throw httpError("Amount must be greater than zero.", 400);

    return withTenantVasLock(tenantId, async (client) => {
        const wallet = await lockWalletRow(client, tenantId);
        const commissionBefore = toMoney(wallet.commission_balance);
        if (commissionBefore + 0.001 < amount) {
            throw httpError(
                `Insufficient commission. Available GHS ${commissionBefore.toFixed(2)}.`,
                400,
                "INSUFFICIENT_VAS_COMMISSION"
            );
        }
        const commissionAfter = toMoney(commissionBefore - amount);
        const id = uuidv4();
        const inserted = await client.query(
            `INSERT INTO vas_commission_withdrawals
                (id, tenant_id, amount, currency, status, note, payout_hint, requested_by, created_at, updated_at)
             VALUES ($1,$2,$3,'GHS','PENDING',$4,$5,$6,now(),now())
             RETURNING *`,
            [
                id,
                tenantId,
                amount,
                body.note || null,
                body.payout_hint || body.payoutHint || null,
                user.id || null,
            ]
        );
        await client.query(
            `UPDATE vas_wallets SET commission_balance = $1, updated_at = now() WHERE id = $2`,
            [commissionAfter, wallet.id]
        );
        await appendLedger(client, {
            walletId: wallet.id,
            tenantId,
            commissionWithdrawalId: id,
            entryType: "COMMISSION_WITHDRAW",
            amount: -amount,
            balanceBefore: commissionBefore,
            balanceAfter: commissionAfter,
            note: body.note || "Commission withdrawal requested",
            createdBy: user.id || null,
        });
        return inserted.rows[0];
    });
}

export async function listVasCommissionWithdrawalsService(tenantId, { limit = 50, offset = 0, status } = {}) {
    const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const off = Math.max(Number(offset) || 0, 0);
    const params = [];
    const clauses = [];
    if (tenantId) {
        params.push(tenantId);
        clauses.push(`tenant_id = $${params.length}`);
    }
    if (status) {
        params.push(String(status).toUpperCase());
        clauses.push(`status = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const countRes = await pool.query(
        `SELECT count(*)::int AS total FROM vas_commission_withdrawals ${where}`,
        params
    );
    const listParams = [...params, lim, off];
    const res = await pool.query(
        `SELECT * FROM vas_commission_withdrawals ${where}
         ORDER BY created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
    );
    return {
        items: res.rows,
        total: Number(countRes.rows[0]?.total) || 0,
        limit: lim,
        offset: off,
    };
}

export async function payVasCommissionWithdrawalService(adminUser, id, body = {}) {
    const res = await pool.query(
        `UPDATE vas_commission_withdrawals
         SET status = 'PAID', reviewed_by = $2, reviewed_at = now(),
             review_note = $3, updated_at = now()
         WHERE id = $1 AND status = 'PENDING'
         RETURNING *`,
        [id, adminUser.id || null, body.note || body.review_note || "Paid"]
    );
    if (!res.rows[0]) throw httpError("Pending commission withdrawal not found.", 404);
    return res.rows[0];
}

export async function rejectVasCommissionWithdrawalService(adminUser, id, body = {}) {
    const row = await pool.query(`SELECT * FROM vas_commission_withdrawals WHERE id = $1`, [id]);
    const withdrawal = row.rows[0];
    if (!withdrawal) throw httpError("Commission withdrawal not found.", 404);
    if (withdrawal.status !== "PENDING") throw httpError("Withdrawal is not pending.", 400);

    return withTenantVasLock(withdrawal.tenant_id, async (client) => {
        const locked = await client.query(
            `SELECT * FROM vas_commission_withdrawals WHERE id = $1 FOR UPDATE`,
            [id]
        );
        const w = locked.rows[0];
        if (!w || w.status !== "PENDING") throw httpError("Pending commission withdrawal not found.", 404);

        const wallet = await lockWalletRow(client, w.tenant_id);
        const amount = toMoney(w.amount);
        const commissionBefore = toMoney(wallet.commission_balance);
        const commissionAfter = toMoney(commissionBefore + amount);
        await client.query(
            `UPDATE vas_wallets SET commission_balance = $1, updated_at = now() WHERE id = $2`,
            [commissionAfter, wallet.id]
        );
        await appendLedger(client, {
            walletId: wallet.id,
            tenantId: w.tenant_id,
            commissionWithdrawalId: w.id,
            entryType: "COMMISSION_ACCRUAL",
            amount,
            balanceBefore: commissionBefore,
            balanceAfter: commissionAfter,
            note: body.note || "Commission withdrawal rejected — restored",
            createdBy: adminUser.id || null,
        });
        const updated = await client.query(
            `UPDATE vas_commission_withdrawals
             SET status = 'REJECTED', reviewed_by = $2, reviewed_at = now(),
                 review_note = $3, updated_at = now()
             WHERE id = $1
             RETURNING *`,
            [id, adminUser.id || null, body.note || body.review_note || "Rejected"]
        );
        return updated.rows[0];
    });
}

/**
 * Platform admin: reverse a SUCCESS vend (edge cases). Shop cannot request this.
 */
export async function adminRefundVasTransactionService(adminUser, transactionId, body = {}) {
    const found = await pool.query(`SELECT * FROM vas_transactions WHERE id = $1`, [transactionId]);
    const tx = found.rows[0];
    if (!tx) throw httpError("VAS transaction not found.", 404);
    if (tx.status !== "SUCCESS") {
        throw httpError("Only SUCCESS transactions can be refunded by admin.", 400);
    }

    const note = String(body.note || body.refund_note || "").trim() || "Admin refund";

    return withTenantVasLock(tx.tenant_id, async (client) => {
        const locked = await client.query(
            `SELECT * FROM vas_transactions WHERE id = $1 FOR UPDATE`,
            [transactionId]
        );
        const row = locked.rows[0];
        if (!row || row.status !== "SUCCESS") {
            throw httpError("Transaction is no longer SUCCESS.", 400);
        }

        const wallet = await lockWalletRow(client, row.tenant_id);
        const floatCredit = pendingRefundAmount(row);
        const floatBefore = toMoney(wallet.balance);
        const floatAfter = toMoney(floatBefore + floatCredit);

        // Only claw commission for face-debit vends that accrued commission_balance.
        const isFaceDebit =
            row.float_debit_amount != null &&
            Number.isFinite(Number(row.float_debit_amount)) &&
            Math.abs(toMoney(row.float_debit_amount) - toMoney(row.amount)) < 0.001;
        const commissionDue = isFaceDebit ? toMoney(row.commission_amount) : 0;
        const commissionBefore = toMoney(wallet.commission_balance);
        const clawback = Math.min(commissionDue, commissionBefore);
        const shortfall = toMoney(commissionDue - clawback);
        const commissionAfter = toMoney(commissionBefore - clawback);

        await client.query(
            `UPDATE vas_wallets
             SET balance = $1, commission_balance = $2, updated_at = now()
             WHERE id = $3`,
            [floatAfter, commissionAfter, wallet.id]
        );

        await appendLedger(client, {
            walletId: wallet.id,
            tenantId: row.tenant_id,
            transactionId: row.id,
            entryType: "REFUND",
            amount: floatCredit,
            balanceBefore: floatBefore,
            balanceAfter: floatAfter,
            note: `Admin refund: ${note}`,
            createdBy: adminUser.id || null,
        });

        if (clawback > 0) {
            await appendLedger(client, {
                walletId: wallet.id,
                tenantId: row.tenant_id,
                transactionId: row.id,
                entryType: "COMMISSION_CLAWBACK",
                amount: -clawback,
                balanceBefore: commissionBefore,
                balanceAfter: commissionAfter,
                note: `Commission clawback on admin refund`,
                createdBy: adminUser.id || null,
            });
        }

        let refundNote = note;
        if (shortfall > 0) {
            refundNote = `${note} | Commission shortfall GHS ${shortfall.toFixed(2)} (already withdrawn/moved)`;
        }

        const updated = await client.query(
            `UPDATE vas_transactions
             SET status = 'REFUNDED',
                 refunded_at = now(),
                 refunded_by = $2,
                 refund_note = $3,
                 failure_message = COALESCE(failure_message, $3),
                 updated_at = now()
             WHERE id = $1
             RETURNING *`,
            [row.id, adminUser.id || null, refundNote]
        );

        return {
            transaction: updated.rows[0],
            float_credited: floatCredit,
            commission_clawed: clawback,
            commission_shortfall: shortfall,
        };
    });
}

/** Cron: re-query PENDING older than minAgeMinutes. */
export async function reconcilePendingVasTransactionsService({ minAgeMinutes = 5, limit = 50 } = {}) {
    const res = await pool.query(
        `SELECT id, tenant_id FROM vas_transactions
         WHERE status = 'PENDING'
           AND created_at < now() - ($1::text || ' minutes')::interval
         ORDER BY created_at ASC
         LIMIT $2`,
        [String(minAgeMinutes), limit]
    );
    const results = [];
    for (const row of res.rows) {
        try {
            const out = await refreshVasTransactionStatusService(row.tenant_id, row.id);
            results.push({ id: row.id, status: out.transaction?.status, stillPending: !!out.stillPending });
        } catch (err) {
            results.push({ id: row.id, error: err?.message || String(err) });
        }
    }
    return results;
}
