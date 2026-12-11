import pool from "../config/db.js";

/** numeric(12,3) comes back as "5.000". Counts should be 5, and a real fraction stays 5.5. */
function qtyNumber(value) {
    if (value == null || value === "") return value;
    const n = Number(value);
    if (!Number.isFinite(n)) return value;
    return parseFloat(n.toFixed(3));
}

function withQty(rows, keys) {
    return rows.map((row) => {
        const next = { ...row };
        for (const key of keys) {
            if (Object.prototype.hasOwnProperty.call(next, key)) next[key] = qtyNumber(next[key]);
        }
        return next;
    });
}

/**
 * Full tenant backup payload (JSON file contents), accountant-pack style.
 */
export async function buildDataBackupService(tenantId) {
    const [productsRes, customersRes, suppliersRes, stockRes] = await Promise.all([
        pool.query(
            `SELECT p.id, p.name, p.sku, p.unit, p.unit_price, p.alt_price, p.actual_cost,
                    p.is_taxable, p.parent_product_id, p.variant_label, p.is_active, p.reorder_quantity,
                    COALESCE(SUM(inv.quantity_available), 0)::numeric AS inventory
             FROM products p
             LEFT JOIN inventories inv ON inv.product_id = p.id AND inv.tenant_id = p.tenant_id
             WHERE p.tenant_id = $1
             GROUP BY p.id
             ORDER BY p.name ASC`,
            [tenantId]
        ),
        pool.query(
            `SELECT id, name, email, phone, address, notes, is_active, loyalty_points, store_credit_balance, created_at
             FROM customers
             WHERE tenant_id = $1 AND COALESCE(deleted, false) = false
             ORDER BY name ASC`,
            [tenantId]
        ),
        pool.query(
            `SELECT id, name, manager, phone, address, notes, created_at
             FROM suppliers
             WHERE tenant_id = $1
             ORDER BY name ASC`,
            [tenantId]
        ),
        pool.query(
            `SELECT inv.id, inv.product_id, inv.warehouse_id, inv.quantity_available, inv.minimum_stock_level,
                    p.name AS product_name, p.sku, w.name AS warehouse_name
             FROM inventories inv
             JOIN products p ON p.id = inv.product_id AND p.tenant_id = inv.tenant_id
             LEFT JOIN warehouses w ON w.id = inv.warehouse_id
             WHERE inv.tenant_id = $1
             ORDER BY p.name ASC, w.name ASC`,
            [tenantId]
        ),
    ]);

    const stamp = new Date().toISOString().slice(0, 10);
    const manifest = {
        exported_at: new Date().toISOString(),
        tenant_id: tenantId,
        counts: {
            products: productsRes.rowCount,
            customers: customersRes.rowCount,
            suppliers: suppliersRes.rowCount,
            inventory_rows: stockRes.rowCount,
        },
    };

    const products = withQty(productsRes.rows, ["reorder_quantity", "inventory"]);
    const stock = withQty(stockRes.rows, ["quantity_available", "minimum_stock_level"]);

    return {
        manifest,
        files: [
            { filename: `products_${stamp}.json`, content: JSON.stringify(products, null, 2) },
            { filename: `customers_${stamp}.json`, content: JSON.stringify(customersRes.rows, null, 2) },
            { filename: `suppliers_${stamp}.json`, content: JSON.stringify(suppliersRes.rows, null, 2) },
            { filename: `stock_${stamp}.json`, content: JSON.stringify(stock, null, 2) },
            { filename: `manifest_${stamp}.json`, content: JSON.stringify(manifest, null, 2) },
        ],
    };
}