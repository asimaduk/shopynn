import pool from "../config/db.js";
import { v4 as uuidv4 } from 'uuid';
import { getUserPermissionsService } from "./userRole.js";
import { defaultMinimumStockLevel } from "../util/reorderLevel.js";
import { postPurchasePaymentCashbookDelta } from "./cashbook.js";
import { toMoney } from "./saleCredit.js";

const canViewAllPurchasesForUser = async (user) => {
    if (Number(user.user_type) === 1) return true;
    const permissionCodes = Array.isArray(user.permissions)
        ? user.permissions
        : await getUserPermissionsService(user.id, user.tenant_id).catch(() => []);
    // Admins with sales.view_all historically lacked purchases.view_all; treat either as tenant-wide list access.
    return (
        permissionCodes.includes("purchases.view_all") ||
        permissionCodes.includes("sales.view_all")
    );
};

export const getAllPurchasesService = async (user, requestQuery = {}) => {
    const conditions = ["purchases.tenant_id = $1"];
    const params = [user.tenant_id];
    let paramIndex = 2;

    const canViewAll = await canViewAllPurchasesForUser(user);
    const receivedBy = requestQuery.receivedBy || requestQuery.attendantId || null;
    const suppliedBy = requestQuery.suppliedBy || requestQuery.supplierId || null;

    if (!canViewAll) {
        // Staff without view-all: only own receipts. Extra attendant filter is ignored unless it is self.
        conditions.push(`purchases.receiver_id = $${paramIndex}`);
        params.push(user.id);
        paramIndex++;
    } else if (receivedBy) {
        conditions.push(`purchases.receiver_id = $${paramIndex}`);
        params.push(receivedBy);
        paramIndex++;
    }

    if (suppliedBy) {
        conditions.push(`purchases.supplier_id = $${paramIndex}`);
        params.push(suppliedBy);
        paramIndex++;
    }

    if (requestQuery.startDate && requestQuery.endDate) {
        conditions.push(`purchases.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`);
        params.push(requestQuery.startDate, requestQuery.endDate);
        paramIndex += 2;
    }

    const currentStatus = requestQuery?.current_status ?? requestQuery?.currentStatus;
    if (currentStatus !== undefined && currentStatus !== null && currentStatus !== '') {
        const cs = parseInt(currentStatus, 10);
        if (!Number.isNaN(cs)) {
            conditions.push(`purchases.current_status = $${paramIndex}`);
            params.push(cs);
            paramIndex++;
        }
    }

    const where = conditions.join(" AND ");
    const selectSql = `
        SELECT
            purchases.id,
            purchases.number_of_items,
            purchases.total_amount,
            purchases.discount_amount,
            purchases.amount_paid,
            purchases.invoice_number,
            purchases.created_at,
            purchases.current_status,
            purchases.payment_type,
            purchases.payment_status,
            purchases.payment_date,
            purchases.payment_reference,
            purchases.due_date,
            purchases.notes,
            suppliers.name AS supplier,
            users.first_name AS receiver_first_name,
            users.last_name AS receiver_last_name,
            NULLIF(TRIM(CONCAT(COALESCE(users.first_name, ''), ' ', COALESCE(users.last_name, ''))), '') AS receiver_name,
            NULLIF(TRIM(CONCAT(COALESCE(users.first_name, ''), ' ', COALESCE(users.last_name, ''))), '') AS attendant
        FROM purchases
        LEFT JOIN suppliers ON purchases.supplier_id = suppliers.id
        LEFT JOIN users ON purchases.receiver_id = users.id
        WHERE ${where}
        ORDER BY purchases.created_at DESC
    `;

    const limitRaw = requestQuery.limit ?? requestQuery.pageSize;
    const hasLimit = limitRaw !== undefined && limitRaw !== null && String(limitRaw).trim() !== '';
    if (!hasLimit) {
        const result = await pool.query(selectSql, params);
        return result.rows;
    }

    let limit = parseInt(limitRaw, 10);
    if (Number.isNaN(limit) || limit <= 0) limit = 20;
    if (limit > 100) limit = 100;

    let offset = parseInt(requestQuery.offset ?? requestQuery.skip ?? 0, 10);
    if (Number.isNaN(offset) || offset < 0) offset = 0;

    const countResult = await pool.query(
        `SELECT COUNT(*)::int AS total FROM purchases WHERE ${where}`,
        params
    );
    const total = Number(countResult.rows[0]?.total || 0);

    const pageParams = [...params, limit, offset];
    const pageResult = await pool.query(
        `${selectSql} LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
        pageParams
    );

    return {
        items: pageResult.rows,
        total,
        limit,
        offset,
    };
};

/**
 * Purchases summary for a tenant.
 * Returns:
 *  - totalPurchases: sum of total_amount
 *  - purchaseCount: number of purchase records
 *  - supplierCount: distinct suppliers in the period
 *  - supplierPurchases: list of purchases with supplier info (invoice_number, total_amount, date)
 * Date range:
 *  - default: all time when start/end omitted
 *  - override via startDate/endDate or from/to (endDate treated as exclusive day bound)
 * Respects user_type: non-admin only sees purchases where receiver_id = user.id.
 */
export const getPurchasesSummaryService = async (user, requestQuery = {}) => {
    const { tenant_id, id: userId } = user;

    const today = new Date();
    const hasRange = Boolean(
        requestQuery.startDate || requestQuery.from || requestQuery.endDate || requestQuery.to
    );
    // Missing range = all time (mobile/web "All time" sends no dates).
    const startDate = hasRange
        ? requestQuery.startDate || requestQuery.from || "1970-01-01"
        : "1970-01-01";
    const endDate = hasRange
        ? requestQuery.endDate || requestQuery.to || today.toISOString().slice(0, 10)
        : "9999-12-31";

    const conditions = ["p.tenant_id = $1", "p.created_at >= $2::date", "p.created_at < $3::date"];
    const params = [tenant_id, startDate, endDate];
    let paramIndex = 4;

    const canViewAll = await canViewAllPurchasesForUser(user);
    if (!canViewAll) {
        conditions.push(`p.receiver_id = $${paramIndex}`);
        params.push(userId);
        paramIndex++;
    }

    const where = conditions.join(" AND ");

    const summaryQuery = `
        SELECT
            COUNT(*)::int AS purchase_count,
            COALESCE(SUM(p.total_amount), 0)::numeric AS total_purchases,
            COUNT(DISTINCT p.supplier_id)::int AS supplier_count
        FROM purchases p
        WHERE ${where}
    `;
    const summaryResult = await pool.query(summaryQuery, params);
    const summaryRow = summaryResult.rows[0] || {
        purchase_count: 0,
        total_purchases: 0,
        supplier_count: 0,
    };

    const listQuery = `
        SELECT
            p.id,
            p.invoice_number,
            p.total_amount,
            p.created_at,
            p.supplier_id,
            s.name AS supplier_name
        FROM purchases p
        LEFT JOIN suppliers s ON p.supplier_id = s.id
        WHERE ${where}
        ORDER BY p.created_at DESC, p.invoice_number ASC
    `;
    const listResult = await pool.query(listQuery, params);

    return {
        startDate,
        endDate,
        totalPurchases: Number(summaryRow.total_purchases || 0),
        purchaseCount: Number(summaryRow.purchase_count || 0),
        supplierCount: Number(summaryRow.supplier_count || 0),
        supplierPurchases: listResult.rows.map((row) => ({
            purchase_id: row.id,
            supplier_id: row.supplier_id,
            supplier_name: row.supplier_name,
            invoice_number: row.invoice_number,
            totalAmount: Number(row.total_amount || 0),
            date: row.created_at,
        })),
    };
};

/**
 * Suppliers summary: total purchases, purchase count, and per-supplier totals.
 * Default: all time when start/end omitted. Override via startDate/endDate or from/to
 * (endDate treated as exclusive day bound).
 * Filters: tenant_id (from user), optional warehouse_id.
 * Respects user_type: non-admin only sees purchases where receiver_id = user.id.
 */
export const getSuppliersSummaryService = async (user, requestQuery = {}) => {
    const { tenant_id, id: userId } = user;

    const today = new Date();
    const hasRange = Boolean(
        requestQuery.startDate || requestQuery.from || requestQuery.endDate || requestQuery.to
    );
    // Missing range = all time (mobile/web "All time" sends no dates).
    const startDate = hasRange
        ? requestQuery.startDate || requestQuery.from || "1970-01-01"
        : "1970-01-01";
    const endDate = hasRange
        ? requestQuery.endDate || requestQuery.to || today.toISOString().slice(0, 10)
        : "9999-12-31";

    const conditions = ["p.tenant_id = $1", "p.created_at >= $2::date", "p.created_at < $3::date"];
    const params = [tenant_id, startDate, endDate];
    let paramIndex = 4;

    const canViewAll = await canViewAllPurchasesForUser(user);
    if (!canViewAll) {
        conditions.push(`p.receiver_id = $${paramIndex}`);
        params.push(userId);
        paramIndex++;
    }

    const warehouseId = requestQuery.warehouseId ?? requestQuery.warehouse_id;
    if (warehouseId) {
        conditions.push(`p.warehouse_id = $${paramIndex}`);
        params.push(warehouseId);
        paramIndex++;
    }

    const where = conditions.join(" AND ");

    const summaryQuery = `
        SELECT
            COUNT(*)::int AS purchase_count,
            COALESCE(SUM(p.total_amount), 0)::numeric AS total_purchases
        FROM purchases p
        WHERE ${where}
    `;
    const summaryResult = await pool.query(summaryQuery, params);
    const summaryRow = summaryResult.rows[0] || {
        purchase_count: 0,
        total_purchases: 0,
    };

    const listQuery = `
        SELECT
            p.supplier_id,
            s.name AS supplier_name,
            s.phone AS supplier_phone,
            COUNT(p.id)::int AS purchase_count,
            COALESCE(SUM(p.total_amount), 0)::numeric AS total_purchases
        FROM purchases p
        LEFT JOIN suppliers s ON p.supplier_id = s.id
        WHERE ${where}
        GROUP BY p.supplier_id, s.name, s.phone
        ORDER BY total_purchases DESC, purchase_count DESC, supplier_name ASC
    `;
    const listResult = await pool.query(listQuery, params);

    const suppliers = listResult.rows.map((row) => ({
        supplier_id: row.supplier_id,
        supplier_name: row.supplier_name,
        supplier_phone: row.supplier_phone,
        purchaseCount: Number(row.purchase_count || 0),
        totalPurchases: Number(row.total_purchases || 0),
    }));

    return {
        startDate,
        endDate,
        totalPurchases: Number(summaryRow.total_purchases || 0),
        purchaseCount: Number(summaryRow.purchase_count || 0),
        supplierCount: suppliers.length,
        suppliers,
    };
};

export const getPurchasesBySupplierIdService = async (user, supplier_id, requestQuery = {}) => {
    const conditions = ["purchases.tenant_id = $1", "purchases.supplier_id = $2"];
    const params = [user.tenant_id, supplier_id];
    let paramIndex = 3;

    const canViewAll = await canViewAllPurchasesForUser(user);
    if (!canViewAll) {
        conditions.push("purchases.receiver_id = $" + paramIndex);
        params.push(user.id);
        paramIndex += 1;
    }

    if (requestQuery.startDate && requestQuery.endDate) {
        conditions.push("purchases.created_at BETWEEN $" + paramIndex + " AND $" + (paramIndex + 1));
        params.push(requestQuery.startDate, requestQuery.endDate);
    }

    const where = conditions.join(" AND ");
    const query = `SELECT purchases.id, purchases.number_of_items, purchases.total_amount, purchases.discount_amount, purchases.invoice_number, purchases.created_at, purchases.current_status, purchases.notes,
                          users.first_name AS receiver_first_name, users.last_name AS receiver_last_name
                   FROM purchases
                   LEFT JOIN users ON purchases.receiver_id = users.id
                   WHERE ${where}
                   ORDER BY purchases.created_at DESC`;
    const result = await pool.query(query, params);
    return result.rows;
};

const PURCHASE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Accepts a purchase id or the invoice number shown in the receipt URL. */
export const resolvePurchaseId = async (tenantId, key) => {
    let raw = String(key || '').trim();
    try {
        raw = decodeURIComponent(raw);
    } catch {
        // keep the raw segment when it is not encoded
    }
    if (PURCHASE_UUID_RE.test(raw)) return raw;
    if (!raw || raw.includes('/')) return null;
    const { rows } = await pool.query(
        `SELECT id FROM purchases WHERE tenant_id = $1 AND invoice_number = $2 LIMIT 2`,
        [tenantId, raw]
    );
    if (rows.length !== 1) return null;
    return rows[0].id;
};

export const getPurchaseByIdService = async (id) => {
    const result = await pool.query(
        `SELECT purchases.id, purchases.number_of_items, purchases.total_amount, purchases.discount_amount,
                purchases.amount_paid, purchases.invoice_number, purchases.created_at, purchases.current_status,
                purchases.payment_type, purchases.payment_status, purchases.payment_date, purchases.payment_reference,
                purchases.payment_number, purchases.due_date, purchases.notes,
                suppliers.name as supplier, suppliers.manager as supplier_manager, suppliers.phone,
                suppliers.address as supplier_address,
                users.first_name AS receiver_first_name,
                users.last_name AS receiver_last_name,
                NULLIF(TRIM(CONCAT(COALESCE(users.first_name, ''), ' ', COALESCE(users.last_name, ''))), '') AS receiver_name,
                NULLIF(TRIM(CONCAT(COALESCE(users.first_name, ''), ' ', COALESCE(users.last_name, ''))), '') AS attendant
         FROM purchases
         LEFT JOIN suppliers ON purchases.supplier_id = suppliers.id
         LEFT JOIN users ON purchases.receiver_id = users.id
         WHERE purchases.id = $1`,
        [id]
    );
    const rs = result.rows[0];

    const x = await pool.query(
        `SELECT pd.id, pd.quantity, pd.unit_price, pd.created_at, products.id, products.name, products.thumbnail,
                products.sku, products.slug, pd.id AS purchase_detail_id,
                COALESCE((
                    SELECT SUM(rd.quantity) FROM return_details rd
                    JOIN returns r ON r.id = rd.return_id
                    WHERE rd.purchase_detail_id = pd.id AND r.status = 'completed'
                ), 0)::float AS returned_qty
         FROM purchasedetails pd LEFT JOIN products ON pd.product_id = products.id
         WHERE pd.purchase_id = $1`,
        [id]
    );
    if(x.rows) {
        rs['products'] = x.rows;
    }
    else {
        rs['products'] = [];
    }
    return rs;
}

/** payment_status: 0=unpaid, 1=paid, 2=partial. payment_type: 1=cash, 2=momo, 3=bank, 4=other */
function normalizePurchasePayment(payload, netTotal) {
    const statusRaw = Number(payload.payment_status);
    const payment_status = [0, 1, 2].includes(statusRaw) ? statusRaw : 0;
    const typeRaw = Number(payload.payment_type);
    const payment_type = [1, 2, 3, 4].includes(typeRaw) ? typeRaw : null;

    let amount_paid = Number(payload.amount_paid);
    if (!Number.isFinite(amount_paid) || amount_paid < 0) amount_paid = 0;

    if (payment_status === 0) {
        return {
            payment_status: 0,
            payment_type: null,
            amount_paid: 0,
            payment_reference: null,
            payment_number: null,
            payment_date: null,
            due_date: payload.due_date ? new Date(payload.due_date) : null
        };
    }

    if (payment_status === 1) {
        amount_paid = amount_paid > 0 ? Math.min(amount_paid, netTotal) : netTotal;
    } else {
        // partial
        if (amount_paid <= 0) amount_paid = 0;
        if (amount_paid >= netTotal) {
            return normalizePurchasePayment({ ...payload, payment_status: 1, amount_paid: netTotal }, netTotal);
        }
    }

    const ref = payload.payment_reference != null ? String(payload.payment_reference).trim().slice(0, 50) : '';
    const num = payload.payment_number != null ? String(payload.payment_number).trim().slice(0, 50) : '';

    return {
        payment_status,
        payment_type: payment_type || 1,
        amount_paid,
        payment_reference: ref || null,
        payment_number: num || null,
        payment_date: payload.payment_date ? new Date(payload.payment_date) : new Date(),
        due_date: payload.due_date ? new Date(payload.due_date) : null
    };
}

export const createPurchaseService = async (payload, externalClient = null) => {
    const client = externalClient || (await pool.connect());
    const manageTx = !externalClient;

    try {
        if (manageTx) await client.query('BEGIN');
        const { discount_amount, tenant_id, invoice_number, current_status, warehouse_id, supplier_id, products, notes, creator_id } = payload;
        
        if(!products || !products.length) {
            throw new Error("Products list cannot be empty.");
        }

        const total_amount = products.reduce((accumulator, currentItem) => accumulator + Number(currentItem.quantity * currentItem.unit_price), 0);
        const discount = Number(discount_amount) || 0;
        const netTotal = Math.max(0, total_amount - discount);
        const number_of_items = products.reduce((accumulator, currentItem) => accumulator + Number(currentItem.quantity), 0);
        const payment = normalizePurchasePayment(payload, netTotal);

        const id = uuidv4();
        const result = await client.query(`
            INSERT INTO purchases (
                id, number_of_items, total_amount, discount_amount, amount_paid, tenant_id, invoice_number,
                current_status, receiver_id, warehouse_id, supplier_id, notes,
                payment_type, payment_status, payment_date, payment_reference, payment_number, due_date, created_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
            RETURNING *`,
            [
                id, number_of_items, total_amount, discount, payment.amount_paid, tenant_id, invoice_number,
                current_status, creator_id, warehouse_id, supplier_id, notes,
                payment.payment_type, payment.payment_status, payment.payment_date,
                payment.payment_reference, payment.payment_number, payment.due_date, new Date()
            ]
        );

        for (const prod of products) {
            const qty = Number(prod.quantity);
            const unitCost = Number(prod.unit_price);
            if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitCost) || unitCost <= 0) {
                const err = new Error("Each item needs a quantity above zero and a unit cost greater than zero.");
                err.status = 400;
                throw err;
            }

            // Weighted average: existing stock at the old cost plus this delivery at its cost.
            const rp = await client.query(
                `UPDATE products SET
                    actual_cost = CASE
                        WHEN COALESCE(inventory, 0) <= 0 OR actual_cost IS NULL THEN $2::numeric
                        ELSE ROUND((inventory * actual_cost + $1::numeric * $2::numeric) / (inventory + $1::numeric), 2)
                    END,
                    inventory = COALESCE(inventory, 0) + $1,
                    updated_at = $3
                 WHERE id = $4 AND tenant_id = $5
                 RETURNING id`,
                [qty, unitCost, new Date(), prod.id, tenant_id]
            );
            if (!rp.rowCount) {
                const err = new Error("Product not found.");
                err.status = 404;
                throw err;
            }

            const r1 = await client.query("SELECT id, quantity_available FROM inventories where product_id = $1 AND warehouse_id=$2", [prod.id, warehouse_id]);
            if(r1.rowCount) {
                await client.query("UPDATE inventories SET quantity_available = quantity_available + $1, updated_at=$2 WHERE id=$3 RETURNING *",[prod.quantity, new Date(), r1.rows[0].id]);
            }
            else {
                const newId = uuidv4();
                const minLevel = await defaultMinimumStockLevel(client, tenant_id, prod.id);
                await client.query("INSERT INTO inventories (id, quantity_available, minimum_stock_level, product_id, warehouse_id, creator_id, tenant_id, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",[newId, prod.quantity, minLevel, prod.id, warehouse_id, creator_id, tenant_id, new Date()]);
            }

            const _newId = uuidv4();
            await client.query("INSERT INTO purchasedetails (id, purchase_id, product_id, unit_price, quantity, supplier_id, warehouse_id, tenant_id, created_at, creator_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id",[_newId, result.rows[0].id, prod.id, prod.unit_price, prod.quantity, supplier_id, warehouse_id, tenant_id, new Date(), creator_id]);
        }

        if (toMoney(payment.amount_paid) > 0) {
            await postPurchasePaymentCashbookDelta({
                client,
                tenantId: tenant_id,
                purchaseId: result.rows[0].id,
                previousAmountPaid: 0,
                nextAmountPaid: payment.amount_paid,
                paymentType: payment.payment_type,
                paymentDate: payment.payment_date,
                invoiceNumber: invoice_number,
                creatorId: creator_id,
                warehouseId: warehouse_id,
            });
        }

        if (manageTx) await client.query('COMMIT');
        return { status: 201, id: result.rows[0].id };
    } catch (error) {
        if (manageTx) await client.query('ROLLBACK');
        throw error;
    } finally {
        if (manageTx) client.release();
    }
}

export const updatePurchaseService = async (payload) => {
    const { id, number_of_items, total_amount, discount_amount } = payload;
    const result = await pool.query(`
        UPDATE purchases SET number_of_items=$1, total_amount=$2, discount_amount=$3, updated_at=$4  WHERE id=$5 RETURNING *`,
        [number_of_items, total_amount, discount_amount, new Date(), id]
    );

    return result.rows[0];
}

/**
 * Record / update payment fields on an existing purchase (paid / partial / unpaid).
 */
export const updatePurchasePaymentService = async (user, purchaseId, payload = {}) => {
    const existing = await pool.query(
        `SELECT id, total_amount, discount_amount, amount_paid, tenant_id, invoice_number, warehouse_id
         FROM purchases
         WHERE id = $1 AND tenant_id = $2`,
        [purchaseId, user.tenant_id]
    );
    if (!existing.rowCount) {
        const err = new Error("Purchase not found.");
        err.status = 404;
        throw err;
    }

    const row = existing.rows[0];
    const previousAmountPaid = toMoney(row.amount_paid);
    const netTotal = Math.max(0, Number(row.total_amount || 0) - Number(row.discount_amount || 0));
    const payment = normalizePurchasePayment(payload, netTotal);

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query(
            `UPDATE purchases
             SET payment_status = $1,
                 payment_type = $2,
                 amount_paid = $3,
                 payment_reference = $4,
                 payment_number = $5,
                 payment_date = $6,
                 due_date = $7,
                 updated_at = $8
             WHERE id = $9 AND tenant_id = $10`,
            [
                payment.payment_status,
                payment.payment_type,
                payment.amount_paid,
                payment.payment_reference,
                payment.payment_number,
                payment.payment_date,
                payment.due_date,
                new Date(),
                purchaseId,
                user.tenant_id,
            ]
        );

        await postPurchasePaymentCashbookDelta({
            client,
            tenantId: user.tenant_id,
            purchaseId,
            previousAmountPaid,
            nextAmountPaid: payment.amount_paid,
            paymentType: payment.payment_type,
            paymentDate: payment.payment_date,
            invoiceNumber: row.invoice_number,
            creatorId: user.id,
            warehouseId: row.warehouse_id,
        });

        await client.query("COMMIT");
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }

    return getPurchaseByIdService(purchaseId);
};

/**
 * Supplier AP: purchases with balance_due = total - discount - amount_paid > 0.02
 */
export const getOutstandingApService = async (user, requestQuery = {}) => {
    const tenantId = user.tenant_id;
    const supplierId = requestQuery.supplier_id || requestQuery.supplierId || null;
    const groupBySupplier =
        requestQuery.group_by === "supplier" ||
        requestQuery.groupBy === "supplier" ||
        requestQuery.by_supplier === "1" ||
        requestQuery.by_supplier === "true";

    const canViewAll = await canViewAllPurchasesForUser(user);
    const balanceExpr =
        `(COALESCE(purchases.total_amount, 0) - COALESCE(purchases.discount_amount, 0) - COALESCE(purchases.amount_paid, 0))`;

    if (groupBySupplier) {
        const params = [tenantId];
        let where = `purchases.tenant_id = $1 AND ${balanceExpr} > 0.02 AND purchases.supplier_id IS NOT NULL`;
        let paramIndex = 2;
        if (!canViewAll) {
            where += ` AND purchases.receiver_id = $${paramIndex}`;
            params.push(user.id);
            paramIndex += 1;
        }
        if (supplierId) {
            where += ` AND purchases.supplier_id = $${paramIndex}`;
            params.push(supplierId);
            paramIndex += 1;
        }
        const result = await pool.query(
            `SELECT
                purchases.supplier_id,
                suppliers.name AS supplier_name,
                suppliers.phone AS supplier_phone,
                COUNT(purchases.id)::int AS open_purchases,
                COALESCE(SUM(${balanceExpr}), 0)::numeric AS balance_due,
                COALESCE(SUM(purchases.amount_paid), 0)::numeric AS amount_paid,
                COALESCE(SUM(COALESCE(purchases.total_amount, 0) - COALESCE(purchases.discount_amount, 0)), 0)::numeric AS total_amount,
                MIN(purchases.created_at) AS oldest_purchase_at,
                MAX(purchases.created_at) AS newest_purchase_at
             FROM purchases
             LEFT JOIN suppliers ON suppliers.id = purchases.supplier_id
             WHERE ${where}
             GROUP BY purchases.supplier_id, suppliers.name, suppliers.phone
             ORDER BY balance_due DESC`,
            params
        );
        const suppliers = result.rows.map((r) => ({
            ...r,
            balance_due: toMoney(r.balance_due),
            amount_paid: toMoney(r.amount_paid),
            total_amount: toMoney(r.total_amount),
        }));
        const total_outstanding = toMoney(suppliers.reduce((s, c) => s + c.balance_due, 0));
        return { suppliers, total_outstanding, count: suppliers.length };
    }

    const params = [tenantId];
    let where = `purchases.tenant_id = $1 AND ${balanceExpr} > 0.02`;
    let paramIndex = 2;
    if (!canViewAll) {
        where += ` AND purchases.receiver_id = $${paramIndex}`;
        params.push(user.id);
        paramIndex += 1;
    }
    if (supplierId) {
        where += ` AND purchases.supplier_id = $${paramIndex}`;
        params.push(supplierId);
        paramIndex += 1;
    }

    const result = await pool.query(
        `SELECT
            purchases.id,
            purchases.invoice_number,
            purchases.created_at,
            purchases.total_amount,
            purchases.discount_amount,
            purchases.amount_paid,
            ${balanceExpr} AS balance_due,
            purchases.payment_status,
            purchases.supplier_id,
            suppliers.name AS supplier,
            suppliers.phone AS supplier_phone
         FROM purchases
         LEFT JOIN suppliers ON suppliers.id = purchases.supplier_id
         WHERE ${where}
         ORDER BY purchases.created_at ASC`,
        params
    );

    const items = result.rows.map((r) => ({
        ...r,
        total_amount: toMoney(r.total_amount),
        discount_amount: toMoney(r.discount_amount),
        amount_paid: toMoney(r.amount_paid),
        balance_due: toMoney(r.balance_due),
    }));
    const total_outstanding = toMoney(items.reduce((s, r) => s + r.balance_due, 0));
    return { items, total_outstanding, count: items.length };
};

//to be reviewed
export const deletePurchaseService = async (id) => {
    const result = await pool.query(`
        UPDATE purchases SET is_active=$1, updated_at=$2  WHERE id=$3 RETURNING *`,
        [ false, new Date(), id]
    );

    return result.rows[0];
}

export const getAllPurchaseDetailsService = async (tenantId) => {
    const result = await pool.query("SELECT * FROM purchasedetails WHERE tenant_id = $1", [tenantId]);
    return result.rows;
}