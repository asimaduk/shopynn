import pool from "../config/db.js";

const buildSaleDetailsWhere = (tenant_id, productSlug, startDate, endDate, productNameSearch, productId, q) => {
    const conditions = ["saledetails.tenant_id = $1"];
    const params = [tenant_id];
    let i = 2;

    if (productId) {
        conditions.push(`saledetails.product_id = $${i++}`);
        params.push(productId);
    }
    if (productSlug) {
        conditions.push(`products.slug = $${i++}`);
        params.push(productSlug);
    }
    if (startDate && endDate) {
        conditions.push(`saledetails.created_at::date >= $${i}::date AND saledetails.created_at::date <= $${i + 1}::date`);
        params.push(startDate, endDate);
        i += 2;
    }
    if (productNameSearch && String(productNameSearch).trim()) {
        conditions.push(`products.name ILIKE $${i++}`);
        params.push(`%${String(productNameSearch).trim()}%`);
    }
    if (q && String(q).trim()) {
        const term = `%${String(q).trim()}%`;
        conditions.push(
            `(products.name ILIKE $${i} OR sales.invoice_number ILIKE $${i} OR customers.name ILIKE $${i} OR users.first_name ILIKE $${i} OR users.last_name ILIKE $${i} OR CONCAT(users.first_name, ' ', users.last_name) ILIKE $${i})`
        );
        params.push(term);
        i += 1;
    }

    return { where: conditions.join(" AND "), params };
};

const buildPurchaseDetailsWhere = (tenant_id, productSlug, startDate, endDate, productNameSearch, productId, q) => {
    const conditions = ["purchasedetails.tenant_id = $1"];
    const params = [tenant_id];
    let i = 2;
    if (productId) {
        conditions.push(`purchasedetails.product_id = $${i++}`);
        params.push(productId);
    }

    if (productSlug) {
        conditions.push(`products.slug = $${i++}`);
        params.push(productSlug);
    }
    if (startDate && endDate) {
        conditions.push(`purchasedetails.created_at::date >= $${i}::date AND purchasedetails.created_at::date <= $${i + 1}::date`);
        params.push(startDate, endDate);
        i += 2;
    }
    if (productNameSearch && String(productNameSearch).trim()) {
        conditions.push(`products.name ILIKE $${i++}`);
        params.push(`%${String(productNameSearch).trim()}%`);
    }
    if (q && String(q).trim()) {
        const term = `%${String(q).trim()}%`;
        conditions.push(
            `(products.name ILIKE $${i} OR purchases.invoice_number ILIKE $${i} OR suppliers.name ILIKE $${i} OR users.first_name ILIKE $${i} OR users.last_name ILIKE $${i} OR CONCAT(users.first_name, ' ', users.last_name) ILIKE $${i})`
        );
        params.push(term);
        i += 1;
    }

    return { where: conditions.join(" AND "), params };
};

const saleDetailsSelect = `SELECT
    saledetails.id::text AS id,
    saledetails.sale_id::text AS sale_id,
    NULL::text AS purchase_id,
    saledetails.product_id::text AS product_id,
    saledetails.quantity::float AS quantity,
    saledetails.created_at,
    saledetails.unit_price::float AS unit_price,
    sales.invoice_number::text AS invoice_number,
    sales.customer_id::text AS customer_id,
    customers.name::text AS customer,
    NULL::text AS supplier,
    products.name::text AS name,
    products.thumbnail::text AS thumbnail,
    warehouses.name::text AS warehouse,
    users.first_name::text AS first_name,
    users.last_name::text AS last_name,
    NULL::text AS notes,
    0::int AS type
 FROM saledetails
 LEFT JOIN sales ON saledetails.sale_id = sales.id
 LEFT JOIN customers ON sales.customer_id = customers.id
 LEFT JOIN products ON saledetails.product_id = products.id
 LEFT JOIN warehouses ON saledetails.warehouse_id = warehouses.id
 LEFT JOIN users ON saledetails.creator_id = users.id`;

const purchaseDetailsSelect = `SELECT
    purchasedetails.id::text AS id,
    NULL::text AS sale_id,
    purchasedetails.purchase_id::text AS purchase_id,
    purchasedetails.product_id::text AS product_id,
    purchasedetails.quantity::float AS quantity,
    purchasedetails.created_at,
    purchasedetails.unit_price::float AS unit_price,
    purchases.invoice_number::text AS invoice_number,
    NULL::text AS customer_id,
    NULL::text AS customer,
    suppliers.name::text AS supplier,
    products.name::text AS name,
    products.thumbnail::text AS thumbnail,
    warehouses.name::text AS warehouse,
    users.first_name::text AS first_name,
    users.last_name::text AS last_name,
    NULL::text AS notes,
    1::int AS type
 FROM purchasedetails
 LEFT JOIN purchases ON purchasedetails.purchase_id = purchases.id
 LEFT JOIN suppliers ON purchases.supplier_id = suppliers.id
 LEFT JOIN products ON purchasedetails.product_id = products.id
 LEFT JOIN warehouses ON purchasedetails.warehouse_id = warehouses.id
 LEFT JOIN users ON purchasedetails.creator_id = users.id`;

const buildOpeningStockWhere = (tenant_id, productSlug, startDate, endDate, productNameSearch, productId, q) => {
    const conditions = [
        "a.tenant_id = $1",
        "ad.adjustment_type = 'addition'",
        "(ad.comment ILIKE 'Opening stock%' OR a.notes ILIKE 'Opening stock%')",
    ];
    const params = [tenant_id];
    let i = 2;

    if (productId) {
        conditions.push(`ad.product_id = $${i++}`);
        params.push(productId);
    }
    if (productSlug) {
        conditions.push(`products.slug = $${i++}`);
        params.push(productSlug);
    }
    if (startDate && endDate) {
        conditions.push(`ad.created_at::date >= $${i}::date AND ad.created_at::date <= $${i + 1}::date`);
        params.push(startDate, endDate);
        i += 2;
    }
    if (productNameSearch && String(productNameSearch).trim()) {
        conditions.push(`products.name ILIKE $${i++}`);
        params.push(`%${String(productNameSearch).trim()}%`);
    }
    if (q && String(q).trim()) {
        const term = `%${String(q).trim()}%`;
        conditions.push(
            `(products.name ILIKE $${i} OR COALESCE(a.reference_number, '') ILIKE $${i} OR users.first_name ILIKE $${i} OR users.last_name ILIKE $${i} OR CONCAT(users.first_name, ' ', users.last_name) ILIKE $${i})`
        );
        params.push(term);
        i += 1;
    }

    return { where: conditions.join(" AND "), params };
};

const openingStockSelect = `SELECT
    ad.id::text AS id,
    NULL::text AS sale_id,
    NULL::text AS purchase_id,
    ad.product_id::text AS product_id,
    ad.quantity::float AS quantity,
    ad.created_at,
    COALESCE(products.unit_price, 0)::float AS unit_price,
    COALESCE(a.reference_number, 'Opening')::text AS invoice_number,
    NULL::text AS customer_id,
    NULL::text AS customer,
    NULL::text AS supplier,
    products.name::text AS name,
    products.thumbnail::text AS thumbnail,
    warehouses.name::text AS warehouse,
    users.first_name::text AS first_name,
    users.last_name::text AS last_name,
    COALESCE(a.notes, 'Opening stock')::text AS notes,
    2::int AS type
 FROM adjustmentdetails ad
 JOIN adjustments a ON a.id = ad.adjustment_id
 LEFT JOIN products ON ad.product_id = products.id
 LEFT JOIN warehouses ON a.warehouse_id = warehouses.id
 LEFT JOIN users ON a.creator_id = users.id`;

/**
 * Product stock-movement lines (sales + purchases + opening stock).
 * Paginated: limit/offset/has_more. Summary covers the full filtered set.
 */
export const getAllTransactionsService = async (productSlug, startDate, endDate, tenant_id, requestQuery = {}) => {
    const productNameSearch = requestQuery?.name ?? null;
    const q = requestQuery?.search ?? requestQuery?.q ?? null;
    const productId = requestQuery?.product_id;
    const type = String(requestQuery.type || "all").toLowerCase();
    const includeSales = type === "all" || type === "sale";
    const includeStockIn = type === "all" || type === "stock_in";

    const forExport = String(requestQuery.export || "") === "1" || String(requestQuery.export || "") === "true";
    const maxLimit = forExport ? 5000 : 200;
    const limitRaw = parseInt(requestQuery.limit ?? (forExport ? "5000" : "20"), 10);
    const offsetRaw = parseInt(requestQuery.offset ?? "0", 10);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), maxLimit) : 20;
    const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? offsetRaw : 0;

    const unions = [];
    const allParams = [];
    let paramOffset = 0;

    const rebaseParams = (sql, params) => {
        let nextSql = sql;
        // Replace $n from the end so $1 does not clobber $10.
        for (let n = params.length; n >= 1; n--) {
            nextSql = nextSql.replace(new RegExp(`\\$${n}\\b`, "g"), `$${n + paramOffset}`);
        }
        allParams.push(...params);
        paramOffset += params.length;
        return nextSql;
    };

    if (includeSales) {
        const saleWhere = buildSaleDetailsWhere(tenant_id, productSlug, startDate, endDate, productNameSearch, productId, q);
        unions.push(`(${rebaseParams(`${saleDetailsSelect} WHERE ${saleWhere.where}`, saleWhere.params)})`);
    }
    if (includeStockIn) {
        const purchaseWhere = buildPurchaseDetailsWhere(
            tenant_id,
            productSlug,
            startDate,
            endDate,
            productNameSearch,
            productId,
            q
        );
        unions.push(`(${rebaseParams(`${purchaseDetailsSelect} WHERE ${purchaseWhere.where}`, purchaseWhere.params)})`);
        const openingWhere = buildOpeningStockWhere(
            tenant_id,
            productSlug,
            startDate,
            endDate,
            productNameSearch,
            productId,
            q
        );
        unions.push(`(${rebaseParams(`${openingStockSelect} WHERE ${openingWhere.where}`, openingWhere.params)})`);
    }

    if (unions.length === 0) {
        return {
            items: [],
            limit,
            offset,
            has_more: false,
            total: 0,
            summary: {
                sold_qty: 0,
                sold_amount: 0,
                purchased_qty: 0,
                purchased_amount: 0,
                line_count: 0,
            },
        };
    }

    const unionSql = unions.join(" UNION ALL ");
    const limitParam = paramOffset + 1;
    const offsetParam = paramOffset + 2;

    const [pageRes, aggRes] = await Promise.all([
        pool.query(
            `SELECT * FROM (${unionSql}) AS movement
             ORDER BY created_at DESC
             LIMIT $${limitParam} OFFSET $${offsetParam}`,
            [...allParams, limit, offset]
        ),
        pool.query(
            `SELECT
                COALESCE(COUNT(*), 0)::int AS line_count,
                COALESCE(SUM(quantity) FILTER (WHERE type = 0), 0)::float AS sold_qty,
                COALESCE(SUM(quantity * unit_price) FILTER (WHERE type = 0), 0)::float AS sold_amount,
                COALESCE(SUM(quantity) FILTER (WHERE type IN (1, 2)), 0)::float AS purchased_qty,
                COALESCE(SUM(quantity * unit_price) FILTER (WHERE type IN (1, 2)), 0)::float AS purchased_amount
             FROM (${unionSql}) AS movement`,
            allParams
        ),
    ]);

    const items = pageRes.rows || [];
    const agg = aggRes.rows[0] || {};
    const total = Number(agg.line_count) || 0;

    return {
        items,
        limit,
        offset,
        has_more: offset + items.length < total,
        total,
        summary: {
            sold_qty: Number(agg.sold_qty) || 0,
            sold_amount: Number(agg.sold_amount) || 0,
            purchased_qty: Number(agg.purchased_qty) || 0,
            purchased_amount: Number(agg.purchased_amount) || 0,
            line_count: total,
        },
    };
};

export const getTransactionByIdService = async (id) => {
    const result = await pool.query("SELECT id, amount, voucher, description, note, category, payment_method, expensed_by, expense_date, created_at FROM expenses where id = $1", [id]);
    return result.rows[0];
};
