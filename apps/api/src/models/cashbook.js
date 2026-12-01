import pool from "../config/db.js";
import { v4 as uuidv4 } from "uuid";
import { toMoney, normalizeSalePaymentMethod } from "./saleCredit.js";

const METHODS = new Set(["cash", "momo", "bank", "other"]);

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
        purchaseId ? `purchase:${purchaseId}` : null,
    ]
        .filter(Boolean)
        .join(" · ");

    const id = uuidv4();
    try {
        await client.query(
            `INSERT INTO cashbook_entries (
                id, tenant_id, warehouse_id, direction, amount, method, entry_date,
                note, source, source_id, creator_id, created_at, updated_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,'purchase_payment',$9,$10,now(),now())`,
            [id, tenantId, warehouseId, direction, amount, method, entryDate, note, sourceId, creatorId || null]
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

function walletBucket() {
    return { cash: 0, momo: 0, bank: 0, other: 0 };
}

function addWallet(w, method, signedAmount) {
    const key = METHODS.has(method) ? method : "other";
    w[key] = toMoney((w[key] || 0) + signedAmount);
}

/**
 * Cash-based cashbook: sale collections + expenses + cashbook_entries (purchase + manual).
 */
export async function getCashbookService(user, requestQuery = {}) {
    const { tenant_id, user_type, id: userId } = user;

    const hasRange = Boolean(
        requestQuery.startDate || requestQuery.from || requestQuery.endDate || requestQuery.to
    );
    // Match reports UI: missing range = all time. With a range, endDate may be exclusive (day after).
    const defaultEnd = new Date();
    const startDate = hasRange
        ? requestQuery.startDate || requestQuery.from || "1970-01-01"
        : "1970-01-01";
    const endExclusiveRaw =
        requestQuery.endDate || requestQuery.to || (hasRange ? defaultEnd.toISOString().slice(0, 10) : null);
    // Convert exclusive end (web/mobile convention) to inclusive date for BETWEEN/display.
    let endDateInclusive;
    if (!hasRange || !endExclusiveRaw) {
        endDateInclusive = defaultEnd.toISOString().slice(0, 10);
    } else {
        const endEx = new Date(`${String(endExclusiveRaw).slice(0, 10)}T00:00:00`);
        endEx.setDate(endEx.getDate() - 1);
        endDateInclusive = endEx.toISOString().slice(0, 10);
        if (endDateInclusive < startDate) endDateInclusive = String(endExclusiveRaw).slice(0, 10);
    }
    // Prefer inclusive filter via [start, endExclusive)
    const endExclusive = hasRange
        ? String(endExclusiveRaw).slice(0, 10)
        : "9999-12-31";

    const records = [];
    let totalInflow = 0;
    let totalOutflow = 0;
    const periodWallets = walletBucket();

    // Sale collections (true cash in)
    const salesWhere = [
        "sp.tenant_id = $1",
        "sp.created_at::date >= $2::date",
        "sp.created_at::date < $3::date",
    ];
    const salesParams = [tenant_id, startDate, endExclusive];
    if (user_type != 1) {
        salesWhere.push("s.creator_id = $4");
        salesParams.push(userId);
    }
    const salesResult = await pool.query(
        `SELECT sp.id, sp.amount, sp.payment_method, sp.created_at, s.invoice_number
         FROM sale_payments sp
         INNER JOIN sales s ON s.id = sp.sale_id AND s.tenant_id = sp.tenant_id
         WHERE ${salesWhere.join(" AND ")}
         ORDER BY sp.created_at ASC`,
        salesParams
    );
    for (const row of salesResult.rows) {
        const amount = toMoney(row.amount);
        if (amount <= 0) continue;
        const rawMethod = String(row.payment_method || "").toLowerCase();
        if (rawMethod === "store_credit" || rawMethod === "credit") continue;
        const method = normalizeCashbookMethod(row.payment_method);
        totalInflow += amount;
        addWallet(periodWallets, method, amount);
        const d = row.created_at;
        const date = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
        records.push({
            id: row.id,
            date,
            direction: "in",
            amount,
            method,
            type: "sale_payment",
            reference: row.invoice_number || null,
            note: null,
        });
    }

    // Expenses (cash out)
    const expensesResult = await pool.query(
        `SELECT id, amount, payment_method, COALESCE(expense_date, created_at) AS dt, voucher, description
         FROM expenses
         WHERE tenant_id = $1
           AND COALESCE(expense_date, created_at)::date >= $2::date
           AND COALESCE(expense_date, created_at)::date < $3::date
         ORDER BY dt ASC`,
        [tenant_id, startDate, endExclusive]
    );
    for (const row of expensesResult.rows) {
        const amount = toMoney(row.amount);
        if (amount <= 0) continue;
        const method = normalizeCashbookMethod(row.payment_method);
        totalOutflow += amount;
        addWallet(periodWallets, method, -amount);
        const d = row.dt;
        const date = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
        records.push({
            id: row.id,
            date,
            direction: "out",
            amount,
            method,
            type: "expense",
            reference: row.voucher || null,
            note: row.description || null,
        });
    }

    // Manual + purchase payment deltas
    const entriesResult = await pool.query(
        `SELECT id, direction, amount, method, entry_date, note, source, source_id
         FROM cashbook_entries
         WHERE tenant_id = $1
           AND entry_date >= $2::date
           AND entry_date < $3::date
         ORDER BY entry_date ASC, created_at ASC`,
        [tenant_id, startDate, endExclusive]
    );
    for (const row of entriesResult.rows) {
        const amount = toMoney(row.amount);
        if (amount <= 0) continue;
        const method = normalizeCashbookMethod(row.method);
        const signed = row.direction === "in" ? amount : -amount;
        if (row.direction === "in") totalInflow += amount;
        else totalOutflow += amount;
        addWallet(periodWallets, method, signed);
        const d = row.entry_date;
        const date = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
        records.push({
            id: row.id,
            date,
            direction: row.direction,
            amount,
            method,
            type: row.source === "manual" ? "manual" : "purchase_payment",
            reference: row.source_id || null,
            note: row.note || null,
        });
    }

    records.sort((a, b) => {
        const c = a.date.localeCompare(b.date);
        return c !== 0 ? c : String(a.id || "").localeCompare(String(b.id || ""));
    });

    // All-time wallet pots (from day one)
    const allTimeWallets = walletBucket();
    const allSales = await pool.query(
        `SELECT sp.amount, sp.payment_method
         FROM sale_payments sp
         WHERE sp.tenant_id = $1`,
        [tenant_id]
    );
    for (const row of allSales.rows) {
        const rawMethod = String(row.payment_method || "").toLowerCase();
        if (rawMethod === "store_credit" || rawMethod === "credit") continue;
        const amount = toMoney(row.amount);
        if (amount <= 0) continue;
        addWallet(allTimeWallets, normalizeCashbookMethod(row.payment_method), amount);
    }
    const allExpenses = await pool.query(
        `SELECT amount, payment_method FROM expenses WHERE tenant_id = $1`,
        [tenant_id]
    );
    for (const row of allExpenses.rows) {
        const amount = toMoney(row.amount);
        if (amount <= 0) continue;
        addWallet(allTimeWallets, normalizeCashbookMethod(row.payment_method), -amount);
    }
    const allEntries = await pool.query(
        `SELECT direction, amount, method FROM cashbook_entries WHERE tenant_id = $1`,
        [tenant_id]
    );
    for (const row of allEntries.rows) {
        const amount = toMoney(row.amount);
        if (amount <= 0) continue;
        addWallet(
            allTimeWallets,
            normalizeCashbookMethod(row.method),
            row.direction === "in" ? amount : -amount
        );
    }

    const wallets = ["cash", "momo", "bank", "other"].map((method) => ({
        method,
        period_net: toMoney(periodWallets[method] || 0),
        balance: toMoney(allTimeWallets[method] || 0),
    }));

    return {
        startDate: hasRange ? startDate : null,
        endDate: hasRange ? endDateInclusive : null,
        totalInflow: toMoney(totalInflow),
        totalOutflow: toMoney(totalOutflow),
        netFlow: toMoney(totalInflow - totalOutflow),
        records,
        wallets,
    };
}
