import { v4 as uuidv4 } from "uuid";
import pool from "../config/db.js";

function money(n) {
    const x = Number(n);
    if (!Number.isFinite(x)) return 0;
    return Math.round(x * 100) / 100;
}

export async function getCurrentPosShiftService(tenantId, { warehouse_id, register_code } = {}) {
    const params = [tenantId];
    let where = `ps.tenant_id = $1 AND ps.status = 'open'`;
    if (warehouse_id) {
        params.push(warehouse_id);
        where += ` AND ps.warehouse_id = $${params.length}`;
    }
    if (register_code) {
        params.push(String(register_code).trim().toUpperCase() || "W");
        where += ` AND ps.register_code = $${params.length}`;
    }
    const { rows } = await pool.query(
        `SELECT ps.*, w.name AS warehouse_name,
                TRIM(CONCAT(COALESCE(ou.first_name, ''), ' ', COALESCE(ou.last_name, ''))) AS opened_by_name,
                TRIM(CONCAT(COALESCE(cu.first_name, ''), ' ', COALESCE(cu.last_name, ''))) AS closed_by_name
         FROM pos_shifts ps
         LEFT JOIN warehouses w ON w.id = ps.warehouse_id
         LEFT JOIN users ou ON ou.id = ps.opened_by
         LEFT JOIN users cu ON cu.id = ps.closed_by
         WHERE ${where}
         ORDER BY ps.opened_at DESC
         LIMIT 1`,
        params
    );
    return rows[0] || null;
}

export async function openPosShiftService(user, body = {}) {
    const tenantId = user.tenant_id;
    const warehouseId = body.warehouse_id || body.warehouseId;
    if (!warehouseId) {
        const err = new Error("warehouse_id is required to open a shift.");
        err.status = 400;
        throw err;
    }
    const registerCode = String(body.register_code || body.registerCode || "W")
        .trim()
        .toUpperCase()
        .slice(0, 16) || "W";
    const openingFloat = money(body.opening_float ?? body.openingFloat ?? 0);
    if (openingFloat < 0) {
        const err = new Error("Opening float must be zero or greater.");
        err.status = 400;
        throw err;
    }

    const existing = await getCurrentPosShiftService(tenantId, {
        warehouse_id: warehouseId,
        register_code: registerCode,
    });
    if (existing) {
        const err = new Error("A shift is already open for this store and register.");
        err.status = 409;
        err.code = "SHIFT_ALREADY_OPEN";
        err.shift = existing;
        throw err;
    }

    const id = uuidv4();
    const { rows } = await pool.query(
        `INSERT INTO pos_shifts (
            id, tenant_id, warehouse_id, register_code, opened_by, opening_float, status, notes
         ) VALUES ($1, $2, $3, $4, $5, $6, 'open', $7)
         RETURNING *`,
        [id, tenantId, warehouseId, registerCode, user.id || null, openingFloat, body.notes || null]
    );
    return rows[0];
}

async function buildZReport(client, shift) {
    const shiftId = shift.id;
    const tenantId = shift.tenant_id;
    const openedAt = shift.opened_at;
    const closedAt = shift.closed_at || new Date();

    const salesRes = await client.query(
        `SELECT
            COUNT(*)::int AS sale_count,
            COALESCE(SUM(s.total_amount), 0)::numeric AS sales_total,
            COALESCE(SUM(s.discount_amount), 0)::numeric AS discount_total
         FROM sales s
         WHERE s.tenant_id = $1
           AND (
             s.pos_shift_id = $2
             OR (
               s.pos_shift_id IS NULL
               AND s.warehouse_id = $3
               AND s.created_at >= $4
               AND s.created_at <= $5
             )
           )`,
        [tenantId, shiftId, shift.warehouse_id, openedAt, closedAt]
    );

    const paymentsRes = await client.query(
        `SELECT
            LOWER(COALESCE(sp.payment_method, 'other')) AS method,
            COALESCE(SUM(sp.amount), 0)::numeric AS total
         FROM sale_payments sp
         JOIN sales s ON s.id = sp.sale_id
         WHERE sp.tenant_id = $1
           AND (
             s.pos_shift_id = $2
             OR (
               s.pos_shift_id IS NULL
               AND s.warehouse_id = $3
               AND s.created_at >= $4
               AND s.created_at <= $5
             )
           )
         GROUP BY 1
         ORDER BY 1`,
        [tenantId, shiftId, shift.warehouse_id, openedAt, closedAt]
    );

    const cashSales = paymentsRes.rows
        .filter((r) => String(r.method) === "cash")
        .reduce((sum, r) => sum + money(r.total), 0);

    const cashOutRes = await client.query(
        `SELECT COALESCE(SUM(amount), 0)::numeric AS total
         FROM (
            SELECT e.amount
            FROM expenses e
            WHERE e.tenant_id = $1
              AND COALESCE(e.payment_method, 'cash') = 'cash'
              AND e.created_at >= $2 AND e.created_at <= $3
              AND ($4::varchar IS NULL OR e.warehouse_id IS NULL OR e.warehouse_id = $4)
            UNION ALL
            SELECT c.amount
            FROM cashbook_entries c
            WHERE c.tenant_id = $1
              AND c.direction = 'out'
              AND c.method = 'cash'
              AND c.created_at >= $2 AND c.created_at <= $3
              AND ($4::varchar IS NULL OR c.warehouse_id IS NULL OR c.warehouse_id = $4)
         ) x`,
        [tenantId, openedAt, closedAt, shift.warehouse_id]
    );

    const cashOut = money(cashOutRes.rows[0]?.total);
    const openingFloat = money(shift.opening_float);
    const expectedCash = money(openingFloat + cashSales - cashOut);
    const counted =
        shift.closing_counted_cash != null ? money(shift.closing_counted_cash) : null;
    const variance = counted != null ? money(counted - expectedCash) : null;

    return {
        shift,
        sale_count: salesRes.rows[0]?.sale_count || 0,
        sales_total: money(salesRes.rows[0]?.sales_total),
        discount_total: money(salesRes.rows[0]?.discount_total),
        payments_by_method: paymentsRes.rows.map((r) => ({
            method: r.method,
            total: money(r.total),
        })),
        cash_sales: cashSales,
        cash_out: cashOut,
        opening_float: openingFloat,
        expected_cash: expectedCash,
        counted_cash: counted,
        cash_variance: variance,
    };
}

export async function getPosShiftZReportService(tenantId, shiftId) {
    const { rows } = await pool.query(
        `SELECT ps.*, w.name AS warehouse_name,
                TRIM(CONCAT(COALESCE(ou.first_name, ''), ' ', COALESCE(ou.last_name, ''))) AS opened_by_name,
                TRIM(CONCAT(COALESCE(cu.first_name, ''), ' ', COALESCE(cu.last_name, ''))) AS closed_by_name
         FROM pos_shifts ps
         LEFT JOIN warehouses w ON w.id = ps.warehouse_id
         LEFT JOIN users ou ON ou.id = ps.opened_by
         LEFT JOIN users cu ON cu.id = ps.closed_by
         WHERE ps.id = $1 AND ps.tenant_id = $2
         LIMIT 1`,
        [shiftId, tenantId]
    );
    if (!rows[0]) {
        const err = new Error("Shift not found.");
        err.status = 404;
        throw err;
    }
    return buildZReport(pool, rows[0]);
}

export async function closePosShiftService(user, shiftId, body = {}) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const { rows } = await client.query(
            `SELECT * FROM pos_shifts WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
            [shiftId, user.tenant_id]
        );
        const shift = rows[0];
        if (!shift) {
            const err = new Error("Shift not found.");
            err.status = 404;
            throw err;
        }
        if (shift.status !== "open") {
            const err = new Error("Shift is already closed.");
            err.status = 409;
            err.code = "SHIFT_ALREADY_CLOSED";
            throw err;
        }

        const counted = money(body.closing_counted_cash ?? body.counted_cash ?? body.countedCash);
        if (!Number.isFinite(Number(body.closing_counted_cash ?? body.counted_cash ?? body.countedCash)) || counted < 0) {
            const err = new Error("closing_counted_cash is required and must be zero or greater.");
            err.status = 400;
            throw err;
        }

        const closedAt = new Date();
        const draft = { ...shift, closed_at: closedAt, closing_counted_cash: counted };
        const report = await buildZReport(client, draft);

        const { rows: updated } = await client.query(
            `UPDATE pos_shifts SET
                status = 'closed',
                closed_at = $3,
                closed_by = $4,
                closing_counted_cash = $5,
                expected_cash = $6,
                cash_variance = $7,
                notes = COALESCE($8, notes),
                updated_at = now()
             WHERE id = $1 AND tenant_id = $2
             RETURNING *`,
            [
                shiftId,
                user.tenant_id,
                closedAt,
                user.id || null,
                counted,
                report.expected_cash,
                report.cash_variance,
                body.notes ?? null,
            ]
        );

        await client.query("COMMIT");
        return {
            ...report,
            shift: updated[0],
            counted_cash: counted,
            cash_variance: report.cash_variance,
            expected_cash: report.expected_cash,
        };
    } catch (e) {
        try {
            await client.query("ROLLBACK");
        } catch {
            /* ignore */
        }
        throw e;
    } finally {
        client.release();
    }
}

export async function listPosShiftsService(tenantId, query = {}) {
    const params = [tenantId];
    let where = "ps.tenant_id = $1";
    if (query.warehouse_id) {
        params.push(query.warehouse_id);
        where += ` AND ps.warehouse_id = $${params.length}`;
    }
    if (query.status) {
        params.push(query.status);
        where += ` AND ps.status = $${params.length}`;
    }
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
    params.push(limit);
    const { rows } = await pool.query(
        `SELECT ps.*, w.name AS warehouse_name,
                TRIM(CONCAT(COALESCE(ou.first_name, ''), ' ', COALESCE(ou.last_name, ''))) AS opened_by_name,
                TRIM(CONCAT(COALESCE(cu.first_name, ''), ' ', COALESCE(cu.last_name, ''))) AS closed_by_name
         FROM pos_shifts ps
         LEFT JOIN warehouses w ON w.id = ps.warehouse_id
         LEFT JOIN users ou ON ou.id = ps.opened_by
         LEFT JOIN users cu ON cu.id = ps.closed_by
         WHERE ${where}
         ORDER BY ps.opened_at DESC
         LIMIT $${params.length}`,
        params
    );
    return rows;
}

/** Resolve open shift id for a sale (warehouse + optional register). */
export async function resolveOpenShiftIdForSale(client, tenantId, warehouseId, registerCode) {
    if (!tenantId || !warehouseId) return null;
    const code = String(registerCode || "W").trim().toUpperCase().slice(0, 16) || "W";
    const { rows } = await client.query(
        `SELECT id FROM pos_shifts
         WHERE tenant_id = $1 AND warehouse_id = $2 AND register_code = $3 AND status = 'open'
         ORDER BY opened_at DESC
         LIMIT 1`,
        [tenantId, warehouseId, code]
    );
    return rows[0]?.id || null;
}
