import pool from "../config/db.js";
import { createAdjustmentService } from "./adjustment.js";

const badRequest = (message) => {
    const err = new Error(message);
    err.status = 400;
    return err;
};

export const createStockCorrectionService = async ({
    tenant_id,
    creator_id,
    warehouse_id,
    product_id,
    counted_quantity,
    reason,
}) => {
    const counted = Number(counted_quantity);
    const note = String(reason || "").trim();
    if (!warehouse_id || !product_id) throw badRequest("Choose a store and a product.");
    if (!Number.isFinite(counted) || counted < 0) throw badRequest("Enter a counted quantity of zero or more.");
    if (note.length < 3) throw badRequest("Add a short reason for this correction.");

    const productRes = await pool.query(
        "SELECT id, name, unit_price FROM products WHERE id = $1 AND tenant_id = $2",
        [product_id, tenant_id]
    );
    if (!productRes.rowCount) {
        const err = new Error("Product not found.");
        err.status = 404;
        throw err;
    }

    const invRes = await pool.query(
        "SELECT quantity_available FROM inventories WHERE product_id = $1 AND warehouse_id = $2 AND tenant_id = $3",
        [product_id, warehouse_id, tenant_id]
    );
    const systemQuantity = invRes.rowCount ? Number(invRes.rows[0].quantity_available) || 0 : 0;
    const delta = counted - systemQuantity;
    if (Math.abs(delta) < 1e-9) throw badRequest("Counted quantity already matches system stock.");

    const adjustment = await createAdjustmentService({
        tenant_id,
        creator_id,
        warehouse_id,
        reference_number: null,
        notes: `Stock correction: ${note}`,
        products: [
            {
                id: product_id,
                quantity: Math.abs(delta),
                unit_price: Number(productRes.rows[0].unit_price) || 0,
                adjustment_type: delta > 0 ? "addition" : "subtraction",
                comment: note,
            },
        ],
    });

    return {
        adjustment_id: adjustment.id,
        product_id,
        product_name: productRes.rows[0].name,
        warehouse_id,
        system_quantity: systemQuantity,
        counted_quantity: counted,
        variance: delta,
    };
};
