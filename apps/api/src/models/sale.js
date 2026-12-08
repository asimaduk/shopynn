import pool from "../config/db.js";
import { v4 as uuidv4 } from 'uuid';
import { sendEmailService } from "./mail.js";
import { escapeHtml } from "../util/escapeHtml.js";
import { button, detailsTable, greeting, notice, paragraph, renderEmail, signInUrl, signoff } from "../services/emailLayout.js";
import { getUserPermissionsService, getUsersWithPermissionCodesForTenant } from "./userRole.js";
import {
    getBulkDiscountFromSettings,
    resolveSaleUnitPrice,
    lineDiscountAmount,
    pricesMatch,
    priceMismatchError,
} from "../utils/bulkDiscount.js";
import { linkPosPaymentToSaleService } from "./payment.js";
import {
    toMoney,
    resolveSaleCreditAmounts,
    normalizeSalePaymentMethod,
    paymentTypeFromMethod,
    salePaymentStatusFromAmounts,
} from "./saleCredit.js";
import { applyStoreCreditEntry, getCustomerStoreCredit } from "./storeCredit.js";
import { resolveOpenShiftIdForSale } from "./posShift.js";
import { loadTenantTaxSettingsForSale } from "./tenantTax.js";
import { computeSaleTax } from "../utils/computeSaleTax.js";

/**
 * POS sales.customer_id FK → customers.id.
 * App-signup shoppers are listed with customer_profiles.id; map to (or create) a POS customers row
 * linked via customers.customer_profile_id.
 */
/**
 * Invoice numbers are unique per tenant, but devices number invoices locally (INV-M-1001…),
 * so reinstalls / other devices collide. Keep the requested number when free, else take the
 * next free number in the same series (INV-M-1001 → INV-M-1002 …).
 */
/** Highest N among this tenant's invoice numbers shaped `${prefix}N` (0 when none). */
async function maxInvoiceSeqForPrefix(db, tenantId, prefix) {
    const { rows } = await db.query(
        `SELECT invoice_number FROM sales
         WHERE tenant_id = $1 AND invoice_number LIKE $2 ESCAPE '\\'`,
        [tenantId, `${prefix.replace(/[\\%_]/g, "\\$&")}%`]
    );
    let max = 0;
    for (const r of rows) {
        const m = String(r.invoice_number).slice(prefix.length).match(/^(\d+)$/);
        if (m) max = Math.max(max, Number(m[1]));
    }
    return max;
}

/** Next free sequence number for a device invoice series such as "INV-M-". */
export const getNextInvoiceSeqService = async (tenantId, prefix) => {
    return (await maxInvoiceSeqForPrefix(pool, tenantId, prefix)) + 1;
};

export async function resolveUniqueInvoiceNumber(client, tenantId, invoiceNumber) {
    const base = String(invoiceNumber ?? "").trim();
    if (!base) return invoiceNumber ?? null;
    const taken = async (candidate) =>
        (await client.query(
            `SELECT 1 FROM sales WHERE tenant_id = $1 AND invoice_number = $2 LIMIT 1`,
            [tenantId, candidate]
        )).rowCount > 0;
    if (!(await taken(base))) return base;
    const series = base.match(/^(.*?)(\d+)$/);
    if (series) {
        const [, prefix, digits] = series;
        const max = Math.max(Number(digits), await maxInvoiceSeqForPrefix(client, tenantId, prefix));
        const candidate = `${prefix}${max + 1}`.slice(0, 40);
        if (!(await taken(candidate))) return candidate;
    }
    for (let n = 2; n <= 50; n += 1) {
        const candidate = `${base}-${n}`.slice(0, 40);
        if (!(await taken(candidate))) return candidate;
    }
    return `${base.slice(0, 30)}-${Date.now().toString(36)}`.slice(0, 40);
}

export async function resolvePosCustomerIdForSale(client, tenantId, customerId) {
    if (customerId == null || String(customerId).trim() === "") return null;
    const id = String(customerId).trim();

    const pos = await client.query(
        `SELECT id FROM customers
         WHERE id = $1 AND tenant_id = $2 AND COALESCE(deleted, false) = false
         LIMIT 1`,
        [id, tenantId]
    );
    if (pos.rowCount) return pos.rows[0].id;

    const byProfile = await client.query(
        `SELECT id FROM customers
         WHERE customer_profile_id = $1
           AND tenant_id = $2
           AND COALESCE(deleted, false) = false
         LIMIT 1`,
        [id, tenantId]
    );
    if (byProfile.rowCount) return byProfile.rows[0].id;

    const profile = await client.query(
        `SELECT cp.id,
                u.first_name,
                u.last_name,
                u.email,
                u.phone
         FROM customer_profiles cp
         INNER JOIN users u ON u.id = cp.user_id
         WHERE cp.id = $1
           AND cp.tenant_id = $2
           AND cp.profile_type = 'customer'
         LIMIT 1`,
        [id, tenantId]
    );
    if (!profile.rowCount) {
        const err = new Error("Selected customer was not found for this shop.");
        err.status = 400;
        err.code = "CUSTOMER_NOT_FOUND";
        throw err;
    }

    const row = profile.rows[0];
    const name =
        [row.first_name, row.last_name].filter(Boolean).join(" ").trim() ||
        row.email ||
        row.phone ||
        "Customer";
    const phone = row.phone ? String(row.phone).trim() : null;
    const emailRaw = row.email ? String(row.email).trim().toLowerCase() : null;
    const email =
        emailRaw && !emailRaw.endsWith("@otp.shopynn.local") ? emailRaw : null;

    const attachProfile = async (customerRowId) => {
        const linked = await client.query(
            `SELECT id FROM customers
             WHERE customer_profile_id = $1
               AND tenant_id = $2
               AND COALESCE(deleted, false) = false
             LIMIT 1`,
            [row.id, tenantId]
        );
        if (linked.rowCount) return linked.rows[0].id;

        await client.query(
            `UPDATE customers
             SET customer_profile_id = $1,
                 updated_at = now()
             WHERE id = $2
               AND tenant_id = $3
               AND customer_profile_id IS NULL`,
            [row.id, customerRowId, tenantId]
        );
        return customerRowId;
    };

    if (phone) {
        const byPhone = await client.query(
            `SELECT id FROM customers
             WHERE tenant_id = $1
               AND phone = $2
               AND COALESCE(deleted, false) = false
             ORDER BY CASE WHEN customer_profile_id = $3 THEN 0 ELSE 1 END, updated_at DESC NULLS LAST
             LIMIT 1`,
            [tenantId, phone, row.id]
        );
        if (byPhone.rowCount) return attachProfile(byPhone.rows[0].id);
    }
    if (email) {
        const byEmail = await client.query(
            `SELECT id FROM customers
             WHERE tenant_id = $1
               AND lower(email) = $2
               AND COALESCE(deleted, false) = false
             ORDER BY CASE WHEN customer_profile_id = $3 THEN 0 ELSE 1 END, updated_at DESC NULLS LAST
             LIMIT 1`,
            [tenantId, email, row.id]
        );
        if (byEmail.rowCount) return attachProfile(byEmail.rows[0].id);
    }

    const newId = uuidv4();
    await client.query(
        `INSERT INTO customers (
            id, name, email, phone, tenant_id, is_active, created_at, updated_at,
            customer_profile_id, notes
         ) VALUES ($1, $2, $3, $4, $5, true, now(), now(), $6, $7)`,
        [
            newId,
            name.slice(0, 100),
            email,
            phone,
            tenantId,
            row.id,
            `Linked from app signup profile ${row.id}`,
        ]
    );
    return newId;
}

const canViewAllSalesForUser = async (user) => {
    if (user.user_type === 1) return true;
    const permissionCodes = Array.isArray(user.permissions)
        ? user.permissions
        : await getUserPermissionsService(user.id, user.tenant_id).catch(() => []);
    return permissionCodes.includes("sales.view_all");
};



export const getAllSalesService = async (user, requestQuery = {}) => {
    const conditions = ["sales.tenant_id = $1"];
    const params = [user.tenant_id];
    let paramIndex = 2;

    let canViewAll = false;
    
    const permissionCodes = Array.isArray(user.permissions)
        ? user.permissions
        : await getUserPermissionsService(user.id, user.tenant_id).catch(() => []);

    const hasViewAllPermission = permissionCodes.includes("sales.view_all");

    canViewAll = hasViewAllPermission
        ? true
        : false;

    if (!canViewAll) {
        conditions.push(`sales.creator_id = $${paramIndex}`);
        params.push(user.id);
        paramIndex++;
    } else if (requestQuery.soldBy) {
        // Only allow filtering by another attendant when viewing all.
        conditions.push(`sales.creator_id = $${paramIndex}`);
        params.push(requestQuery.soldBy);
        paramIndex++;
    }

    if (requestQuery.startDate && requestQuery.endDate) {
        conditions.push(`sales.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`);
        params.push(requestQuery.startDate, requestQuery.endDate);
        paramIndex += 2;
    }

    const paymentStatus = requestQuery?.payment_status ?? requestQuery?.paymentStatus;
    if (paymentStatus !== undefined && paymentStatus !== null && paymentStatus !== "") {
        const ps = parseInt(paymentStatus, 10);
        if (!Number.isNaN(ps)) {
            conditions.push(`sales.payment_status = $${paramIndex}`);
            params.push(ps);
            paramIndex++;
        }
    }

    const where = conditions.join(" AND ");
    const selectSql = `
        SELECT
            sales.id,
            sales.number_of_items,
            sales.total_amount,
            sales.discount_amount,
            sales.invoice_number,
            sales.current_status,
            sales.notes,
            sales.sale_date,
            sales.created_at,
            sales.payment_status,
            sales.amount_paid,
            sales.balance_due,
            ${SALE_RETURNED_AMOUNT_BY_SALES_SQL}::float AS returned_amount,
            sales.customer_id,
            customers.name AS customer,
            customers.email AS customer_email,
            users.first_name AS attendant_first_name,
            users.last_name AS attendant_last_name
        FROM sales
        LEFT JOIN customers ON sales.customer_id = customers.id
        LEFT JOIN users ON sales.creator_id = users.id
        WHERE ${where}
        ORDER BY sales.created_at DESC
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
        `SELECT COUNT(*)::int AS total FROM sales WHERE ${where}`,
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
 * Sales list for a given date (single day).
 * Query: date=YYYY-MM-DD (required)
 * Respects tenant_id and user_type (non-admin sees only own sales).
 */
export const getSalesByDateService = async (user, requestQuery = {}) => {
    const date = requestQuery.date || requestQuery.day;
    if (!date) {
        throw new Error("date is required (YYYY-MM-DD).");
    }

    const conditions = ["sales.tenant_id = $1", "sales.created_at::date = $2::date"];
    const params = [user.tenant_id, date];
    let paramIndex = 3;

    const canViewAll = await canViewAllSalesForUser(user);
    if (!canViewAll) {
        conditions.push(`sales.creator_id = $${paramIndex}`);
        params.push(user.id);
        paramIndex++;
    }

    if (requestQuery.soldBy && canViewAll) {
        conditions.push(`sales.creator_id = $${paramIndex}`);
        params.push(requestQuery.soldBy);
        paramIndex++;
    }

    const paymentStatus = requestQuery?.payment_status ?? requestQuery?.paymentStatus;
    if (paymentStatus !== undefined && paymentStatus !== null && paymentStatus !== "") {
        const ps = parseInt(paymentStatus, 10);
        if (!Number.isNaN(ps)) {
            conditions.push(`sales.payment_status = $${paramIndex}`);
            params.push(ps);
            paramIndex++;
        }
    }

    const where = conditions.join(" AND ");
    const query = `
        SELECT
            sales.id,
            sales.number_of_items,
            sales.total_amount,
            sales.discount_amount,
            sales.invoice_number,
            sales.current_status,
            sales.notes,
            sales.sale_date,
            sales.created_at,
            sales.payment_status,
            sales.amount_paid,
            sales.balance_due,
            ${SALE_RETURNED_AMOUNT_BY_SALES_SQL}::float AS returned_amount,
            sales.customer_id,
            customers.name AS customer,
            customers.email AS customer_email,
            users.first_name AS attendant_first_name,
            users.last_name AS attendant_last_name
        FROM sales
        LEFT JOIN customers ON sales.customer_id = customers.id
        LEFT JOIN users ON sales.creator_id = users.id
        WHERE ${where}
        ORDER BY sales.created_at DESC
    `;
    const result = await pool.query(query, params);
    return result.rows;
};

/**
 * Report date range. endDate is exclusive (clients send the day after the range);
 * without a range the report covers all time up to and including today.
 */
function resolveReportRange(requestQuery = {}) {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return {
        startDate: requestQuery.startDate || requestQuery.from || "1970-01-01",
        endDate: requestQuery.endDate || requestQuery.to || tomorrow,
    };
}

/** Goods value of completed returns against sale `s` (subtract from s.total_amount for net sales). */
const SALE_RETURNED_AMOUNT_SQL = `COALESCE((
    SELECT SUM(r.total_amount) FROM returns r
    WHERE r.sale_id = s.id AND r.tenant_id = s.tenant_id AND r.status = 'completed'
), 0)`;

/** Same as SALE_RETURNED_AMOUNT_SQL for queries that use the bare `sales` table name. */
const SALE_RETURNED_AMOUNT_BY_SALES_SQL = SALE_RETURNED_AMOUNT_SQL.replace(/\bs\./g, "sales.");

/** Units of sale line `sd` given back on completed returns. */
const LINE_RETURNED_QTY_SQL = `COALESCE((
    SELECT SUM(rd.quantity) FROM return_details rd
    JOIN returns r ON r.id = rd.return_id
    WHERE rd.sale_detail_id = sd.id AND r.tenant_id = sd.tenant_id AND r.status = 'completed'
), 0)`;

/**
 * Top selling products (units sold + revenue per product), net of returns.
 * Respects tenant_id and user_type (non-admin sees only own sales).
 * Optional query: startDate, endDate, sort_by=revenue|units, limit.
 */
export const getTopSellingProductsService = async (user, requestQuery = {}) => {
    const { tenant_id, id: userId } = user;
    const conditions = ["sd.tenant_id = $1"];
    const params = [tenant_id];
    let paramIndex = 2;

    const canViewAll = await canViewAllSalesForUser(user);
    if (!canViewAll) {
        conditions.push(`s.creator_id = $${paramIndex}`);
        params.push(userId);
        paramIndex++;
    }

    if (requestQuery.startDate && requestQuery.endDate) {
        conditions.push(`s.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`);
        params.push(requestQuery.startDate, requestQuery.endDate);
        paramIndex += 2;
    }

    const limitRaw = parseInt(requestQuery.limit ?? "5", 10);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 20) : 5;
    params.push(limit);

    const sortKey = String(requestQuery.sort_by || requestQuery.sortBy || "revenue")
        .trim()
        .toLowerCase();
    const orderBy =
        sortKey === "units" || sortKey === "quantity" || sortKey === "qty"
            ? "units_sold DESC NULLS LAST, total_revenue DESC NULLS LAST"
            : "total_revenue DESC NULLS LAST, units_sold DESC NULLS LAST";

    const where = conditions.join(" AND ");
    const query = `
        SELECT
            p.id AS product_id,
            p.name AS product_name,
            p.sku,
            COALESCE(SUM(GREATEST(sd.quantity - ${LINE_RETURNED_QTY_SQL}, 0)), 0)::int AS units_sold,
            COALESCE(SUM(GREATEST(sd.quantity - ${LINE_RETURNED_QTY_SQL}, 0) * sd.unit_price), 0)::numeric AS total_revenue
        FROM saledetails sd
        JOIN sales s ON sd.sale_id = s.id AND s.tenant_id = sd.tenant_id
        LEFT JOIN products p ON sd.product_id = p.id
        WHERE ${where}
        GROUP BY p.id, p.name, p.sku
        HAVING COALESCE(SUM(GREATEST(sd.quantity - ${LINE_RETURNED_QTY_SQL}, 0)), 0) > 0
        ORDER BY ${orderBy}
        LIMIT $${paramIndex}
    `;
    const result = await pool.query(query, params);
    return (result.rows || []).map((row) => ({
        product_id: row.product_id,
        product_name: row.product_name,
        sku: row.sku,
        units_sold: Number(row.units_sold || 0),
        total_revenue: Number(row.total_revenue || 0),
    }));
};

/**
 * Payment-method split for a date range (Cash / Mobile Money / Card / Other).
 * `payment_type`: 1 = cash, 2 = momo (web). Mobile often only records method in notes.
 */
export const getSalesPaymentMethodBreakdownService = async (user, requestQuery = {}) => {
    const { tenant_id, id: userId } = user;
    const conditions = ["s.tenant_id = $1"];
    const params = [tenant_id];
    let paramIndex = 2;

    const canViewAll = await canViewAllSalesForUser(user);
    if (!canViewAll) {
        conditions.push(`s.creator_id = $${paramIndex}`);
        params.push(userId);
        paramIndex++;
    }

    if (requestQuery.startDate && requestQuery.endDate) {
        conditions.push(`s.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`);
        params.push(requestQuery.startDate, requestQuery.endDate);
        paramIndex += 2;
    }

    const where = conditions.join(" AND ");
    const query = `
        SELECT
            CASE
                WHEN s.payment_type = 2 THEN 'Mobile Money'
                WHEN s.payment_type = 3 THEN 'Card'
                WHEN s.payment_type = 1 THEN 'Cash'
                WHEN lower(coalesce(s.notes, '')) LIKE '%paid with momo%'
                  OR lower(coalesce(s.notes, '')) LIKE '%mobile money%' THEN 'Mobile Money'
                WHEN lower(coalesce(s.notes, '')) LIKE '%paid with card%'
                  OR lower(coalesce(s.notes, '')) LIKE '% card%' THEN 'Card'
                WHEN lower(coalesce(s.notes, '')) LIKE '%paid with cash%' THEN 'Cash'
                ELSE 'Unspecified'
            END AS method,
            COUNT(s.id)::int AS transaction_count,
            COALESCE(SUM(s.total_amount), 0)::numeric AS total_amount
        FROM sales s
        WHERE ${where}
        GROUP BY 1
        ORDER BY total_amount DESC, method ASC
    `;
    const result = await pool.query(query, params);
    return (result.rows || []).map((row) => ({
        method: row.method,
        transactionCount: Number(row.transaction_count || 0),
        totalAmount: Number(row.total_amount || 0),
    }));
};

/**
 * Sales summary for a tenant (respects user_type like dashboard).
 * Returns:
 *  - overall: { totalSales, transactionCount, averagePerSale }
 *  - thisWeek, lastWeek, thisMonth: same shape
 *  - range (if startDate & endDate provided): same shape
 */
export const getSalesSummaryService = async (user, requestQuery = {}) => {
    // console.log('getSalesSummaryService requestQuery',requestQuery);
    const { tenant_id, id: userId } = user;
    const hasCustomRange = requestQuery.startDate && requestQuery.endDate;

    const baseWhere = ["s.tenant_id = $1"];
    const params = [tenant_id];
    let paramIndex = 2;

    const canViewAll = await canViewAllSalesForUser(user);
    if (!canViewAll) {
        baseWhere.push(`s.creator_id = $${paramIndex}`);
        params.push(userId);
        paramIndex++;
    }

    const whereOverall = baseWhere.join(" AND ");

    const summaryFragment = `
        COUNT(*)::int AS transaction_count,
        COALESCE(SUM(s.total_amount - ${SALE_RETURNED_AMOUNT_SQL}), 0)::numeric AS total_sales,
        COALESCE(SUM(COALESCE(s.amount_paid, 0)), 0)::numeric AS collected_sales,
        CASE WHEN COUNT(*) > 0 THEN COALESCE(SUM(s.total_amount - ${SALE_RETURNED_AMOUNT_SQL}), 0) / COUNT(*) ELSE 0 END::numeric AS average_per_sale
    `;

    // Overall (optionally filtered by custom date range)
    const overallConditions = [...baseWhere];
    const overallParams = [...params];
    let overallWhere = whereOverall;
    if (hasCustomRange) {
        overallConditions.push(`s.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`);
        overallParams.push(requestQuery.startDate, requestQuery.endDate);
        overallWhere = overallConditions.join(" AND ");
    }
    const overallQuery = `
        SELECT ${summaryFragment}
        FROM sales s
        WHERE ${overallWhere}
    `;
    const overallResult = await pool.query(overallQuery, overallParams);
    const overall = overallResult.rows[0] || { transaction_count: 0, total_sales: 0, average_per_sale: 0 };

    // Helper to query a time window (ignores custom range)
    const windowSummary = async (fromExpr, toExpr) => {
        const windowWhereParts = [...baseWhere];
        const windowParams = [...params];
        let idx = paramIndex;
        if (fromExpr) {
            windowWhereParts.push(`s.created_at >= ${fromExpr}`);
        }
        if (toExpr) {
            windowWhereParts.push(`s.created_at < ${toExpr}`);
        }
        const windowWhere = windowWhereParts.join(" AND ");
        const q = `
            SELECT ${summaryFragment}
            FROM sales s
            WHERE ${windowWhere}
        `;
        const r = await pool.query(q, windowParams);
        return r.rows[0] || { transaction_count: 0, total_sales: 0, average_per_sale: 0 };
    };

    // This week: from Monday of current week
    const thisWeek = await windowSummary(
        "date_trunc('week', CURRENT_DATE)",
        null
    );

    // Last week: previous week window
    const lastWeek = await windowSummary(
        "date_trunc('week', CURRENT_DATE) - interval '7 days'",
        "date_trunc('week', CURRENT_DATE)"
    );

    // This month
    const thisMonth = await windowSummary(
        "date_trunc('month', CURRENT_DATE)",
        null
    );

    // Last month
    const lastMonth = await windowSummary(
        "date_trunc('month', CURRENT_DATE) - interval '1 month'",
        "date_trunc('month', CURRENT_DATE)"
    );

    // Custom range summary (if provided)
    let range = null;
    if (hasCustomRange) {
        const rangeConditions = [...baseWhere, `s.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`];
        const rangeParams = [...params, requestQuery.startDate, requestQuery.endDate];
        const rangeQuery = `
            SELECT ${summaryFragment}
            FROM sales s
            WHERE ${rangeConditions.join(" AND ")}
        `;
        const rangeResult = await pool.query(rangeQuery, rangeParams);
        const r = rangeResult.rows[0] || { transaction_count: 0, total_sales: 0, average_per_sale: 0 };
        range = {
            totalSales: Number(r.total_sales || 0),
            collectedSales: Number(r.collected_sales || 0),
            transactionCount: Number(r.transaction_count || 0),
            averagePerSale: Number(r.average_per_sale || 0),
        };
    }

    const mapRow = (row) => ({
        totalSales: Number(row.total_sales || 0),
        collectedSales: Number(row.collected_sales || 0),
        transactionCount: Number(row.transaction_count || 0),
        averagePerSale: Number(row.average_per_sale || 0),
    });

    return {
        overall: mapRow(overall),
        thisWeek: mapRow(thisWeek),
        lastWeek: mapRow(lastWeek),
        thisMonth: mapRow(thisMonth),
        lastMonth: mapRow(lastMonth),
        range,
    };
};

/**
 * Revenue report for a tenant, grouped by day over a date range.
 * Net of completed returns. Date range as resolveReportRange (all time by default).
 * Respects user_type: non-admin (user_type != 1) only sees own sales.
 */
export const getRevenueReportService = async (user, requestQuery = {}) => {
    const { tenant_id, id: userId } = user;

    const { startDate, endDate } = resolveReportRange(requestQuery);

    const conditions = ["s.tenant_id = $1", "s.created_at BETWEEN $2 AND $3"];
    const params = [tenant_id, startDate, endDate];
    let paramIndex = 4;

    const canViewAll = await canViewAllSalesForUser(user);
    if (!canViewAll) {
        conditions.push(`s.creator_id = $${paramIndex}`);
        params.push(userId);
        paramIndex++;
    }

    const where = conditions.join(" AND ");
    const query = `
        SELECT
            DATE(s.created_at) AS date,
            COALESCE(SUM(s.total_amount - ${SALE_RETURNED_AMOUNT_SQL}), 0)::numeric AS total,
            COUNT(s.id)::int AS count
        FROM sales s
        WHERE ${where}
        GROUP BY DATE(s.created_at)
        ORDER BY DATE(s.created_at)
    `;
    const result = await pool.query(query, params);

    const daily = result.rows.map((row) => ({
        date: row.date instanceof Date ? row.date.toISOString().slice(0, 10) : String(row.date).slice(0, 10),
        total: Number(row.total || 0),
        count: Number(row.count || 0),
    }));

    const totalRevenue = daily.reduce((acc, r) => acc + r.total, 0);
    const transactionCount = daily.reduce((acc, r) => acc + r.count, 0);
    const averagePerSale = transactionCount > 0 ? totalRevenue / transactionCount : 0;

    return {
        startDate,
        endDate,
        totalRevenue,
        transactionCount,
        averagePerSale,
        daily,
    };
};

/**
 * Daily sales summary for a tenant, grouped by day over a date range.
 * Same filters/behavior as revenue report, but returns sales-focused fields.
 * Date range as resolveReportRange (all time by default).
 */
export const getDailySalesSummaryService = async (user, requestQuery = {}) => {
    const revenue = await getRevenueReportService(user, requestQuery);
    const daily = (revenue.daily || []).map((d) => ({
        date: d.date,
        totalSales: Number(d.total || 0),
        transactionCount: Number(d.count || 0),
        averagePerSale: Number(d.count || 0) > 0 ? Number(d.total || 0) / Number(d.count || 0) : 0,
    }));

    return {
        startDate: revenue.startDate,
        endDate: revenue.endDate,
        totalSales: Number(revenue.totalRevenue || 0),
        transactionCount: Number(revenue.transactionCount || 0),
        averagePerSale: Number(revenue.averagePerSale || 0),
        daily,
    };
};

/**
 * Sales by customers summary: total sales and orders count per customer.
 * Net of completed returns. Date range as resolveReportRange (all time by default).
 * Respects user_type: non-admin (user_type != 1) only sees own sales.
 */
export const getSalesByCustomerSummaryService = async (user, requestQuery = {}) => {
    const { tenant_id, id: userId } = user;

    const { startDate, endDate } = resolveReportRange(requestQuery);

    const conditions = ["s.tenant_id = $1", "s.created_at BETWEEN $2 AND $3"];
    const params = [tenant_id, startDate, endDate];
    let paramIndex = 4;

    const canViewAll = await canViewAllSalesForUser(user);
    if (!canViewAll) {
        conditions.push(`s.creator_id = $${paramIndex}`);
        params.push(userId);
        paramIndex++;
    }

    const where = conditions.join(" AND ");
    const query = `
        SELECT
            s.customer_id,
            c.name AS customer_name,
            c.email AS customer_email,
            c.phone AS customer_phone,
            COUNT(s.id)::int AS orders_count,
            COALESCE(SUM(s.total_amount - ${SALE_RETURNED_AMOUNT_SQL}), 0)::numeric AS total_sales
        FROM sales s
        LEFT JOIN customers c ON s.customer_id = c.id
        WHERE ${where}
        GROUP BY s.customer_id, c.name, c.email, c.phone
        ORDER BY total_sales DESC, orders_count DESC, customer_name ASC
    `;
    const result = await pool.query(query, params);
    return {
        startDate,
        endDate,
        customers: result.rows.map((row) => ({
            customer_id: row.customer_id,
            customer_name: row.customer_name,
            customer_email: row.customer_email,
            customer_phone: row.customer_phone,
            ordersCount: Number(row.orders_count || 0),
            totalSales: Number(row.total_sales || 0),
        })),
    };
};

/**
 * Sales by customers report:
 *  - totalCustomers: number of distinct customers in the period
 *  - totalSales: overall sum of sales in the period
 *  - customers: list with per-customer totals and sales count
 * Date range and user_type handling same as getSalesByCustomerSummaryService.
 */
export const getSalesByCustomersReportService = async (user, requestQuery = {}) => {
    const { tenant_id, id: userId } = user;

    const { startDate, endDate } = resolveReportRange(requestQuery);

    const conditions = ["s.tenant_id = $1", "s.created_at BETWEEN $2 AND $3"];
    const params = [tenant_id, startDate, endDate];
    let paramIndex = 4;

    const canViewAll = await canViewAllSalesForUser(user);
    if (!canViewAll) {
        conditions.push(`s.creator_id = $${paramIndex}`);
        params.push(userId);
        paramIndex++;
    }

    const where = conditions.join(" AND ");
    const query = `
        SELECT
            s.customer_id,
            c.name AS customer_name,
            c.email AS customer_email,
            c.phone AS customer_phone,
            COUNT(s.id)::int AS orders_count,
            COALESCE(SUM(s.total_amount - ${SALE_RETURNED_AMOUNT_SQL}), 0)::numeric AS total_sales
        FROM sales s
        LEFT JOIN customers c ON s.customer_id = c.id
        WHERE ${where}
        GROUP BY s.customer_id, c.name, c.email, c.phone
        ORDER BY total_sales DESC, orders_count DESC, customer_name ASC
    `;
    const result = await pool.query(query, params);

    const customers = result.rows.map((row) => ({
        customer_id: row.customer_id,
        customer_name: row.customer_name,
        customer_email: row.customer_email,
        customer_phone: row.customer_phone,
        ordersCount: Number(row.orders_count || 0),
        totalSales: Number(row.total_sales || 0),
    }));

    const totalCustomers = customers.length;
    const totalSales = customers.reduce(
        (sum, c) => sum + Number(c.totalSales || 0),
        0
    );

    return {
        startDate,
        endDate,
        totalCustomers,
        totalSales,
        customers,
    };
};

/**
 * Sales by user (creator/attendant) summary:
 *  - per user: total sales amount and transactions count
 *  - respects tenant_id and user_type (non-admin sees only own sales)
 *  - net of completed returns; date range as resolveReportRange (all time by default)
 */
export const getSalesByUserSummaryService = async (user, requestQuery = {}) => {
    const { tenant_id, id: userId } = user;

    const { startDate, endDate } = resolveReportRange(requestQuery);

    const conditions = ["s.tenant_id = $1", "s.created_at BETWEEN $2 AND $3"];
    const params = [tenant_id, startDate, endDate];
    let paramIndex = 4;

    const canViewAll = await canViewAllSalesForUser(user);
    if (!canViewAll) {
        conditions.push(`s.creator_id = $${paramIndex}`);
        params.push(userId);
        paramIndex++;
    }

    const where = conditions.join(" AND ");
    const query = `
        SELECT
            s.creator_id,
            u.first_name,
            u.last_name,
            u.email,
            u.phone,
            COUNT(s.id)::int AS transactions_count,
            COALESCE(SUM(s.total_amount - ${SALE_RETURNED_AMOUNT_SQL}), 0)::numeric AS total_sales
        FROM sales s
        LEFT JOIN users u ON s.creator_id = u.id
        WHERE ${where}
        GROUP BY s.creator_id, u.first_name, u.last_name, u.email, u.phone
        ORDER BY total_sales DESC, transactions_count DESC, u.first_name ASC, u.last_name ASC
    `;
    const result = await pool.query(query, params);

    return {
        startDate,
        endDate,
        users: (result.rows || []).map((row) => ({
            user_id: row.creator_id,
            first_name: row.first_name,
            last_name: row.last_name,
            email: row.email,
            phone: row.phone,
            transactionsCount: Number(row.transactions_count || 0),
            totalSales: Number(row.total_sales || 0),
        })),
    };
};

/**
 * Logged-in user's Month-To-Date (MTD) sales total.
 * Always filtered to the current user (creator_id), regardless of permissions.
 */
/**
 * Gross profit totals (all-time and current month) from sale lines, net of completed returns
 * (same netting as getCogsReportService).
 */
export const getGrossProfitTotalsService = async (user) => {
    const { tenant_id, id: userId } = user;
    const canViewAll = await canViewAllSalesForUser(user);
    const conditions = ["s.tenant_id = $1"];
    const params = [tenant_id];
    if (!canViewAll) {
        conditions.push("s.creator_id = $2");
        params.push(userId);
    }
    const salesWhere = conditions.join(" AND ");

    const result = await pool.query(
        `
        WITH lines AS (
            SELECT
                s.created_at,
                GREATEST(sd.quantity - COALESCE(ret.returned_qty, 0), 0) * sd.unit_price AS line_revenue,
                GREATEST(sd.quantity - COALESCE(ret.restocked_qty, 0), 0)
                    * COALESCE(sd.unit_cost, purch.avg_cost, p.actual_cost, 0) AS line_cogs
            FROM saledetails sd
            JOIN sales s ON sd.sale_id = s.id
            JOIN products p ON p.id = sd.product_id AND p.tenant_id = s.tenant_id
            LEFT JOIN LATERAL (
                SELECT CASE
                    WHEN SUM(pd.quantity) > 0
                    THEN (SUM(pd.quantity * pd.unit_price) / SUM(pd.quantity))::numeric
                    ELSE NULL
                END AS avg_cost
                FROM purchasedetails pd
                WHERE pd.tenant_id = sd.tenant_id AND pd.product_id = sd.product_id
            ) purch ON true
            LEFT JOIN LATERAL (
                SELECT
                    SUM(rd.quantity) AS returned_qty,
                    SUM(rd.quantity) FILTER (WHERE rd.restock) AS restocked_qty
                FROM return_details rd
                JOIN returns r ON r.id = rd.return_id
                WHERE rd.sale_detail_id = sd.id
                  AND r.tenant_id = s.tenant_id
                  AND r.status = 'completed'
            ) ret ON true
            WHERE ${salesWhere}
        )
        SELECT
            COALESCE(SUM(line_revenue), 0)::numeric AS revenue,
            COALESCE(SUM(line_cogs), 0)::numeric AS cogs,
            COALESCE(SUM(line_revenue) FILTER (
                WHERE created_at >= date_trunc('month', CURRENT_DATE)
            ), 0)::numeric AS month_revenue,
            COALESCE(SUM(line_cogs) FILTER (
                WHERE created_at >= date_trunc('month', CURRENT_DATE)
            ), 0)::numeric AS month_cogs
        FROM lines
        `,
        params
    );
    const row = result.rows[0] || {};
    const revenue = Number(row.revenue || 0);
    const cogs = Number(row.cogs || 0);
    const monthRevenue = Number(row.month_revenue || 0);
    const monthCogs = Number(row.month_cogs || 0);
    return {
        revenue,
        grossProfit: revenue - cogs,
        monthRevenue,
        monthGrossProfit: monthRevenue - monthCogs,
    };
};

export const getMyMtdSalesTotalService = async (user) => {
    const result = await pool.query(
        `
        SELECT
            COALESCE(SUM(s.total_amount), 0)::numeric AS total_sales,
            COUNT(s.id)::int AS transactions_count
        FROM sales s
        WHERE s.tenant_id = $1
          AND s.creator_id = $2
          AND s.created_at >= date_trunc('month', CURRENT_DATE)
        `,
        [user.tenant_id, user.id]
    );

    const row = result.rows[0] || { total_sales: 0, transactions_count: 0 };
    return {
        period: "mtd",
        totalSales: Number(row.total_sales || 0),
        transactionsCount: Number(row.transactions_count || 0),
    };
};

/**
 * Resolve per-unit cost: weighted avg purchase price (if any), else products.actual_cost.
 */
export async function resolveProductUnitCost(client, { productId, tenantId, warehouseId, asOfDate }) {
    const asOf = asOfDate || new Date();
    const params = [tenantId, productId, asOf];
    let warehouseSql = "";
    if (warehouseId) {
        warehouseSql = " AND pd.warehouse_id = $4";
        params.push(warehouseId);
    }
    const purch = await client.query(
        `SELECT CASE
            WHEN SUM(pd.quantity) > 0
            THEN (SUM(pd.quantity * pd.unit_price) / SUM(pd.quantity))::numeric
            ELSE NULL
         END AS avg_cost
         FROM purchasedetails pd
         WHERE pd.tenant_id = $1 AND pd.product_id = $2 AND pd.created_at <= $3${warehouseSql}`,
        params
    );
    const prod = await client.query(
        `SELECT actual_cost FROM products WHERE id = $1 AND tenant_id = $2`,
        [productId, tenantId]
    );
    const avg = purch.rows[0]?.avg_cost;
    if (avg != null && Number(avg) > 0) return Number(avg);
    const actual = prod.rows[0]?.actual_cost;
    if (actual != null && Number.isFinite(Number(actual))) return Math.max(0, Number(actual));
    return 0;
}

/**
 * COGS report for a tenant over a date range.
 * Without a date range it covers all time up to and including today; endDate is exclusive.
 * Cost basis: saledetails.unit_cost snapshot, else purchase weighted avg, else products.actual_cost.
 * Completed returns are netted off the original sale line: revenue for every returned unit,
 * cost only for units put back into stock (written-off units stay a cost).
 * Respects user_type for revenue (non-admin sees only own sales).
 */
export const getCogsReportService = async (user, requestQuery = {}) => {
    const { tenant_id, id: userId } = user;

    const { startDate, endDate } = resolveReportRange(requestQuery);

    const baseSalesConditions = ["s.tenant_id = $1", "s.created_at BETWEEN $2 AND $3"];
    const salesParams = [tenant_id, startDate, endDate];
    let paramIndex = 4;

    const canViewAll = await canViewAllSalesForUser(user);
    if (!canViewAll) {
        baseSalesConditions.push(`s.creator_id = $${paramIndex}`);
        salesParams.push(userId);
        paramIndex++;
    }

    const productId = requestQuery.productId || requestQuery.product_id;
    if (productId) {
        baseSalesConditions.push(`sd.product_id = $${paramIndex}`);
        salesParams.push(productId);
        paramIndex++;
    }

    const warehouseId = requestQuery.warehouseId || requestQuery.warehouse_id;
    if (warehouseId) {
        baseSalesConditions.push(`sd.warehouse_id = $${paramIndex}`);
        salesParams.push(warehouseId);
        paramIndex++;
    }

    const supplierId = requestQuery.supplierId || requestQuery.supplier_id;
    if (supplierId) {
        baseSalesConditions.push(`sd.supplier_id = $${paramIndex}`);
        salesParams.push(supplierId);
        paramIndex++;
    }

    const customerId = requestQuery.customerId || requestQuery.customer_id;
    if (customerId) {
        baseSalesConditions.push(`s.customer_id = $${paramIndex}`);
        salesParams.push(customerId);
        paramIndex++;
    }

    const salesWhere = baseSalesConditions.join(" AND ");

    const query = `
        WITH sales_lines AS (
            SELECT
                sd.product_id,
                GREATEST(sd.quantity - COALESCE(ret.returned_qty, 0), 0) AS quantity,
                GREATEST(sd.quantity - COALESCE(ret.restocked_qty, 0), 0) AS cost_quantity,
                sd.unit_price,
                COALESCE(
                    sd.unit_cost,
                    purch.avg_cost,
                    p.actual_cost,
                    0
                )::numeric AS line_unit_cost
            FROM saledetails sd
            JOIN sales s ON sd.sale_id = s.id
            JOIN products p ON p.id = sd.product_id AND p.tenant_id = s.tenant_id
            LEFT JOIN LATERAL (
                SELECT
                    SUM(rd.quantity) AS returned_qty,
                    SUM(rd.quantity) FILTER (WHERE rd.restock) AS restocked_qty
                FROM return_details rd
                JOIN returns r ON r.id = rd.return_id
                WHERE rd.sale_detail_id = sd.id
                  AND r.tenant_id = s.tenant_id
                  AND r.status = 'completed'
            ) ret ON true
            LEFT JOIN LATERAL (
                SELECT CASE
                    WHEN SUM(pd.quantity) > 0
                    THEN (SUM(pd.quantity * pd.unit_price) / SUM(pd.quantity))::numeric
                    ELSE NULL
                END AS avg_cost
                FROM purchasedetails pd
                WHERE pd.tenant_id = sd.tenant_id
                  AND pd.product_id = sd.product_id
                  AND pd.created_at <= $3::timestamp
            ) purch ON true
            WHERE ${salesWhere}
        ),
        sales_agg AS (
            SELECT
                product_id,
                COALESCE(SUM(quantity), 0)::numeric AS sold_qty,
                COALESCE(SUM(quantity * unit_price), 0)::numeric AS revenue,
                COALESCE(SUM(cost_quantity * line_unit_cost), 0)::numeric AS cogs
            FROM sales_lines
            GROUP BY product_id
        )
        SELECT
            sa.product_id,
            p.name AS product_name,
            p.sku,
            sa.sold_qty::int AS sold_qty,
            sa.revenue,
            CASE WHEN sa.sold_qty > 0 THEN (sa.cogs / sa.sold_qty)::numeric ELSE 0::numeric END AS avg_cost,
            sa.cogs,
            (sa.revenue - sa.cogs)::numeric AS gross_margin
        FROM sales_agg sa
        JOIN products p ON p.id = sa.product_id AND p.tenant_id = $1
        ORDER BY sa.revenue DESC, sa.sold_qty DESC, p.name ASC
    `;

    const result = await pool.query(query, salesParams);
    const items = result.rows.map((row) => {
        const revenue = Number(row.revenue || 0);
        const cogs = Number(row.cogs || 0);
        const grossMargin = Number(row.gross_margin || 0);
        const soldQty = Number(row.sold_qty || 0);
        const grossMarginPercent = revenue > 0 ? (grossMargin / revenue) * 100 : 0;
        return {
            product_id: row.product_id,
            product_name: row.product_name,
            sku: row.sku,
            soldQty,
            revenue,
            avgCost: Number(row.avg_cost || 0),
            cogs,
            grossMargin,
            grossMarginPercent,
        };
    });

    const totals = items.reduce(
        (acc, item) => {
            acc.revenue += item.revenue;
            acc.cogs += item.cogs;
            acc.grossMargin += item.grossMargin;
            acc.soldQty += item.soldQty;
            return acc;
        },
        { revenue: 0, cogs: 0, grossMargin: 0, soldQty: 0 }
    );
    const grossMarginPercentTotal =
        totals.revenue > 0 ? (totals.grossMargin / totals.revenue) * 100 : 0;

    return {
        startDate,
        endDate,
        totalRevenue: totals.revenue,
        totalCogs: totals.cogs,
        totalGrossMargin: totals.grossMargin,
        totalSoldQty: totals.soldQty,
        totalGrossMarginPercent: grossMarginPercentTotal,
        items,
    };
};

export const getSalesByCustomerIdService = async (user, customer_id, requestQuery = {}) => {
    const conditions = ["sales.tenant_id = $1", "sales.customer_id = $2"];
    const params = [user.tenant_id, customer_id];
    let paramIndex = 3;

    const canViewAll = await canViewAllSalesForUser(user);
    if (!canViewAll) {
        conditions.push("sales.creator_id = $" + paramIndex);
        params.push(user.id);
        paramIndex += 1;
    }

    if (requestQuery.startDate && requestQuery.endDate) {
        conditions.push("sales.created_at BETWEEN $" + paramIndex + " AND $" + (paramIndex + 1));
        params.push(requestQuery.startDate, requestQuery.endDate);
        paramIndex += 2;
    }

    const where = conditions.join(" AND ");
    const query = `SELECT sales.id, sales.number_of_items, sales.total_amount, sales.discount_amount, sales.invoice_number, sales.current_status, sales.sale_date, sales.created_at, users.first_name AS attendant_first_name, users.last_name AS attendant_last_name
        FROM sales
        LEFT JOIN users ON sales.creator_id = users.id
        WHERE ${where}
        ORDER BY sales.created_at DESC`;
    const result = await pool.query(query, params);
    return result.rows;
};

const SALE_BY_ID_SELECT = `
            sales.id,
            sales.tenant_id,
            sales.warehouse_id,
            sales.customer_id,
            sales.number_of_items,
            sales.total_amount,
            sales.discount_amount,
            sales.invoice_number,
            sales.created_at,
            sales.sale_date,
            sales.current_status,
            sales.notes,
            sales.payment_type,
            sales.payment_reference,
            sales.payment_date,
            sales.payment_number,
            sales.payment_status,
            sales.amount_tendered,
            sales.change_amount,
            sales.amount_paid,
            sales.balance_due,
            sales.tax_enabled,
            sales.prices_include_tax,
            sales.subtotal_excl_tax,
            sales.vat_amount,
            sales.nhil_amount,
            sales.getfund_amount,
            sales.tax_amount,
            ${SALE_RETURNED_AMOUNT_BY_SALES_SQL}::float AS returned_amount,
            customers.name AS customer,
            customers.phone AS customer_phone,
            customers.email AS customer_email,
            customers.address AS customer_address,
            customers.store_credit_balance,
            u.first_name AS attendant_first_name,
            u.last_name AS attendant_last_name,
            warehouses.name AS warehouse_name`;

async function getSalePaymentsForSale(saleId, tenantId = null) {
    const params = [saleId];
    let sql = `SELECT sp.id, sp.amount, sp.payment_method, sp.payment_type, sp.payment_number,
                       sp.payment_reference, sp.payments_id, sp.recorded_by, sp.note, sp.created_at,
                       u.first_name AS recorder_first_name, u.last_name AS recorder_last_name
                FROM sale_payments sp
                LEFT JOIN users u ON u.id = sp.recorded_by
                WHERE sp.sale_id = $1`;
    if (tenantId) {
        params.push(tenantId);
        sql += ` AND sp.tenant_id = $2`;
    }
    sql += ` ORDER BY sp.created_at ASC`;
    const result = await pool.query(sql, params);
    return result.rows.map((row) => ({
        ...row,
        amount: toMoney(row.amount),
    }));
}

async function attachSaleProducts(saleRow, saleId) {
    if (!saleRow) return null;
    const x = await pool.query(
        `SELECT sd.id, sd.quantity, sd.unit_price, sd.created_at,
                sd.is_taxable, sd.tax_amount, sd.vat_amount, sd.nhil_amount, sd.getfund_amount,
                products.id, products.name, products.sku, products.thumbnail
         FROM saledetails sd
         LEFT JOIN products ON sd.product_id = products.id
         WHERE sd.sale_id = $1`,
        [saleId],
    );
    saleRow.products = x.rows || [];
    saleRow.amount_paid = toMoney(saleRow.amount_paid);
    saleRow.balance_due = toMoney(saleRow.balance_due);
    saleRow.total_amount = toMoney(saleRow.total_amount);
    saleRow.store_credit_balance = toMoney(saleRow.store_credit_balance);
    saleRow.payments = await getSalePaymentsForSale(saleId, saleRow.tenant_id);
    saleRow.can_collect_payment = toMoney(saleRow.balance_due) > 0.02;
    return saleRow;
}

export const getSaleByIdService = async (id) => {
    const result = await pool.query(
        `SELECT ${SALE_BY_ID_SELECT}
         FROM sales
         LEFT JOIN customers ON sales.customer_id = customers.id
         LEFT JOIN users u ON sales.creator_id = u.id
         LEFT JOIN warehouses ON sales.warehouse_id = warehouses.id
         WHERE sales.id = $1`,
        [id],
    );
    return attachSaleProducts(result.rows[0], id);
};

export const getSaleByIdForTenantService = async (id, tenant_id) => {
    const result = await pool.query(
        `SELECT ${SALE_BY_ID_SELECT}
         FROM sales
         LEFT JOIN customers ON sales.customer_id = customers.id
         LEFT JOIN users u ON sales.creator_id = u.id
         LEFT JOIN warehouses ON sales.warehouse_id = warehouses.id
         WHERE sales.id = $1 AND sales.tenant_id = $2`,
        [id, tenant_id],
    );
    return attachSaleProducts(result.rows[0], id);
};

async function loadTenantForInvoice(tenant_id) {
    const result = await pool.query(
        `SELECT id, name, organization, phone, email, address, city, state, country FROM tenants WHERE id = $1`,
        [tenant_id],
    );
    return result.rows[0] || {};
}

export const buildSaleInvoicePackageService = async (saleId, tenant_id) => {
    const sale = await getSaleByIdForTenantService(saleId, tenant_id);
    if (!sale) {
        const err = new Error('Sale not found.');
        err.statusCode = 404;
        throw err;
    }
    const tenant = await loadTenantForInvoice(tenant_id);
    const { buildInvoiceFromSaleRow, buildSaleInvoicePdfBuffer, formatInvoicePlainText, invoicePdfFilename } =
        await import('../utils/saleInvoice.js');
    const invoice = buildInvoiceFromSaleRow(sale, tenant, sale.warehouse_name);
    const pdfBuffer = await buildSaleInvoicePdfBuffer(invoice);
    const filename = invoicePdfFilename(invoice.invoice_number);
    return {
        invoice,
        pdfBuffer,
        filename,
        plainText: formatInvoicePlainText(invoice),
    };
};

export const sendSaleInvoiceEmailService = async (saleId, tenant_id, { email } = {}) => {
    const pkg = await buildSaleInvoicePackageService(saleId, tenant_id);
    const to = String(email || pkg.invoice.customer_email || '').trim();
    if (!to) {
        const err = new Error('Customer email is required. Add an email on the customer or pass email in the request body.');
        err.statusCode = 400;
        throw err;
    }
    const tenant = await loadTenantForInvoice(tenant_id);
    const companyName = tenant.name || tenant.organization || 'Shopynn';
    const { invoice } = pkg;
    const { formatMoney: formatInvoiceMoney, formatDate: formatInvoiceDate } = await import('../utils/saleInvoice.js');
    const balance = Number(invoice.balance_due);
    const rows = [
        ['Invoice number', escapeHtml(invoice.invoice_number)],
        ['Date', escapeHtml(formatInvoiceDate(invoice.sale_date))],
        ['Total', escapeHtml(formatInvoiceMoney(invoice.total_amount, invoice.currency))],
    ];
    if (Number.isFinite(balance) && balance > 0.02) {
        rows.push(['Balance due', escapeHtml(formatInvoiceMoney(balance, invoice.currency))]);
    }
    await sendEmailService({
        from: "noreply",
        sender_name: companyName,
        reply_to: tenant.email || undefined,
        receipient: to,
        subject: `Invoice ${invoice.invoice_number} from ${companyName}`,
        text: pkg.plainText,
        html: renderEmail({
            heading: `Invoice ${invoice.invoice_number}`,
            preheader: `Your invoice from ${companyName} is attached.`,
            brandName: companyName,
            showLogo: false,
            helpHtml: tenant.email
                ? `Questions about this invoice? Reply to this email to reach ${escapeHtml(companyName)}.`
                : `Questions about this invoice? Contact ${escapeHtml(companyName)} directly.`,
            body: [
                greeting(invoice.customer_name && invoice.customer_name !== 'Walk-in' ? invoice.customer_name : 'there'),
                paragraph(`Thank you for shopping with <strong>${escapeHtml(companyName)}</strong>. Your invoice is attached as a PDF.`),
                detailsTable(rows),
                signoff(companyName),
            ],
        }),
        attachments: [
            {
                filename: pkg.filename,
                content: pkg.pdfBuffer,
                contentType: 'application/pdf',
            },
        ],
    });
    return { sent_to: to, invoice_number: pkg.invoice.invoice_number };
};

/** Permissions that may receive minimum-stock emails (assign to admin / ops roles). */
const LOW_STOCK_ALERT_PERMISSION_CODES = ["inventory.low_stock.alerts", "inventory.low_stock.view"];

/**
 * Stored preferences JSON (partial ok). Aligns with userPreferences defaults + notifications_setup (lowStock).
 */
const userWantsLowStockEmail = (storedPreferences) => {
    const n = storedPreferences?.notifications;
    if (n?.email === false) return false;
    const types = n?.types;
    if (types == null) return true;
    if (Array.isArray(types)) {
        return types.includes("lowStock") || types.includes("low_stock");
    }
    if (typeof types === "object") {
        return types.lowStock !== false;
    }
    return true;
};

const resolveLowStockAlertRecipients = async (tenant_id) => {
    const candidates = await getUsersWithPermissionCodesForTenant(tenant_id, LOW_STOCK_ALERT_PERMISSION_CODES);
    if (!candidates.length) return [];

    const ids = candidates.map((c) => c.id);
    const prefRes = await pool.query(
        `SELECT user_id, preferences FROM user_preferences WHERE user_id = ANY($1::text[])`,
        [ids]
    );
    const prefByUser = new Map(prefRes.rows.map((r) => [r.user_id, r.preferences]));

    const emails = new Set();
    for (const row of candidates) {
        const stored = prefByUser.get(row.id);
        if (!userWantsLowStockEmail(stored)) continue;
        const e = String(row.email || "").trim().toLowerCase();
        if (e) emails.add(e);
    }
    return [...emails];
};

const sendStockLevelAlert = async (tenant_id, prod) => {
    const { newQuantity, name, minimum_stock_level: minStock, warehouse_name } = prod;
    const productName = (name && String(name).trim()) || "Unknown product";
    const storeName = warehouse_name && String(warehouse_name).trim();
    const qty = Number(newQuantity);
    const minLevel = minStock != null && minStock !== "" ? Number(minStock) : null;

    const recipients = await resolveLowStockAlertRecipients(tenant_id);
    if (recipients.length === 0) {
        console.warn(
            "Low stock alert: no recipients (grant inventory.low_stock.alerts or inventory.low_stock.view, and ensure email + notification preferences allow low-stock)."
        );
        return;
    }

    const subject = `Low stock: ${productName}${storeName ? ` at ${storeName}` : ""}`;
    const onHand = Number.isFinite(qty) ? qty : newQuantity;
    const hasMin = minLevel != null && Number.isFinite(minLevel);
    const rows = [["Product", escapeHtml(productName)]];
    if (storeName) rows.push(["Store", escapeHtml(storeName)]);
    rows.push(["In stock after this sale", escapeHtml(onHand)]);
    if (hasMin) rows.push(["Minimum stock level", escapeHtml(minLevel)]);
    const advice = "Stock is at or below the minimum you set. Review this item and restock it if needed.";

    const [primary, ...bccList] = recipients;
    const data = {
        from: "noreply",
        sender_name: "Shopynn Alerts",
        receipient: primary,
        bcc: bccList.length > 0 ? bccList.join(", ") : undefined,
        subject,
        text: [
            `Low stock alert`,
            "",
            `Product: ${productName}`,
            ...(storeName ? [`Store: ${storeName}`] : []),
            `In stock after this sale: ${onHand}`,
            ...(hasMin ? [`Minimum stock level: ${minLevel}`] : []),
            "",
            advice,
        ].join("\n"),
        html: renderEmail({
            heading: "Low stock alert",
            preheader: `${productName} is running low${storeName ? ` at ${storeName}` : ""}.`,
            footerNote: "You're receiving this because low-stock alerts are turned on in your Shopynn notification settings.",
            body: [
                notice(advice, "warning"),
                detailsTable(rows),
                button(signInUrl(), "Open Shopynn"),
            ],
        }),
    };

    const resp = await sendEmailService(data);
    console.log("email response", resp);
};

// Offline POS sales upload later; keep the device's sale time, but never future-dated or older than this.
const MAX_CLIENT_SALE_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function resolveSaleTimestamp(clientValue, now = new Date()) {
    const t = clientValue ? new Date(clientValue) : null;
    if (!t || Number.isNaN(t.getTime())) return now;
    if (t > now || now - t > MAX_CLIENT_SALE_AGE_MS) return now;
    return t;
}

export const createSaleService = async (payload) => {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');
        // console.log('pl is',payload);
        
        const {
            discount_amount,
            tenant_id,
            invoice_number,
            current_status,
            customer_id: rawCustomerId,
            warehouse_id,
            products,
            notes,
            created_at,
            creator_id,
            payment_type,
            payment_method,
            payment_number,
            payment_reference,
            payment_status,
            payment_date,
            payment_transaction_ref,
            amount_tendered,
            change_amount,
            amount_paid,
            store_credit_applied,
            register_code,
            pos_shift_id: requestedPosShiftId,
        } = payload;
        const saleAt = resolveSaleTimestamp(created_at);

        if(!products || !products.length) {
            throw new Error("Products list cannot be empty.");
        }
        if (!tenant_id) {
            throw new Error("tenant_id is required.");
        }

        const customer_id = await resolvePosCustomerIdForSale(client, tenant_id, rawCustomerId);

        const tenantRes = await client.query(`SELECT settings FROM tenants WHERE id = $1`, [tenant_id]);
        if (!tenantRes.rowCount) {
            throw new Error("Tenant not found.");
        }
        const bulkDiscount = getBulkDiscountFromSettings(tenantRes.rows[0].settings);

        const productIds = [...new Set(products.map((p) => p.id).filter(Boolean))];
        const productRes = await client.query(
            `SELECT id, name, unit_price, alt_price, allows_fractional_qty, min_order_qty, qty_step, measurement_unit,
                    COALESCE(is_taxable, true) AS is_taxable
             FROM products WHERE id = ANY($1::varchar[]) AND tenant_id = $2`,
            [productIds, tenant_id]
        );
        const productById = new Map(productRes.rows.map((row) => [String(row.id), row]));

        let expectedDiscount = 0;
        let expectedTotal = 0;
        const pricedProducts = [];

        for (const prod of products) {
            const qty = Number(prod.quantity);
            if (!Number.isFinite(qty) || qty <= 0) {
                throw priceMismatchError(`Invalid quantity for product ${prod.id || prod.name || ''}.`.trim(), {
                    product_id: prod.id,
                });
            }
            const dbProduct = productById.get(String(prod.id));
            if (!dbProduct) {
                throw priceMismatchError(
                    `Product not found for this shop${prod.name ? `: ${prod.name}` : ''}.`.trim(),
                    { product_id: prod.id, code: 'PRODUCT_NOT_FOUND' }
                );
            }
            if (!dbProduct.allows_fractional_qty && !Number.isInteger(qty)) {
                throw priceMismatchError(
                    `Product "${dbProduct.name}" requires whole-number quantity.`,
                    { product_id: prod.id, code: 'INVALID_QUANTITY' }
                );
            }
            const minQty = Number(dbProduct.min_order_qty ?? 0) || 0;
            if (minQty > 0 && qty < minQty) {
                throw priceMismatchError(
                    `Minimum quantity for "${dbProduct.name}" is ${minQty}.`,
                    { product_id: prod.id, code: 'INVALID_QUANTITY' }
                );
            }
            const qtyStep = Number(dbProduct.qty_step ?? 0) || 0;
            if (qtyStep > 0) {
                const quotient = qty / qtyStep;
                const rounded = Math.round(quotient * 1000000) / 1000000;
                if (Math.abs(rounded - Math.round(rounded)) > 1e-6) {
                    throw priceMismatchError(
                        `Quantity for "${dbProduct.name}" must follow step ${qtyStep}.`,
                        { product_id: prod.id, code: 'INVALID_QUANTITY' }
                    );
                }
            }
            const expectedUnit = resolveSaleUnitPrice(
                qty,
                dbProduct.unit_price,
                dbProduct.alt_price,
                bulkDiscount
            );
            const sentUnit = Number(prod.unit_price);
            if (!pricesMatch(expectedUnit, sentUnit)) {
                const label = dbProduct.name || prod.name || prod.id;
                throw priceMismatchError(
                    `Price mismatch for "${label}": expected ${Number(expectedUnit).toFixed(2)} per unit for qty ${qty}, but received ${Number.isFinite(sentUnit) ? Number(sentUnit).toFixed(2) : 'invalid'}. Refresh products or check bulk discount settings.`,
                    {
                        product_id: prod.id,
                        product_name: label,
                        quantity: qty,
                        expected_unit_price: expectedUnit,
                        received_unit_price: sentUnit,
                        bulk_discount: bulkDiscount,
                    }
                );
            }
            const lineDisc = lineDiscountAmount(qty, dbProduct.unit_price, dbProduct.alt_price, bulkDiscount);
            expectedDiscount += lineDisc;
            expectedTotal += qty * expectedUnit;
            pricedProducts.push({
                ...prod,
                quantity: qty,
                unit_price: expectedUnit,
                name: dbProduct.name || prod.name,
            });
        }

        const sentDiscount = Number(discount_amount) || 0;
        if (!pricesMatch(expectedDiscount, sentDiscount)) {
            throw priceMismatchError(
                `Discount mismatch: expected ${expectedDiscount.toFixed(2)}, but received ${sentDiscount.toFixed(2)}. Refresh and try again.`,
                {
                    expected_discount_amount: expectedDiscount,
                    received_discount_amount: sentDiscount,
                    bulk_discount: bulkDiscount,
                }
            );
        }

        const taxSettings = await loadTenantTaxSettingsForSale(client, tenant_id);
        let saleSubtotalExcl = 0;
        let saleVat = 0;
        let saleNhil = 0;
        let saleGetfund = 0;
        let saleTax = 0;
        for (let i = 0; i < pricedProducts.length; i += 1) {
            const prod = pricedProducts[i];
            const dbProduct = productById.get(String(prod.id));
            const lineTotal = Number(prod.quantity) * Number(prod.unit_price);
            const isTaxable = dbProduct?.is_taxable !== false;
            const snap = computeSaleTax({ lineTotal, isTaxable, settings: taxSettings });
            pricedProducts[i] = { ...prod, _tax: snap, _isTaxable: isTaxable };
            saleSubtotalExcl += snap.subtotal_excl;
            saleVat += snap.vat;
            saleNhil += snap.nhil;
            saleGetfund += snap.getfund;
            saleTax += snap.tax_amount;
        }
        const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
        saleSubtotalExcl = round2(saleSubtotalExcl);
        saleVat = round2(saleVat);
        saleNhil = round2(saleNhil);
        saleGetfund = round2(saleGetfund);
        saleTax = round2(saleTax);

        const id = uuidv4();
        const number_of_items = pricedProducts.reduce((accumulator, currentItem) => accumulator + Number(currentItem.quantity), 0);
        let total_amount = expectedTotal;
        if (taxSettings.enabled && taxSettings.prices_include_tax !== false) {
            total_amount = expectedTotal;
        } else if (taxSettings.enabled) {
            total_amount = round2(expectedTotal + saleTax);
        }

        let resolvedPaymentType = payment_type;
        if (resolvedPaymentType == null && payment_method) {
            const m = String(payment_method).toLowerCase();
            if (m === "momo" || m === "mobile_money") resolvedPaymentType = 2;
            else if (m === "card") resolvedPaymentType = 3;
            else if (m === "cash") resolvedPaymentType = 1;
        }
        if (resolvedPaymentType != null) resolvedPaymentType = Number(resolvedPaymentType);

        const isMomo =
            resolvedPaymentType === 2 ||
            String(payment_method || "").toLowerCase() === "momo" ||
            String(payment_method || "").toLowerCase() === "mobile_money";
        const isCard =
            resolvedPaymentType === 3 ||
            String(payment_method || "").toLowerCase() === "card";

        if (isMomo && !payment_transaction_ref) {
            const err = new Error("MoMo sales require a confirmed payment reference. Use Send on Make Payment first.");
            err.status = 400;
            err.code = "MOMO_PAYMENT_REQUIRED";
            throw err;
        }
        if (isCard && !payment_transaction_ref) {
            const err = new Error("Card sales require a confirmed payment reference. Create a payment link and wait for the customer to pay.");
            err.status = 400;
            err.code = "CARD_PAYMENT_REQUIRED";
            throw err;
        }

        const isCash =
            resolvedPaymentType === 1 ||
            String(payment_method || "").toLowerCase() === "cash";

        let resolvedTendered = null;
        let resolvedChange = null;

        // Explicit amount_paid (partial/credit) or unpaid status → allow cash tender below total
        const wantsPartialOrCredit =
            (amount_paid != null && String(amount_paid).trim() !== "") ||
            payment_status === 0 ||
            payment_status === "0" ||
            payment_status === "unpaid" ||
            payment_status === 2 ||
            payment_status === "2" ||
            payment_status === "partial";

        if (isCash) {
            const tenderedRaw = amount_tendered != null && String(amount_tendered).trim() !== ""
                ? Number(amount_tendered)
                : wantsPartialOrCredit
                    ? (amount_paid != null && String(amount_paid).trim() !== "" ? Number(amount_paid) : 0)
                    : total_amount;
            if (!Number.isFinite(tenderedRaw) || tenderedRaw < 0) {
                const err = new Error("Amount tendered must be a valid non-negative number.");
                err.status = 400;
                err.code = "INVALID_AMOUNT_TENDERED";
                throw err;
            }
            const tendered = Math.round(tenderedRaw * 100) / 100;
            const storeCreditPreview = toMoney(store_credit_applied);
            const effectiveNeed = Math.max(0, total_amount - storeCreditPreview);
            if (!wantsPartialOrCredit && tendered + 0.001 < effectiveNeed) {
                const err = new Error(
                    `Amount tendered (${tendered.toFixed(2)}) plus store credit is less than sale total (${Number(total_amount).toFixed(2)}).`
                );
                err.status = 400;
                err.code = "INSUFFICIENT_TENDER";
                throw err;
            }
            const changeRaw =
                change_amount != null && String(change_amount).trim() !== ""
                    ? Number(change_amount)
                    : Math.max(0, tendered - effectiveNeed);
            const change = Math.round((Number.isFinite(changeRaw) ? changeRaw : Math.max(0, tendered - effectiveNeed)) * 100) / 100;
            resolvedTendered = tendered;
            resolvedChange = Math.max(0, change);
        }

        let creditCustomerId = customer_id || null;
        if (creditCustomerId) {
            const walkIn = await client.query(
                `SELECT 1 FROM customers WHERE id = $1 AND tenant_id = $2 AND is_walk_in`,
                [creditCustomerId, tenant_id]
            );
            if (walkIn.rowCount) creditCustomerId = null;
        }

        const credit = resolveSaleCreditAmounts({
            totalAmount: total_amount,
            amount_paid,
            customer_id: creditCustomerId,
            isMomo: isMomo || isCard,
            isCash,
            resolvedTendered: wantsPartialOrCredit
                ? (amount_paid != null && String(amount_paid).trim() !== ""
                    ? Number(amount_paid)
                    : resolvedTendered)
                : resolvedTendered,
            payment_status,
        });

        let storeCreditApplied = toMoney(store_credit_applied);
        if (storeCreditApplied > 0.001) {
            if (!customer_id) {
                const err = new Error("A customer is required to apply store credit.");
                err.status = 400;
                err.code = "CUSTOMER_REQUIRED_FOR_CREDIT";
                throw err;
            }
            const available = await getCustomerStoreCredit(client, tenant_id, customer_id);
            storeCreditApplied = toMoney(Math.min(storeCreditApplied, available, total_amount));
            const combinedPaid = toMoney(Math.min(total_amount, credit.amountPaid + storeCreditApplied));
            credit.amountPaid = combinedPaid;
            credit.balanceDue = toMoney(Math.max(0, total_amount - combinedPaid));
            credit.paymentStatus = salePaymentStatusFromAmounts(total_amount, combinedPaid);
        } else {
            storeCreditApplied = 0;
        }

        // Gateway tenders must fully pay the remaining face after store credit at create time.
        if ((isMomo || isCard) && credit.balanceDue > 0.02) {
            const err = new Error(
                isCard
                    ? "Card at sale time must cover the remaining sale total after store credit."
                    : "MoMo at sale time must cover the remaining sale total after store credit. Use cash/credit for partial, then collect MoMo later."
            );
            err.status = 400;
            err.code = isCard ? "CARD_PARTIAL_NOT_AT_CREATE" : "MOMO_PARTIAL_NOT_AT_CREATE";
            throw err;
        }

        const finalInvoiceNumber = await resolveUniqueInvoiceNumber(client, tenant_id, invoice_number);

        let posShiftId = requestedPosShiftId || null;
        if (!posShiftId) {
            posShiftId = await resolveOpenShiftIdForSale(
                client,
                tenant_id,
                warehouse_id,
                register_code
            );
        }

        const result = await client.query(`
            INSERT INTO sales (
                id, number_of_items, total_amount, discount_amount, tenant_id, invoice_number, current_status,
                customer_id, warehouse_id, notes, created_at, creator_id,
                payment_type, payment_number, payment_reference, payment_status, payment_date,
                amount_tendered, change_amount, amount_paid, balance_due, pos_shift_id,
                tax_enabled, prices_include_tax, subtotal_excl_tax, vat_amount, nhil_amount, getfund_amount, tax_amount
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22,
                    $23, $24, $25, $26, $27, $28, $29) RETURNING id`,
            [
                id,
                number_of_items,
                total_amount,
                expectedDiscount,
                tenant_id,
                finalInvoiceNumber,
                current_status || 1,
                customer_id,
                warehouse_id,
                notes,
                saleAt,
                creator_id,
                Number.isFinite(resolvedPaymentType) ? resolvedPaymentType : null,
                payment_number || null,
                payment_reference || payment_transaction_ref || null,
                credit.paymentStatus,
                payment_date || (credit.amountPaid > 0 ? saleAt : null),
                resolvedTendered,
                resolvedChange,
                credit.amountPaid,
                credit.balanceDue,
                posShiftId,
                taxSettings.enabled === true,
                taxSettings.prices_include_tax !== false,
                taxSettings.enabled ? saleSubtotalExcl : null,
                taxSettings.enabled ? saleVat : 0,
                taxSettings.enabled ? saleNhil : 0,
                taxSettings.enabled ? saleGetfund : 0,
                taxSettings.enabled ? saleTax : 0,
            ]
        );

        const cashOrMomoFace = toMoney(Math.max(0, credit.amountPaid - storeCreditApplied));
        if ((isMomo || isCard) && payment_transaction_ref) {
            await linkPosPaymentToSaleService({
                client,
                transaction_ref: payment_transaction_ref,
                sale_id: result.rows[0].id,
                tenant_id,
                expected_face_amount: cashOrMomoFace > 0.02 ? cashOrMomoFace : total_amount,
                payment_number,
            });
        }

        if (credit.amountPaid > 0.001) {
            const payId = uuidv4();
            const method = normalizeSalePaymentMethod(payment_method, resolvedPaymentType);
            const cashOrMomoPortion = toMoney(Math.max(0, credit.amountPaid - storeCreditApplied));
            if (cashOrMomoPortion > 0.001) {
                await client.query(
                    `INSERT INTO sale_payments (
                        id, sale_id, tenant_id, amount, payment_method, payment_type,
                        payment_number, payment_reference, recorded_by, note, created_at
                    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
                    [
                        payId,
                        result.rows[0].id,
                        tenant_id,
                        cashOrMomoPortion,
                        method,
                        Number.isFinite(resolvedPaymentType) ? resolvedPaymentType : paymentTypeFromMethod(method),
                        payment_number || null,
                        payment_reference || payment_transaction_ref || null,
                        creator_id || null,
                        credit.balanceDue > 0.02 ? "Initial partial payment" : "Sale payment",
                        saleAt,
                    ]
                );
            }
            if (storeCreditApplied > 0.001) {
                await applyStoreCreditEntry(client, {
                    tenantId: tenant_id,
                    customerId: customer_id,
                    amount: -storeCreditApplied,
                    entryType: "sale_apply",
                    saleId: result.rows[0].id,
                    note: "Applied at POS sale",
                    recordedBy: creator_id,
                });
                await client.query(
                    `INSERT INTO sale_payments (
                        id, sale_id, tenant_id, amount, payment_method, payment_type,
                        payment_number, payment_reference, recorded_by, note, created_at
                    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
                    [
                        uuidv4(),
                        result.rows[0].id,
                        tenant_id,
                        storeCreditApplied,
                        "store_credit",
                        4,
                        null,
                        null,
                        creator_id || null,
                        "Store credit applied",
                        saleAt,
                    ]
                );
            }
        }

        const lowStockAlerts = [];
        const lockedLines = [];
        const shortages = [];

        // Lock + validate every line first so cashiers see all short items in one response.
        for (const prod of pricedProducts) {
            const qty = Number(prod.quantity) || 0;
            const productLabel = prod.name || prod.id || 'product';
            const r1 = await client.query(
                `SELECT inventories.id, inventories.quantity_available, inventories.minimum_stock_level,
                        products.name, w.name AS warehouse_name
                 FROM inventories
                 LEFT JOIN products ON inventories.product_id = products.id
                 LEFT JOIN warehouses w ON w.id = inventories.warehouse_id
                 WHERE inventories.product_id = $1 AND inventories.warehouse_id = $2
                 ORDER BY inventories.created_at DESC
                 LIMIT 1
                 FOR UPDATE OF inventories`,
                [prod.id, warehouse_id]
            );
            if (!r1.rowCount) {
                shortages.push({
                    product_id: prod.id,
                    name: productLabel,
                    available: 0,
                    needed: qty,
                });
                continue;
            }
            const available = Number(r1.rows[0].quantity_available || 0);
            const label = r1.rows[0].name || productLabel;
            if (available + 1e-9 < qty) {
                shortages.push({
                    product_id: prod.id,
                    name: label,
                    available,
                    needed: qty,
                });
                continue;
            }
            lockedLines.push({
                prod,
                qty,
                inventory: r1.rows[0],
                available,
                label,
            });
        }

        if (shortages.length) {
            const lines = shortages.map(
                (s) => `${s.name} — need ${s.needed}, available ${s.available}`
            );
            const err = new Error(
                shortages.length === 1
                    ? `Insufficient stock for ${shortages[0].name}. Available: ${shortages[0].available}.`
                    : `Insufficient stock for ${shortages.length} items:\n${lines.map((l) => `• ${l}`).join('\n')}`
            );
            err.code = 'INSUFFICIENT_STOCK';
            err.status = 400;
            err.details = {
                items: shortages,
                product_id: shortages[0].product_id,
                available: shortages[0].available,
                needed: shortages[0].needed,
            };
            throw err;
        }

        for (const line of lockedLines) {
            const { prod, qty, inventory } = line;
            const updated = await client.query(
                `UPDATE inventories
                 SET quantity_available = quantity_available - $1, updated_at = $2
                 WHERE id = $3 AND quantity_available >= $1
                 RETURNING quantity_available`,
                [qty, new Date(), inventory.id]
            );
            if (!updated.rowCount) {
                const err = new Error(`Insufficient stock for ${line.label}. Please refresh and try again.`);
                err.code = 'INSUFFICIENT_STOCK';
                err.status = 400;
                err.details = {
                    items: [{ product_id: prod.id, name: line.label, available: line.available, needed: qty }],
                    product_id: prod.id,
                    available: line.available,
                    needed: qty,
                };
                throw err;
            }
            const newQuantity = Number(updated.rows[0].quantity_available);
            const previousQuantity = newQuantity + qty;
            const threshold = Number(inventory.minimum_stock_level) || 0;
            // Alert once, on the sale that takes stock from above the minimum to at/below it.
            if (previousQuantity > threshold && newQuantity <= threshold) {
                lowStockAlerts.push({ ...inventory, newQuantity });
            }

            await client.query(
                'UPDATE products SET inventory = inventory - $1, updated_at = $2 WHERE id = $3 RETURNING id',
                [qty, new Date(), prod.id]
            );

            const unitCost = await resolveProductUnitCost(client, {
                productId: prod.id,
                tenantId: tenant_id,
                warehouseId: warehouse_id,
                asOfDate: new Date(),
            });
            const lineTax = prod._tax || computeSaleTax({
                lineTotal: Number(prod.quantity) * Number(prod.unit_price),
                isTaxable: prod._isTaxable !== false,
                settings: taxSettings,
            });
            const _newId = uuidv4();
            await client.query(
                `INSERT INTO saledetails (
                    id, sale_id, product_id, quantity, unit_price, unit_cost, warehouse_id, tenant_id, creator_id, created_at,
                    is_taxable, tax_amount, vat_amount, nhil_amount, getfund_amount
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
                [
                    _newId,
                    result.rows[0].id,
                    prod.id,
                    prod.quantity,
                    prod.unit_price,
                    unitCost,
                    warehouse_id,
                    tenant_id,
                    creator_id,
                    saleAt,
                    prod._isTaxable !== false,
                    taxSettings.enabled ? lineTax.tax_amount : 0,
                    taxSettings.enabled ? lineTax.vat : 0,
                    taxSettings.enabled ? lineTax.nhil : 0,
                    taxSettings.enabled ? lineTax.getfund : 0,
                ]
            );
        }

        // Simple loyalty: 1 point per GHS 10 collected (cash/MoMo/card portion of amount_paid).
        const loyaltyEarnBase = toMoney(credit.amountPaid);
        if (customer_id && loyaltyEarnBase >= 10) {
            const points = Math.floor(loyaltyEarnBase / 10);
            if (points > 0) {
                await client.query(
                    `UPDATE customers
                     SET loyalty_points = COALESCE(loyalty_points, 0) + $1, updated_at = $2
                     WHERE id = $3 AND tenant_id = $4`,
                    [points, new Date(), customer_id, tenant_id]
                );
            }
        }

        await client.query('COMMIT');
        for (const alert of lowStockAlerts) {
            void sendStockLevelAlert(tenant_id, alert).catch((err) => console.error("Low stock alert email failed:", err));
        }
        return {
            id: result.rows[0].id,
            invoice_number: finalInvoiceNumber,
            amount_paid: credit.amountPaid,
            balance_due: credit.balanceDue,
            payment_status: credit.paymentStatus,
            tax_enabled: !!taxSettings.enabled,
            prices_include_tax: !!taxSettings.prices_include_tax,
            subtotal_excl_tax: saleSubtotalExcl,
            vat_amount: saleVat,
            nhil_amount: saleNhil,
            getfund_amount: saleGetfund,
            tax_amount: saleTax,
            total_amount,
        };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

export const updateSaleService = async (payload) => {
    const { id, number_of_items, total_amount, discount_amount } = payload;
    const result = await pool.query(`
        UPDATE sales SET number_of_items=$1, total_amount=$2, discount_amount=$3, updated_at=$4  WHERE id=$5 RETURNING *`,
        [number_of_items, total_amount, discount_amount, new Date(), id]
    );

    return result.rows[0];
}

//to be reviewed
export const deleteSaleService = async (id) => {
    const result = await pool.query(`
        UPDATE sales SET is_active=$1, updated_at=$2  WHERE id=$3 RETURNING *`,
        [ false, new Date(), id]
    );

    return result.rows[0];
}

/**
 * Record a collection against an outstanding sale balance (cash / MoMo).
 * Body: { amount, payment_method|payment_type, payment_number?, payment_reference?, payment_transaction_ref?, note? }
 */
export const recordSalePaymentService = async (user, saleId, body = {}) => {
    const tenantId = user.tenant_id;
    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        const saleRes = await client.query(
            `SELECT id, tenant_id, customer_id, total_amount, amount_paid, balance_due, payment_status
             FROM sales WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
            [saleId, tenantId]
        );
        const sale = saleRes.rows[0];
        if (!sale) {
            const err = new Error("Sale not found.");
            err.status = 404;
            err.code = "SALE_NOT_FOUND";
            throw err;
        }
        const clientRequestId = String(body.client_request_id || "").trim().slice(0, 100) || null;
        if (clientRequestId) {
            const dupRes = await client.query(
                `SELECT id, amount FROM sale_payments
                 WHERE tenant_id = $1 AND client_request_id = $2 LIMIT 1`,
                [tenantId, clientRequestId]
            );
            if (dupRes.rows[0]) {
                await client.query("ROLLBACK");
                const balanceNow = toMoney(sale.balance_due);
                return {
                    sale_id: saleId,
                    payment_id: dupRes.rows[0].id,
                    amount: toMoney(dupRes.rows[0].amount),
                    amount_paid: toMoney(sale.amount_paid),
                    balance_due: balanceNow,
                    payment_status: sale.payment_status,
                    fully_paid: balanceNow <= 0.02,
                    duplicate: true,
                };
            }
        }

        const balance = toMoney(sale.balance_due != null ? sale.balance_due : toMoney(sale.total_amount) - toMoney(sale.amount_paid));
        if (balance <= 0.02) {
            const err = new Error("This sale is already fully paid.");
            err.status = 400;
            err.code = "SALE_ALREADY_PAID";
            throw err;
        }

        const amount = toMoney(body.amount);
        if (amount <= 0) {
            const err = new Error("Payment amount must be greater than zero.");
            err.status = 400;
            err.code = "INVALID_PAYMENT_AMOUNT";
            throw err;
        }
        if (amount > balance + 0.02) {
            const err = new Error(`Amount cannot exceed remaining balance of GHS ${balance.toFixed(2)}.`);
            err.status = 400;
            err.code = "PAYMENT_EXCEEDS_BALANCE";
            throw err;
        }
        const payAmount = Math.min(amount, balance);

        const method = normalizeSalePaymentMethod(body.payment_method || body.method, body.payment_type);
        const resolvedMethod = method === "store_credit" ? "store_credit" : method;
        const payType = resolvedMethod === "store_credit"
            ? 4
            : Number.isFinite(Number(body.payment_type))
              ? Number(body.payment_type)
              : paymentTypeFromMethod(resolvedMethod);

        let paymentsId = null;
        if (resolvedMethod === "store_credit") {
            if (!sale.customer_id) {
                const err = new Error("A customer is required to apply store credit.");
                err.status = 400;
                err.code = "CUSTOMER_REQUIRED_FOR_CREDIT";
                throw err;
            }
            await applyStoreCreditEntry(client, {
                tenantId,
                customerId: sale.customer_id,
                amount: -payAmount,
                entryType: "sale_apply",
                saleId,
                note: body.note || "Applied on balance collection",
                recordedBy: user.id,
            });
        } else if (resolvedMethod === "momo") {
            const txRef = String(body.payment_transaction_ref || "").trim();
            if (!txRef) {
                const err = new Error(
                    "MoMo collection requires a confirmed Paystack payment reference. Complete MoMo first, then record."
                );
                err.status = 400;
                err.code = "MOMO_PAYMENT_REQUIRED";
                throw err;
            }
            const usedRes = await client.query(
                `SELECT sale_id FROM payments WHERE transaction_ref = $1 AND tenant_id = $2 FOR UPDATE`,
                [txRef, tenantId]
            );
            if (usedRes.rows[0]?.sale_id) {
                const err = new Error("This MoMo payment has already been recorded against a sale.");
                err.status = 409;
                err.code = "PAYMENT_ALREADY_LINKED";
                throw err;
            }
            await linkPosPaymentToSaleService({
                client,
                transaction_ref: txRef,
                sale_id: saleId,
                tenant_id: tenantId,
                expected_face_amount: payAmount,
                payment_number: body.payment_number,
            });
            const payLookup = await client.query(
                `SELECT id FROM payments WHERE transaction_ref = $1 AND tenant_id = $2 LIMIT 1`,
                [txRef, tenantId]
            );
            paymentsId = payLookup.rows[0]?.id || null;
        }

        const payId = uuidv4();
        await client.query(
            `INSERT INTO sale_payments (
                id, sale_id, tenant_id, amount, payment_method, payment_type,
                payment_number, payment_reference, payments_id, recorded_by, note, created_at,
                client_request_id
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
            [
                payId,
                saleId,
                tenantId,
                payAmount,
                resolvedMethod,
                payType,
                body.payment_number || null,
                body.payment_reference || body.payment_transaction_ref || null,
                paymentsId,
                user.id || null,
                body.note != null ? String(body.note).trim().slice(0, 300) : null,
                new Date(),
                clientRequestId,
            ]
        );

        const newPaid = toMoney(toMoney(sale.amount_paid) + payAmount);
        const total = toMoney(sale.total_amount);
        const newBalance = toMoney(Math.max(0, total - newPaid));
        const paymentStatus = salePaymentStatusFromAmounts(total, newPaid);

        const upd = await client.query(
            `UPDATE sales
             SET amount_paid = $1,
                 balance_due = $2,
                 payment_status = $3,
                 payment_type = COALESCE(payment_type, $4),
                 payment_date = COALESCE(payment_date, $5),
                 updated_at = $5
             WHERE id = $6 AND tenant_id = $7
             RETURNING id, amount_paid, balance_due, payment_status, total_amount, customer_id`,
            [
                newPaid,
                newBalance,
                paymentStatus,
                resolvedMethod === "store_credit" ? null : payType,
                new Date(),
                saleId,
                tenantId,
            ]
        );

        // Loyalty: 1 pt per GHS 10 of cash/MoMo/card collected on the sale, counted cumulatively
        // so split payments earn the same as paying in one go. Store credit never earns points.
        if (sale.customer_id && resolvedMethod !== "store_credit") {
            const creditRes = await client.query(
                `SELECT COALESCE(SUM(-amount), 0)::numeric AS applied
                 FROM store_credit_ledger
                 WHERE sale_id = $1 AND tenant_id = $2 AND amount < 0`,
                [saleId, tenantId]
            );
            const creditApplied = toMoney(creditRes.rows[0]?.applied);
            const earnedBefore = Math.max(0, toMoney(sale.amount_paid) - creditApplied);
            const points = Math.floor(toMoney(earnedBefore + payAmount) / 10) - Math.floor(earnedBefore / 10);
            if (points > 0) {
                await client.query(
                    `UPDATE customers
                     SET loyalty_points = COALESCE(loyalty_points, 0) + $1, updated_at = $2
                     WHERE id = $3 AND tenant_id = $4`,
                    [points, new Date(), sale.customer_id, tenantId]
                );
            }
        }

        await client.query("COMMIT");

        const updated = upd.rows[0];
        return {
            sale_id: saleId,
            payment_id: payId,
            amount: payAmount,
            amount_paid: toMoney(updated.amount_paid),
            balance_due: toMoney(updated.balance_due),
            payment_status: updated.payment_status,
            fully_paid: toMoney(updated.balance_due) <= 0.02,
        };
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

/** Outstanding AR: sales with balance_due > 0, optionally grouped by customer. */
export const getOutstandingArService = async (user, requestQuery = {}) => {
    const tenantId = user.tenant_id;
    const customerId = requestQuery.customer_id || requestQuery.customerId || null;
    const groupByCustomer =
        requestQuery.group_by === "customer" ||
        requestQuery.groupBy === "customer" ||
        requestQuery.by_customer === "1" ||
        requestQuery.by_customer === "true";

    const permissionCodes = Array.isArray(user.permissions)
        ? user.permissions
        : await getUserPermissionsService(user.id, user.tenant_id).catch(() => []);
    const canViewAll = permissionCodes.includes("sales.view_all");

    if (groupByCustomer) {
        const params = [tenantId];
        let where = `sales.tenant_id = $1 AND sales.balance_due > 0.02 AND sales.customer_id IS NOT NULL`;
        let paramIndex = 2;
        if (!canViewAll) {
            where += ` AND sales.creator_id = $${paramIndex}`;
            params.push(user.id);
            paramIndex += 1;
        }
        if (customerId) {
            where += ` AND sales.customer_id = $${paramIndex}`;
            params.push(customerId);
            paramIndex += 1;
        }
        const result = await pool.query(
            `SELECT
                sales.customer_id,
                customers.name AS customer_name,
                customers.phone AS customer_phone,
                customers.store_credit_balance,
                COUNT(sales.id)::int AS open_sales,
                COALESCE(SUM(sales.balance_due), 0)::numeric AS balance_due,
                COALESCE(SUM(sales.amount_paid), 0)::numeric AS amount_paid,
                COALESCE(SUM(sales.total_amount), 0)::numeric AS total_amount,
                MIN(sales.created_at) AS oldest_sale_at,
                MAX(sales.created_at) AS newest_sale_at
             FROM sales
             LEFT JOIN customers ON customers.id = sales.customer_id
             WHERE ${where}
             GROUP BY sales.customer_id, customers.name, customers.phone, customers.store_credit_balance
             ORDER BY balance_due DESC`,
            params
        );
        const customers = result.rows.map((row) => ({
            ...row,
            balance_due: toMoney(row.balance_due),
            amount_paid: toMoney(row.amount_paid),
            total_amount: toMoney(row.total_amount),
            store_credit_balance: toMoney(row.store_credit_balance),
        }));
        const total_outstanding = toMoney(customers.reduce((s, c) => s + c.balance_due, 0));
        return { customers, total_outstanding, count: customers.length };
    }

    const params = [tenantId];
    let where = `sales.tenant_id = $1 AND sales.balance_due > 0.02`;
    let paramIndex = 2;
    if (!canViewAll) {
        where += ` AND sales.creator_id = $${paramIndex}`;
        params.push(user.id);
        paramIndex += 1;
    }
    if (customerId) {
        where += ` AND sales.customer_id = $${paramIndex}`;
        params.push(customerId);
        paramIndex += 1;
    }

    const result = await pool.query(
        `SELECT
            sales.id,
            sales.invoice_number,
            sales.created_at,
            sales.total_amount,
            sales.amount_paid,
            sales.balance_due,
            sales.payment_status,
            sales.customer_id,
            customers.name AS customer,
            customers.phone AS customer_phone,
            customers.store_credit_balance
         FROM sales
         LEFT JOIN customers ON customers.id = sales.customer_id
         WHERE ${where}
         ORDER BY sales.created_at ASC`,
        params
    );

    const items = result.rows.map((row) => ({
        ...row,
        total_amount: toMoney(row.total_amount),
        amount_paid: toMoney(row.amount_paid),
        balance_due: toMoney(row.balance_due),
        store_credit_balance: toMoney(row.store_credit_balance),
    }));
    const total_outstanding = toMoney(items.reduce((s, r) => s + r.balance_due, 0));
    return { items, total_outstanding, count: items.length };
};

export const getAllSaleDetailsService = async (tenantId) => {
    const result = await pool.query("SELECT * FROM saledetails WHERE tenant_id = $1", [tenantId]);
    return result.rows;
}

export const getSaleAttendantsService = async (tenant_id) => {
    if (!tenant_id) {
        return [];
    }
    // Staff/filter attendants for sales & purchases — tenant-scoped, exclude deleted + storefront customers.
    const result = await pool.query(
        `SELECT u.id, u.first_name, u.last_name, u.is_active, u.email
         FROM users u
         WHERE u.tenant_id = $1
           AND COALESCE(u.deleted, false) = false
           AND NOT EXISTS (
               SELECT 1
               FROM customer_profiles cp
               WHERE cp.user_id = u.id
                 AND cp.tenant_id = u.tenant_id
                 AND (cp.profile_type IS NULL OR lower(trim(cp.profile_type)) = 'customer')
           )
         ORDER BY u.first_name ASC, u.last_name ASC, u.email ASC`,
        [tenant_id]
    );
    return result.rows;
}