import pool from "../config/db.js";
import { v4 as uuidv4 } from "uuid";
import { createPurchaseService } from "./purchase.js";

const PO_STATUSES = new Set(["draft", "ordered", "partial", "received", "cancelled"]);

function assertPoStatus(status) {
    const s = String(status || "draft").trim().toLowerCase();
    if (!PO_STATUSES.has(s)) {
        const err = new Error(`Invalid purchase order status: ${status}`);
        err.status = 400;
        throw err;
    }
    return s;
}

function todayYmd() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Expected arrival is optional, but a chosen date cannot be in the past. */
function assertExpectedDate(value) {
    if (value == null || value === "") return null;
    const raw = String(value).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        const err = new Error("Expected date must be YYYY-MM-DD.");
        err.status = 400;
        throw err;
    }
    if (raw < todayYmd()) {
        const err = new Error("Expected date cannot be before today.");
        err.status = 400;
        throw err;
    }
    return raw;
}

async function loadPoLines(client, purchaseOrderId, tenantId) {
    const { rows } = await client.query(
        `SELECT id, product_id, qty_ordered, qty_received, unit_cost
         FROM purchase_order_lines
         WHERE purchase_order_id = $1 AND tenant_id = $2
         ORDER BY created_at ASC`,
        [purchaseOrderId, tenantId]
    );
    return rows;
}

function derivePoStatusFromLines(lines) {
    if (!lines.length) return "draft";
    const allReceived = lines.every((l) => Number(l.qty_received) >= Number(l.qty_ordered));
    if (allReceived) return "received";
    const anyReceived = lines.some((l) => Number(l.qty_received) > 0);
    if (anyReceived) return "partial";
    return "ordered";
}

/** Each receipt is its own purchase, so a second receive on the same day needs its own invoice number. */
async function allocateReceiptInvoice(client, tenantId, poId, body) {
    const explicit = String(body.invoice_number || body.invoiceNumber || "").trim();
    if (explicit) return explicit.slice(0, 40);

    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const base = `PO-${String(poId).slice(0, 8)}-${stamp}`;
    const { rows } = await client.query(
        `SELECT invoice_number FROM purchases WHERE tenant_id = $1 AND invoice_number LIKE $2`,
        [tenantId, `${base}%`]
    );
    const taken = new Set(rows.map((row) => row.invoice_number));
    if (!taken.has(base)) return base;

    let n = 2;
    let candidate = `${base}-${n}`;
    while (taken.has(candidate)) {
        n += 1;
        candidate = `${base}-${n}`;
    }
    return candidate.slice(0, 40);
}

async function attachPoDetails(client, row) {
    if (!row) return null;
    const lines = await client.query(
        `SELECT pol.id, pol.product_id, pol.qty_ordered, pol.qty_received, pol.unit_cost,
                p.name AS product_name, p.sku
         FROM purchase_order_lines pol
         LEFT JOIN products p ON p.id = pol.product_id
         WHERE pol.purchase_order_id = $1 AND pol.tenant_id = $2
         ORDER BY pol.created_at ASC`,
        [row.id, row.tenant_id]
    );
    return { ...row, lines: lines.rows };
}

export const listPurchaseOrdersService = async (user, query = {}) => {
    const params = [user.tenant_id];
    let where = "po.tenant_id = $1";
    let idx = 2;
    const status = query.status || query.current_status;
    if (status) {
        where += ` AND po.status = $${idx}`;
        params.push(String(status).trim().toLowerCase());
        idx += 1;
    }
    if (query.supplier_id || query.supplierId) {
        where += ` AND po.supplier_id = $${idx}`;
        params.push(query.supplier_id || query.supplierId);
        idx += 1;
    }
    if (query.warehouse_id || query.warehouseId) {
        where += ` AND po.warehouse_id = $${idx}`;
        params.push(query.warehouse_id || query.warehouseId);
        idx += 1;
    }

    const { rows } = await pool.query(
        `SELECT po.id, po.supplier_id, po.warehouse_id, po.status, po.expected_date, po.notes,
                po.purchase_id, po.creator_id, po.created_at, po.updated_at,
                s.name AS supplier_name, w.name AS warehouse_name,
                (SELECT COUNT(*)::int FROM purchase_order_lines pol
                  WHERE pol.purchase_order_id = po.id AND pol.tenant_id = po.tenant_id) AS line_count
         FROM purchase_orders po
         LEFT JOIN suppliers s ON s.id = po.supplier_id
         LEFT JOIN warehouses w ON w.id = po.warehouse_id
         WHERE ${where}
         ORDER BY po.created_at DESC`,
        params
    );
    return rows;
};

const PO_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PO_CODE_RE = /^PO-([0-9a-f]{8})$/i;

/** Accepts a purchase order id or the PO-XXXXXXXX number shown in the URL. */
export const resolvePurchaseOrderId = async (tenantId, key) => {
    let raw = String(key || '').trim();
    try {
        raw = decodeURIComponent(raw);
    } catch {
        // keep the raw segment when it is not encoded
    }
    if (PO_UUID_RE.test(raw)) return raw;
    const match = raw.match(PO_CODE_RE);
    if (!match) return null;
    const { rows } = await pool.query(
        `SELECT id FROM purchase_orders WHERE tenant_id = $1 AND id::text ILIKE $2 LIMIT 2`,
        [tenantId, `${match[1].toLowerCase()}%`]
    );
    if (rows.length !== 1) return null;
    return rows[0].id;
};

export const getPurchaseOrderByIdService = async (tenantId, id) => {
    const { rows } = await pool.query(
        `SELECT po.id, po.tenant_id, po.supplier_id, po.warehouse_id, po.status, po.expected_date, po.notes,
                po.purchase_id, po.creator_id, po.created_at, po.updated_at,
                s.name AS supplier_name, w.name AS warehouse_name
         FROM purchase_orders po
         LEFT JOIN suppliers s ON s.id = po.supplier_id
         LEFT JOIN warehouses w ON w.id = po.warehouse_id
         WHERE po.id = $1 AND po.tenant_id = $2`,
        [id, tenantId]
    );
    if (!rows[0]) return null;
    return await attachPoDetails(pool, rows[0]);
};

export const createPurchaseOrderService = async (user, body = {}) => {
    const tenantId = user.tenant_id;
    const lines = Array.isArray(body.lines) ? body.lines : Array.isArray(body.products) ? body.products : [];
    if (!lines.length) {
        const err = new Error("At least one line is required.");
        err.status = 400;
        throw err;
    }
    const warehouseId = body.warehouse_id || body.warehouseId;
    if (!warehouseId) {
        const err = new Error("warehouse_id is required.");
        err.status = 400;
        throw err;
    }
    const status = assertPoStatus(body.status || "draft");
    if (status === "received" || status === "partial" || status === "cancelled") {
        const err = new Error("New purchase orders must be draft or ordered.");
        err.status = 400;
        throw err;
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const poId = uuidv4();
        await client.query(
            `INSERT INTO purchase_orders (
                id, tenant_id, supplier_id, warehouse_id, status, expected_date, notes, creator_id, created_at, updated_at
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now(), now())`,
            [
                poId,
                tenantId,
                body.supplier_id || body.supplierId || null,
                warehouseId,
                status,
                assertExpectedDate(body.expected_date || body.expectedDate || null),
                body.notes != null ? String(body.notes).slice(0, 500) : null,
                user.id || null,
            ]
        );

        for (const line of lines) {
            const productId = line.product_id || line.productId || line.id;
            const qty = Number(line.qty_ordered ?? line.quantity ?? line.qty);
            const unitCost = Number(line.unit_cost ?? line.unit_price ?? line.unitPrice ?? 0);
            if (!productId || !Number.isFinite(qty) || qty <= 0) {
                const err = new Error("Each line needs product_id and qty_ordered > 0.");
                err.status = 400;
                throw err;
            }
            const owned = await client.query(
                `SELECT id FROM products WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
                [productId, tenantId]
            );
            if (!owned.rowCount) {
                const err = new Error("Product not found for this shop.");
                err.status = 400;
                throw err;
            }
            await client.query(
                `INSERT INTO purchase_order_lines (
                    id, purchase_order_id, tenant_id, product_id, qty_ordered, qty_received, unit_cost, created_at
                 ) VALUES ($1, $2, $3, $4, $5, 0, $6, now())`,
                [uuidv4(), poId, tenantId, productId, qty, Math.max(0, unitCost)]
            );
        }

        await client.query("COMMIT");
        return getPurchaseOrderByIdService(tenantId, poId);
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

export const updatePurchaseOrderService = async (user, id, body = {}) => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const poRes = await client.query(
            `SELECT * FROM purchase_orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
            [id, user.tenant_id]
        );
        const po = poRes.rows[0];
        if (!po) {
            const err = new Error("Purchase order not found.");
            err.status = 404;
            throw err;
        }
        if (po.status === "cancelled" || po.status === "received") {
            const err = new Error("This purchase order cannot be edited.");
            err.status = 400;
            throw err;
        }
        const lines = await loadPoLines(client, id, user.tenant_id);
        if (lines.some((l) => Number(l.qty_received) > 0)) {
            const err = new Error("Cannot edit a purchase order after stock has been received.");
            err.status = 400;
            throw err;
        }

        const nextStatus = body.status != null ? assertPoStatus(body.status) : po.status;
        if (nextStatus === "cancelled" || nextStatus === "received" || nextStatus === "partial") {
            const err = new Error("Use cancel or receive actions for this status change.");
            err.status = 400;
            throw err;
        }

        await client.query(
            `UPDATE purchase_orders SET
                supplier_id = COALESCE($1, supplier_id),
                warehouse_id = COALESCE($2, warehouse_id),
                status = $3,
                expected_date = COALESCE($4, expected_date),
                notes = COALESCE($5, notes),
                updated_at = now()
             WHERE id = $6 AND tenant_id = $7`,
            [
                body.supplier_id ?? body.supplierId ?? null,
                body.warehouse_id ?? body.warehouseId ?? null,
                nextStatus,
                assertExpectedDate(body.expected_date ?? body.expectedDate ?? null),
                body.notes != null ? String(body.notes).slice(0, 500) : null,
                id,
                user.tenant_id,
            ]
        );

        const newLines = Array.isArray(body.lines) ? body.lines : null;
        if (newLines) {
            if (!newLines.length) {
                const err = new Error("At least one line is required.");
                err.status = 400;
                throw err;
            }
            await client.query(
                `DELETE FROM purchase_order_lines WHERE purchase_order_id = $1 AND tenant_id = $2`,
                [id, user.tenant_id]
            );
            for (const line of newLines) {
                const productId = line.product_id || line.productId;
                const qty = Number(line.qty_ordered ?? line.quantity);
                const unitCost = Number(line.unit_cost ?? line.unit_price ?? 0);
                if (!productId || !Number.isFinite(qty) || qty <= 0) {
                    const err = new Error("Each line needs product_id and qty_ordered > 0.");
                    err.status = 400;
                    throw err;
                }
                await client.query(
                    `INSERT INTO purchase_order_lines (
                        id, purchase_order_id, tenant_id, product_id, qty_ordered, qty_received, unit_cost, created_at
                     ) VALUES ($1, $2, $3, $4, $5, 0, $6, now())`,
                    [uuidv4(), id, user.tenant_id, productId, qty, Math.max(0, unitCost)]
                );
            }
        }

        await client.query("COMMIT");
        return getPurchaseOrderByIdService(user.tenant_id, id);
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

export const cancelPurchaseOrderService = async (user, id) => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const poRes = await client.query(
            `SELECT id, status FROM purchase_orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
            [id, user.tenant_id]
        );
        if (!poRes.rowCount) {
            const err = new Error("Purchase order not found.");
            err.status = 404;
            throw err;
        }
        const po = poRes.rows[0];
        if (po.status === "cancelled") {
            await client.query("COMMIT");
            return getPurchaseOrderByIdService(user.tenant_id, id);
        }
        const lines = await loadPoLines(client, id, user.tenant_id);
        if (lines.some((l) => Number(l.qty_received) > 0)) {
            const err = new Error("Cannot cancel a purchase order that has receipts.");
            err.status = 400;
            throw err;
        }
        await client.query(
            `UPDATE purchase_orders SET status = 'cancelled', updated_at = now() WHERE id = $1 AND tenant_id = $2`,
            [id, user.tenant_id]
        );
        await client.query("COMMIT");
        return getPurchaseOrderByIdService(user.tenant_id, id);
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

export const receivePurchaseOrderService = async (user, id, body = {}) => {
    const receiveLines = Array.isArray(body.lines) ? body.lines : [];
    if (!receiveLines.length) {
        const err = new Error("lines is required with quantities to receive.");
        err.status = 400;
        throw err;
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const poRes = await client.query(
            `SELECT * FROM purchase_orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
            [id, user.tenant_id]
        );
        const po = poRes.rows[0];
        if (!po) {
            const err = new Error("Purchase order not found.");
            err.status = 404;
            throw err;
        }
        if (po.status === "cancelled") {
            const err = new Error("Cancelled purchase orders cannot be received.");
            err.status = 400;
            throw err;
        }
        if (!po.warehouse_id) {
            const err = new Error("Purchase order has no warehouse.");
            err.status = 400;
            throw err;
        }

        const existingLines = await loadPoLines(client, id, user.tenant_id);
        const lineById = new Map(existingLines.map((l) => [l.id, l]));
        const lineByProduct = new Map(existingLines.map((l) => [l.product_id, l]));

        const productsForPurchase = [];
        for (const item of receiveLines) {
            const lineId = item.line_id || item.id;
            const productId = item.product_id || item.productId;
            const line =
                (lineId && lineById.get(lineId)) ||
                (productId && lineByProduct.get(productId)) ||
                null;
            if (!line) {
                const err = new Error("Receive line does not match this purchase order.");
                err.status = 400;
                throw err;
            }
            const qty = Number(item.qty ?? item.quantity);
            if (!Number.isFinite(qty) || qty <= 0) {
                const err = new Error("Receive quantity must be greater than zero.");
                err.status = 400;
                throw err;
            }
            const remaining = Number(line.qty_ordered) - Number(line.qty_received);
            if (qty - remaining > 1e-6) {
                const err = new Error(
                    `Cannot receive ${qty} for product ${line.product_id}; only ${remaining} remaining on this PO line.`
                );
                err.status = 400;
                throw err;
            }
            const nextReceived = Number(line.qty_received) + qty;
            await client.query(
                `UPDATE purchase_order_lines SET qty_received = $1 WHERE id = $2 AND tenant_id = $3`,
                [nextReceived, line.id, user.tenant_id]
            );
            line.qty_received = nextReceived;
            let unitPrice = Number(line.unit_cost);
            if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
                const costRes = await client.query(
                    `SELECT actual_cost FROM products WHERE id = $1 AND tenant_id = $2`,
                    [line.product_id, user.tenant_id]
                );
                unitPrice = Number(costRes.rows[0]?.actual_cost) || 0;
            }
            if (unitPrice <= 0) {
                const err = new Error(
                    "Each received line needs a unit cost greater than zero (set on the PO line or product cost)."
                );
                err.status = 400;
                throw err;
            }
            productsForPurchase.push({
                id: line.product_id,
                quantity: qty,
                unit_price: unitPrice,
            });
        }

        const updatedLines = await loadPoLines(client, id, user.tenant_id);
        const status = derivePoStatusFromLines(updatedLines);
        await client.query(
            `UPDATE purchase_orders SET status = $1, updated_at = now() WHERE id = $2 AND tenant_id = $3`,
            [status, id, user.tenant_id]
        );

        const invoiceNumber = await allocateReceiptInvoice(client, user.tenant_id, id, body);

        const purchaseResult = await createPurchaseService(
            {
                tenant_id: user.tenant_id,
                warehouse_id: po.warehouse_id,
                supplier_id: po.supplier_id,
                products: productsForPurchase,
                invoice_number: invoiceNumber,
                current_status: 1,
                notes: body.notes || `Received against PO ${id}`,
                creator_id: user.id,
                discount_amount: 0,
                payment_status: body.payment_status,
                payment_type: body.payment_type,
                amount_paid: body.amount_paid,
                payment_reference: body.payment_reference,
                payment_number: body.payment_number,
                payment_date: body.payment_date,
                due_date: body.due_date,
            },
            client
        );
        const purchaseId = purchaseResult?.id || null;

        if (purchaseId) {
            await client.query(
                `UPDATE purchase_orders SET purchase_id = $1, updated_at = now() WHERE id = $2 AND tenant_id = $3`,
                [purchaseId, id, user.tenant_id]
            );
        }

        await client.query("COMMIT");
        const saved = await getPurchaseOrderByIdService(user.tenant_id, id);
        return { purchase_order: saved, purchase_id: purchaseId };
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505") {
            const err = new Error(
                "A receipt with this invoice number already exists. Submit the receive again."
            );
            err.status = 400;
            throw err;
        }
        throw error;
    } finally {
        client.release();
    }
};