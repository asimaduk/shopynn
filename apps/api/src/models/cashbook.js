import pool from "../config/db.js";
import { v4 as uuidv4 } from "uuid";
import { toMoney, normalizeSalePaymentMethod } from "./saleCredit.js";

const METHODS = new Set(["cash", "momo", "bank", "other"]);

/** SQL expression: map free-text payment methods into cashbook wallet buckets. */
const METHOD_BUCKET_SQL = (col) => `
CASE
  WHEN lower(coalesce(${col}, '')) IN ('momo', 'mobile_money') THEN 'momo'
  WHEN lower(coalesce(${col}, '')) IN ('cash') THEN 'cash'
  WHEN lower(coalesce(${col}, '')) IN ('bank', 'card') THEN 'bank'
  WHEN lower(coalesce(${col}, '')) IN ('other') THEN 'other'
  WHEN lower(coalesce(${col}, '')) IN ('store_credit', 'credit') THEN 'skip'
  ELSE 'other'
END`;

export function normalizeCashbookMethod(method, paymentType) {
    const fromType = normalizeSalePaymentMethod(method, paymentType);
    if (fromType === "store_credit" || fromType === "card") return fromType === "card" ? "bank" : "other";
    if (METHODS.has(fromType)) return fromType;
    return "other";
}

/**
 * Post a purchase payment delta into cashbook_entries.
 * Increase → outflow; decrease → compensating inflow.
 * source_id is a unique event id (uuid) so re-payments to a prior amount_paid still post.
 */
export async function postPurchasePaymentCashbookDelta({
    client = pool,
    tenantId,
    purchaseId,
    previousAmountPaid,
    nextAmountPaid,
    paymentType,
    paymentDate,
    invoiceNumber,
    creatorId,
    warehouseId = null,
}) {
    const prev = toMoney(previousAmountPaid);
    const next = toMoney(nextAmountPaid);
    const delta = toMoney(next - prev);
    if (Math.abs(delta) < 0.005) return null;

    const direction = delta > 0 ? "out" : "in";
    const amount = Math.abs(delta);
    const method = normalizeCashbookMethod(null, paymentType);
    const sourceId = uuidv4();
    const entryDate = paymentDate
        ? (paymentDate instanceof Date ? paymentDate : new Date(paymentDate)).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);
    const note = [
        direction === "out" ? "Supplier payment" : "Supplier payment reversal",
        invoiceNumber ? `PO ${invoiceNumber}` : null,
    ]
        .filter(Boolean)
        .join(" · ");

    const id = uuidv4();
    try {
        await client.query(
            `INSERT INTO cashbook_entries (
                id, tenant_id, warehouse_id, direction, amount, method, entry_date,
                note, source, source_id, related_id, creator_id, created_at, updated_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,'purchase_payment',$9,$10,$11,now(),now())`,
            [
                id,
                tenantId,
                warehouseId,
                direction,
                amount,
                method,
                entryDate,
                note,
                sourceId,
                purchaseId || null,
                creatorId || null,
            ]
        );
    } catch (err) {
        if (String(err?.code) === "23505") return null;
        throw err;
    }
    return id;
}

export async function createManualCashbookEntryService(user, payload = {}) {
    const direction = String(payload.direction || "").toLowerCase() === "in" ? "in" : "out";
    const amount = toMoney(payload.amount);
    if (!(amount > 0)) {
        const err = new Error("Amount must be greater than zero.");
        err.status = 400;
        throw err;
    }
    const method = normalizeCashbookMethod(payload.method || payload.payment_method, payload.payment_type);
    const entryDate = payload.entry_date || payload.date || new Date().toISOString().slice(0, 10);
    const note = payload.note != null ? String(payload.note).trim().slice(0, 500) || null : null;
    const warehouseId = payload.warehouse_id || user.warehouse_id || null;
    const id = uuidv4();

    await pool.query(
        `INSERT INTO cashbook_entries (
            id, tenant_id, warehouse_id, direction, amount, method, entry_date,
            note, source, source_id, creator_id, created_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,'manual',NULL,$9,now(),now())`,
        [id, user.tenant_id, warehouseId, direction, amount, method, entryDate, note, user.id]
    );

    const row = await pool.query(`SELECT * FROM cashbook_entries WHERE id = $1`, [id]);
    return row.rows[0];
}

function emptyWallets() {
    return { cash: 0, momo: 0, bank: 0, other: 0 };
}

/** Drop internal purchase UUIDs from notes (legacy rows + display). */
function sanitizeCashbookNote(note) {
    if (note == null || note === "") return null;
    const cleaned = String(note)
        .replace(/\s*·\s*purchase:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "")
        .replace(/^purchase:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\s*·\s*/gi, "")
        .replace(/^purchase:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/gi, "")
        .trim();
    return cleaned || null;
}

/**
 * Cash-based cashbook: sale collections + expenses + cashbook_entries (purchase + manual).
 *
 * Query:
 *  - startDate/endDate (end exclusive day bound) — omit for all time
 *  - limit (default 50, max 200 UI / 5000 export)
 *  - offset (default 0)
 */
export async function getCashbookService(user, requestQuery = {}) {
    const { tenant_id, user_type, id: userId } = user;

    const hasRange = Boolean(
        requestQuery.startDate || requestQuery.from || requestQuery.endDate || requestQuery.to
    );
    const defaultEnd = new Date();
    const startDate = hasRange
        ? requestQuery.startDate || requestQuery.from || "1970-01-01"
        : "1970-01-01";
    const endExclusiveRaw =
        requestQuery.endDate || requestQuery.to || (hasRange ? defaultEnd.toISOString().slice(0, 10) : null);

    let endDateInclusive;
    if (!hasRange || !endExclusiveRaw) {
        endDateInclusive = defaultEnd.toISOString().slice(0, 10);
    } else {
        const endEx = new Date(`${String(endExclusiveRaw).slice(0, 10)}T00:00:00`);
        endEx.setDate(endEx.getDate() - 1);
        endDateInclusive = endEx.toISOString().slice(0, 10);
        if (endDateInclusive < startDate) endDateInclusive = String(endExclusiveRaw).slice(0, 10);
    }
    const endExclusive = hasRange ? String(endExclusiveRaw).slice(0, 10) : "9999-12-31";

    const limitRaw = parseInt(requestQuery.limit ?? "50", 10);
    const offsetRaw = parseInt(requestQuery.offset ?? "0", 10);
    const forExport = String(requestQuery.export || "") === "1" || String(requestQuery.export || "") === "true";
    const maxLimit = forExport ? 5000 : 200;
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), maxLimit) : 50;
    const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? offsetRaw : 0;

    const restrictCreator = user_type != 1;
    const salesCreatorSql = restrictCreator ? "AND s.creator_id = $4" : "";
    const salesParams = restrictCreator
        ? [tenant_id, startDate, endExclusive, userId]
        : [tenant_id, startDate, endExclusive];
    const rangeParams = [tenant_id, startDate, endExclusive];

    const saleMethod = METHOD_BUCKET_SQL("sp.payment_method");
    const expenseMethod = METHOD_BUCKET_SQL("payment_method");
    const entryMethod = METHOD_BUCKET_SQL("method");

    // —— Period totals (full range, not just the page) ——
    const [salesInRes, expenseOutRes, entriesAggRes] = await Promise.all([
        pool.query(
            `SELECT
                COALESCE(SUM(sp.amount) FILTER (WHERE ${saleMethod} <> 'skip' AND sp.amount > 0), 0)::numeric AS total_in,
                COALESCE(SUM(sp.amount) FILTER (WHERE ${saleMethod} = 'cash' AND sp.amount > 0), 0)::numeric AS cash,
                COALESCE(SUM(sp.amount) FILTER (WHERE ${saleMethod} = 'momo' AND sp.amount > 0), 0)::numeric AS momo,
                COALESCE(SUM(sp.amount) FILTER (WHERE ${saleMethod} = 'bank' AND sp.amount > 0), 0)::numeric AS bank,
                COALESCE(SUM(sp.amount) FILTER (WHERE ${saleMethod} = 'other' AND sp.amount > 0), 0)::numeric AS other
             FROM sale_payments sp
             INNER JOIN sales s ON s.id = sp.sale_id AND s.tenant_id = sp.tenant_id
             WHERE sp.tenant_id = $1
               AND sp.created_at::date >= $2::date
               AND sp.created_at::date < $3::date
               ${salesCreatorSql}`,
            salesParams
        ),
        pool.query(
            `SELECT
                COALESCE(SUM(amount) FILTER (WHERE amount > 0), 0)::numeric AS total_out,
                COALESCE(SUM(amount) FILTER (WHERE ${expenseMethod} = 'cash' AND amount > 0), 0)::numeric AS cash,
                COALESCE(SUM(amount) FILTER (WHERE ${expenseMethod} = 'momo' AND amount > 0), 0)::numeric AS momo,
                COALESCE(SUM(amount) FILTER (WHERE ${expenseMethod} = 'bank' AND amount > 0), 0)::numeric AS bank,
                COALESCE(SUM(amount) FILTER (WHERE ${expenseMethod} = 'other' AND amount > 0), 0)::numeric AS other
             FROM expenses
             WHERE tenant_id = $1
               AND COALESCE(expense_date, created_at)::date >= $2::date
               AND COALESCE(expense_date, created_at)::date < $3::date`,
            rangeParams
        ),
        pool.query(
            `SELECT
                COALESCE(SUM(amount) FILTER (WHERE direction = 'in' AND amount > 0), 0)::numeric AS total_in,
                COALESCE(SUM(amount) FILTER (WHERE direction = 'out' AND amount > 0), 0)::numeric AS total_out,
                COALESCE(SUM(CASE WHEN direction = 'in' AND ${entryMethod} = 'cash' THEN amount
                                  WHEN direction = 'out' AND ${entryMethod} = 'cash' THEN -amount ELSE 0 END), 0)::numeric AS cash,
                COALESCE(SUM(CASE WHEN direction = 'in' AND ${entryMethod} = 'momo' THEN amount
                                  WHEN direction = 'out' AND ${entryMethod} = 'momo' THEN -amount ELSE 0 END), 0)::numeric AS momo,
                COALESCE(SUM(CASE WHEN direction = 'in' AND ${entryMethod} = 'bank' THEN amount
                                  WHEN direction = 'out' AND ${entryMethod} = 'bank' THEN -amount ELSE 0 END), 0)::numeric AS bank,
                COALESCE(SUM(CASE WHEN direction = 'in' AND ${entryMethod} = 'other' THEN amount
                                  WHEN direction = 'out' AND ${entryMethod} = 'other' THEN -amount ELSE 0 END), 0)::numeric AS other
             FROM cashbook_entries
             WHERE tenant_id = $1
               AND entry_date >= $2::date
               AND entry_date < $3::date`,
            rangeParams
        ),
    ]);

    const salesIn = salesInRes.rows[0] || {};
    const expenseOut = expenseOutRes.rows[0] || {};
    const entriesAgg = entriesAggRes.rows[0] || {};

    const totalInflow = toMoney(
        Number(salesIn.total_in || 0) + Number(entriesAgg.total_in || 0)
    );
    const totalOutflow = toMoney(
        Number(expenseOut.total_out || 0) + Number(entriesAgg.total_out || 0)
    );

    const periodWallets = {
        cash: toMoney(Number(salesIn.cash || 0) - Number(expenseOut.cash || 0) + Number(entriesAgg.cash || 0)),
        momo: toMoney(Number(salesIn.momo || 0) - Number(expenseOut.momo || 0) + Number(entriesAgg.momo || 0)),
        bank: toMoney(Number(salesIn.bank || 0) - Number(expenseOut.bank || 0) + Number(entriesAgg.bank || 0)),
        other: toMoney(Number(salesIn.other || 0) - Number(expenseOut.other || 0) + Number(entriesAgg.other || 0)),
    };

    // —— All-time wallet balances (aggregates, not row scans) ——
    const [allSalesRes, allExpensesRes, allEntriesRes] = await Promise.all([
        pool.query(
            `SELECT ${saleMethod} AS method, COALESCE(SUM(sp.amount), 0)::numeric AS total
             FROM sale_payments sp
             WHERE sp.tenant_id = $1 AND sp.amount > 0
             GROUP BY 1`,
            [tenant_id]
        ),
        pool.query(
            `SELECT ${expenseMethod} AS method, COALESCE(SUM(amount), 0)::numeric AS total
             FROM expenses
             WHERE tenant_id = $1 AND amount > 0
             GROUP BY 1`,
            [tenant_id]
        ),
        pool.query(
            `SELECT ${entryMethod} AS method,
                    COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0)::numeric AS total
             FROM cashbook_entries
             WHERE tenant_id = $1 AND amount > 0
             GROUP BY 1`,
            [tenant_id]
        ),
    ]);

    const allTimeWallets = emptyWallets();
    for (const row of allSalesRes.rows) {
        if (row.method === "skip" || !METHODS.has(row.method)) continue;
        allTimeWallets[row.method] = toMoney(allTimeWallets[row.method] + Number(row.total || 0));
    }
    for (const row of allExpensesRes.rows) {
        if (row.method === "skip" || !METHODS.has(row.method)) continue;
        allTimeWallets[row.method] = toMoney(allTimeWallets[row.method] - Number(row.total || 0));
    }
    for (const row of allEntriesRes.rows) {
        if (row.method === "skip" || !METHODS.has(row.method)) continue;
        allTimeWallets[row.method] = toMoney(allTimeWallets[row.method] + Number(row.total || 0));
    }

    // —— Paged movements (newest first) ——
    const unionSql = `
        SELECT * FROM (
            SELECT
                sp.id::text AS id,
                (sp.created_at::date)::text AS date,
                sp.created_at AS sort_ts,
                'in'::text AS direction,
                sp.amount::numeric AS amount,
                ${saleMethod} AS method,
                'sale_payment'::text AS type,
                s.invoice_number AS reference,
                NULL::text AS note,
                s.id::text AS entity_id
            FROM sale_payments sp
            INNER JOIN sales s ON s.id = sp.sale_id AND s.tenant_id = sp.tenant_id
            WHERE sp.tenant_id = $1
              AND sp.created_at::date >= $2::date
              AND sp.created_at::date < $3::date
              AND sp.amount > 0
              ${salesCreatorSql}

            UNION ALL

            SELECT
                id::text,
                (COALESCE(expense_date, created_at)::date)::text,
                COALESCE(expense_date, created_at),
                'out'::text,
                amount::numeric,
                ${expenseMethod},
                'expense'::text,
                voucher,
                description,
                id::text AS entity_id
            FROM expenses
            WHERE tenant_id = $1
              AND COALESCE(expense_date, created_at)::date >= $2::date
              AND COALESCE(expense_date, created_at)::date < $3::date
              AND amount > 0

            UNION ALL

            SELECT
                id::text,
                entry_date::text,
                entry_date::timestamp,
                direction::text,
                amount::numeric,
                ${entryMethod},
                CASE WHEN source = 'manual' THEN 'manual' ELSE 'purchase_payment' END,
                source_id::text,
                note,
                CASE
                    WHEN source = 'purchase_payment' THEN COALESCE(
                        related_id::text,
                        substring(note FROM 'purchase:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')
                    )
                    ELSE NULL::text
                END AS entity_id
            FROM cashbook_entries
            WHERE tenant_id = $1
              AND entry_date >= $2::date
              AND entry_date < $3::date
              AND amount > 0
        ) m
        WHERE method <> 'skip'
        ORDER BY date DESC, sort_ts DESC, id DESC
    `;

    const countParams = salesParams;
    const pageParams = [...salesParams, limit, offset];

    const [countRes, pageRes] = await Promise.all([
        pool.query(`SELECT COUNT(*)::int AS total FROM (${unionSql}) counted`, countParams),
        pool.query(`${unionSql} LIMIT $${salesParams.length + 1} OFFSET $${salesParams.length + 2}`, pageParams),
    ]);

    const recordsTotal = Number(countRes.rows[0]?.total || 0);
    const records = (pageRes.rows || []).map((row) => ({
        id: row.id,
        date: row.date,
        direction: row.direction,
        amount: toMoney(row.amount),
        method: METHODS.has(row.method) ? row.method : "other",
        type: row.type,
        reference: row.reference || null,
        note: sanitizeCashbookNote(row.note),
        entity_id: row.entity_id || null,
    }));

    const wallets = ["cash", "momo", "bank", "other"].map((method) => ({
        method,
        period_net: toMoney(periodWallets[method] || 0),
        balance: toMoney(allTimeWallets[method] || 0),
    }));

    return {
        startDate: hasRange ? startDate : null,
        endDate: hasRange ? endDateInclusive : null,
        totalInflow,
        totalOutflow,
        netFlow: toMoney(totalInflow - totalOutflow),
        records,
        records_total: recordsTotal,
        limit,
        offset,
        has_more: offset + records.length < recordsTotal,
        wallets,
    };
}
