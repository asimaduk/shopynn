import pool from "../config/db.js";
import { v4 as uuidv4 } from "uuid";

/** Shared starter list for web and mobile. Existing expense names are kept as extra categories. */
export const DEFAULT_EXPENSE_CATEGORIES = [
    ["General", 10],
    ["Transport", 20],
    ["Utilities", 30],
    ["Rent", 40],
    ["Salaries", 50],
    ["Supplies", 60],
    ["Maintenance", 70],
    ["Logistics", 80],
    ["Welfare", 90],
    ["Taxes & Levies", 100],
    ["Marketing", 110],
    ["Other", 120],
];

const fail = (status, message) => {
    const err = new Error(message);
    err.status = status;
    return err;
};

export const normalizeCategoryName = (raw) => {
    const name = String(raw || "").replace(/\s+/g, " ").trim();
    if (!name) throw fail(400, "Enter a category name.");
    if (name.length > 70) throw fail(400, "Category name must be 70 characters or less.");
    return name;
};

export const seedDefaultExpenseCategories = async (tenantId, db = pool) => {
    if (!tenantId) return;
    for (const [name, sortOrder] of DEFAULT_EXPENSE_CATEGORIES) {
        await db.query(
            `WITH incoming AS (
                 SELECT $1::varchar(40) AS id,
                        $2::varchar(40) AS tenant_id,
                        $3::varchar(70) AS name,
                        $4::integer AS sort_order
             )
             INSERT INTO expense_categories (id, tenant_id, name, is_active, sort_order)
             SELECT incoming.id, incoming.tenant_id, incoming.name, true, incoming.sort_order
             FROM incoming
             WHERE NOT EXISTS (
                 SELECT 1 FROM expense_categories ec
                 WHERE ec.tenant_id = incoming.tenant_id
                   AND lower(btrim(ec.name)) = lower(btrim(incoming.name))
             )`,
            [uuidv4(), tenantId, name, sortOrder]
        );
    }
};

const mapCategory = (row) => ({
    id: row.id,
    name: row.name,
    is_active: row.is_active !== false,
    sort_order: Number(row.sort_order) || 0,
    expense_count: Number(row.expense_count) || 0,
});

export const listExpenseCategoriesService = async (tenantId, { includeInactive = false } = {}) => {
    const count = await pool.query(
        `SELECT COUNT(*)::int AS n FROM expense_categories WHERE tenant_id = $1`,
        [tenantId]
    );
    if ((count.rows[0]?.n || 0) === 0) {
        await seedDefaultExpenseCategories(tenantId);
    }
    const result = await pool.query(
        `SELECT ec.id, ec.name, ec.is_active, ec.sort_order,
                (SELECT COUNT(*)::int FROM expenses e WHERE e.expense_category_id = ec.id) AS expense_count
         FROM expense_categories ec
         WHERE ec.tenant_id = $1
           AND ($2::boolean OR ec.is_active = true)
         ORDER BY ec.sort_order, lower(ec.name)`,
        [tenantId, includeInactive]
    );
    return result.rows.map(mapCategory);
};

export const createExpenseCategoryService = async ({ tenant_id, name }) => {
    const clean = normalizeCategoryName(name);
    const existing = await pool.query(
        `SELECT id, name, is_active FROM expense_categories
         WHERE tenant_id = $1 AND lower(btrim(name)) = lower($2)
         LIMIT 1`,
        [tenant_id, clean]
    );
    if (existing.rows[0]) {
        const row = existing.rows[0];
        if (row.is_active === false) {
            const revived = await pool.query(
                `UPDATE expense_categories
                 SET is_active = true, name = $1, updated_at = now()
                 WHERE id = $2
                 RETURNING id, name, is_active, sort_order`,
                [clean, row.id]
            );
            const count = await pool.query(
                `SELECT COUNT(*)::int AS n FROM expenses WHERE expense_category_id = $1`,
                [row.id]
            );
            return mapCategory({ ...revived.rows[0], expense_count: count.rows[0]?.n || 0 });
        }
        throw fail(409, "A category with that name already exists.");
    }
    const inserted = await pool.query(
        `INSERT INTO expense_categories (id, tenant_id, name, is_active, sort_order, created_at, updated_at)
         VALUES ($1, $2, $3, true, 200, now(), now())
         RETURNING id, name, is_active, sort_order`,
        [uuidv4(), tenant_id, clean]
    );
    return mapCategory({ ...inserted.rows[0], expense_count: 0 });
};

export const updateExpenseCategoryService = async ({ id, tenant_id, name, is_active }) => {
    const current = await pool.query(
        `SELECT id, name, is_active FROM expense_categories WHERE id = $1 AND tenant_id = $2`,
        [id, tenant_id]
    );
    if (!current.rows[0]) throw fail(404, "Category not found.");

    const nextName = name == null ? current.rows[0].name : normalizeCategoryName(name);
    const nextActive = is_active == null ? current.rows[0].is_active !== false : Boolean(is_active);

    if (nextName.toLowerCase() !== String(current.rows[0].name).toLowerCase()) {
        const clash = await pool.query(
            `SELECT id FROM expense_categories
             WHERE tenant_id = $1 AND lower(btrim(name)) = lower($2) AND id <> $3
             LIMIT 1`,
            [tenant_id, nextName, id]
        );
        if (clash.rows[0]) throw fail(409, "A category with that name already exists.");
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const updated = await client.query(
            `UPDATE expense_categories
             SET name = $1, is_active = $2, updated_at = now()
             WHERE id = $3 AND tenant_id = $4
             RETURNING id, name, is_active, sort_order`,
            [nextName, nextActive, id, tenant_id]
        );
        await client.query(
            `UPDATE expenses SET category = $1, updated_at = now() WHERE expense_category_id = $2`,
            [nextName, id]
        );
        const count = await client.query(
            `SELECT COUNT(*)::int AS n FROM expenses WHERE expense_category_id = $1`,
            [id]
        );
        await client.query("COMMIT");
        return mapCategory({ ...updated.rows[0], expense_count: count.rows[0]?.n || 0 });
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

export const deleteExpenseCategoryService = async ({ id, tenant_id }) => {
    const current = await pool.query(
        `SELECT id FROM expense_categories WHERE id = $1 AND tenant_id = $2`,
        [id, tenant_id]
    );
    if (!current.rows[0]) throw fail(404, "Category not found.");
    const count = await pool.query(
        `SELECT COUNT(*)::int AS n FROM expenses WHERE expense_category_id = $1`,
        [id]
    );
    if ((count.rows[0]?.n || 0) > 0) {
        throw fail(409, "This category has expenses. Hide it instead of deleting it.");
    }
    await pool.query(`DELETE FROM expense_categories WHERE id = $1 AND tenant_id = $2`, [id, tenant_id]);
    return { id };
};

/**
 * An expense must point at one of the shop's categories.
 * Create only accepts an active category. Update may keep a hidden one already on the expense.
 */
export const resolveExpenseCategory = async (tenantId, { expense_category_id, category, allowInactive = false }) => {
    const id = String(expense_category_id || "").trim();
    let row = null;
    if (id) {
        const found = await pool.query(
            `SELECT id, name, is_active FROM expense_categories WHERE id = $1 AND tenant_id = $2`,
            [id, tenantId]
        );
        row = found.rows[0] || null;
        if (!row) throw fail(400, "Choose a category from your list.");
    } else {
        const name = String(category || "").replace(/\s+/g, " ").trim();
        if (!name) throw fail(400, "Choose a category.");
        const found = await pool.query(
            `SELECT id, name, is_active FROM expense_categories
             WHERE tenant_id = $1 AND lower(btrim(name)) = lower($2)
             LIMIT 1`,
            [tenantId, name]
        );
        row = found.rows[0] || null;
        if (!row) throw fail(400, "Add this category before using it on an expense.");
    }
    if (row.is_active === false && !allowInactive) {
        throw fail(400, "That category is hidden. Choose another, or turn it back on.");
    }
    return row;
};
