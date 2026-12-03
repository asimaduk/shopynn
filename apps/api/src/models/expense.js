import pool from "../config/db.js";
import { v4 as uuidv4 } from 'uuid';
import { resolveExpenseCategory } from "./expenseCategory.js";

const EXPENSE_CATEGORY_KEY_SQL = `COALESCE(NULLIF(TRIM(ec.name), ''), NULLIF(TRIM(expenses.category), ''), 'Uncategorized')`;

export const getAllExpensesService = async (user, requestQuery = {}) => {
    const conditions = ["expenses.tenant_id = $1"];
    const params = [user.tenant_id];
    let paramIndex = 2;

    if (requestQuery.startDate && requestQuery.endDate) {
        // Category drill-down uses the expense date (same basis as profit & loss).
        // The existing list and mobile filter stay on created_at.
        if (requestQuery.basis === "expense_date") {
            conditions.push(
                `COALESCE(expenses.expense_date, expenses.created_at)::date >= $${paramIndex}::date AND COALESCE(expenses.expense_date, expenses.created_at)::date < $${paramIndex + 1}::date`
            );
        } else {
            conditions.push(`expenses.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`);
        }
        params.push(requestQuery.startDate, requestQuery.endDate);
        paramIndex += 2;
    }

    const category = requestQuery.category && String(requestQuery.category).trim();
    if (category) {
        conditions.push(`LOWER(${EXPENSE_CATEGORY_KEY_SQL}) = LOWER($${paramIndex})`);
        params.push(category);
        paramIndex += 1;
    }

    const search = requestQuery.name ?? requestQuery.search ?? requestQuery.q;
    if (search && String(search).trim()) {
        const term = `%${String(search).trim()}%`;
        conditions.push(`(expenses.description ILIKE $${paramIndex} OR expenses.note ILIKE $${paramIndex} OR expenses.category ILIKE $${paramIndex})`);
        params.push(term);
    }

    const where = conditions.join(" AND ");
    // `expensed_by` is free text, but some seeds/clients stored a user UUID — resolve those to a name.
    const query = `
        SELECT 
            expenses.id,
            expenses.voucher,
            expenses.amount,
            expenses.description,
            expenses.note,
            expenses.expense_category_id,
            ${EXPENSE_CATEGORY_KEY_SQL} AS category,
            expenses.payment_method,
            COALESCE(
                NULLIF(
                    CASE
                        WHEN expenses.expensed_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                            THEN NULLIF(TRIM(CONCAT(COALESCE(eb.first_name, ''), ' ', COALESCE(eb.last_name, ''))), '')
                        ELSE NULLIF(TRIM(expenses.expensed_by), '')
                    END,
                    ''
                ),
                NULLIF(TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, ''))), '')
            ) AS expensed_by,
            expenses.expense_date,
            expenses.created_at,
            warehouses.name AS warehouse,
            u.first_name AS creator_first_name,
            u.last_name AS creator_last_name
        FROM expenses
        LEFT JOIN expense_categories ec ON ec.id = expenses.expense_category_id
        LEFT JOIN warehouses ON expenses.warehouse_id = warehouses.id
        LEFT JOIN users u ON expenses.creator_id = u.id
        LEFT JOIN users eb ON eb.id = expenses.expensed_by
        WHERE ${where}
        ORDER BY expenses.created_at DESC`;
    const result = await pool.query(query, params);
    return result.rows;
}

/**
 * Totals by category for a date range. endDate is exclusive, matching reports.
 * Without a range the summary covers all time up to and including today.
 */
export const getExpensesByCategoryService = async (user, requestQuery = {}) => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const startDate = requestQuery.startDate || requestQuery.from || "1970-01-01";
    const endDate = requestQuery.endDate || requestQuery.to || tomorrow;

    const result = await pool.query(
        `SELECT ${EXPENSE_CATEGORY_KEY_SQL} AS category,
                COUNT(*)::int AS count,
                COALESCE(SUM(expenses.amount), 0)::numeric AS total
         FROM expenses
         LEFT JOIN expense_categories ec ON ec.id = expenses.expense_category_id
         WHERE expenses.tenant_id = $1
           AND COALESCE(expenses.expense_date, expenses.created_at)::date >= $2::date
           AND COALESCE(expenses.expense_date, expenses.created_at)::date < $3::date
         GROUP BY 1`,
        [user.tenant_id, startDate, endDate]
    );

    const categories = result.rows
        .map((row) => ({
            category: String(row.category || "Uncategorized"),
            count: Number(row.count) || 0,
            total: Number(row.total) || 0,
        }))
        .filter((row) => row.count > 0)
        .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

    const total = categories.reduce((sum, row) => sum + row.total, 0);
    const count = categories.reduce((sum, row) => sum + row.count, 0);
    return { startDate, endDate, total, count, categories };
};

export const getExpenseByIdService = async (id) => {
    const result = await pool.query(
        `SELECT expenses.id, expenses.amount, expenses.description, expenses.note,
                expenses.expense_category_id,
                COALESCE(NULLIF(TRIM(ec.name), ''), NULLIF(TRIM(expenses.category), '')) AS category,
                expenses.payment_method, expenses.expensed_by, expenses.expense_date, expenses.created_at
         FROM expenses
         LEFT JOIN expense_categories ec ON ec.id = expenses.expense_category_id
         WHERE expenses.id = $1`,
        [id]
    );
    return result.rows[0];
}

export const createExpenseService = async (payload) => {
    const { amount, voucher, description, note, category, payment_method, expense_date, expensed_by, tenant_id, creator_id, warehouse_id } = payload;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        const err = new Error("Amount must be greater than zero.");
        err.status = 400;
        throw err;
    }
    const id = uuidv4();
    const now = new Date();

    let resolvedExpensedBy = typeof expensed_by === "string" ? expensed_by.trim() : "";
    const looksLikeUserId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        resolvedExpensedBy
    );
    if ((!resolvedExpensedBy || looksLikeUserId) && creator_id) {
        const creatorRes = await pool.query(
            `SELECT TRIM(CONCAT(COALESCE(first_name, ''), ' ', COALESCE(last_name, ''))) AS full_name
             FROM users WHERE id = $1 LIMIT 1`,
            [looksLikeUserId ? resolvedExpensedBy : creator_id]
        );
        const fullName = String(creatorRes.rows[0]?.full_name || "").trim();
        if (fullName) resolvedExpensedBy = fullName;
    }

    const linked = await resolveExpenseCategory(tenant_id, { expense_category_id: payload.expense_category_id, category });
    const result = await pool.query(`
        INSERT INTO expenses (id, amount, voucher, description, note, category, expense_category_id, payment_method, expense_date, expensed_by, tenant_id, creator_id, warehouse_id, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
        [id, numericAmount, voucher || null, description || null, note, linked.name, linked.id, payment_method || null, expense_date || now, resolvedExpensedBy || null, tenant_id, creator_id, warehouse_id || null, now]
    );

    return result.rows[0];
}

export const updateExpenseService = async (payload) => {
    const { id, note, tenant_id, expense_category_id, category } = payload;
    const wantsCategory = Boolean(String(expense_category_id || "").trim() || String(category || "").trim());
    const linked = wantsCategory
        ? await resolveExpenseCategory(tenant_id, { expense_category_id, category, allowInactive: true })
        : null;
    const result = linked
        ? await pool.query(
            `UPDATE expenses SET note=$1, category=$2, expense_category_id=$3, updated_at=$4 WHERE id=$5 RETURNING *`,
            [note, linked.name, linked.id, new Date(), id]
        )
        : await pool.query(
            `UPDATE expenses SET note=$1, updated_at=$2 WHERE id=$3 RETURNING *`,
            [note, new Date(), id]
        );

    return result.rows[0];
}

//to be reviewed
// export const deleteLocationService = async (id) => {
//     const result = await pool.query(`
//         UPDATE locations SET is_active=$1, updated_at=$2  WHERE id=$3 RETURNING *`,
//         [ false, new Date(), id]
//     );

//     return result.rows[0];
// }