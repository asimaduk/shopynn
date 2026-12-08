import pool from "../config/db.js";
import { v4 as uuidv4 } from 'uuid';
import {
    createTransferService as createTransferCore,
} from "./transfer.js";
import { deleteS3Objects, keyHasPrefix, tenantImagePrefix } from "../util/s3Delete.js";
import { normalizeProductRow, slugifyProduct, toNum } from "../util/productNormalize.js";
import { defaultMinimumStockLevel } from "../util/reorderLevel.js";
import { normalizeReferenceCode } from "../constants/referenceCode.js";

const slugConflictError = () => {
    const err = new Error("Another product in your shop already uses this URL slug. Choose a different slug.");
    err.status = 409;
    return err;
};

const slugRequiredError = () => {
    const err = new Error("A URL slug is required. Use letters, numbers, and hyphens (e.g. voltic-water-1-5l).");
    err.status = 400;
    return err;
};

/**
 * Resolve a required, unique product slug for create/update.
 * When `explicit` is false and the base slug is taken, append a short unique suffix.
 */
async function resolveUniqueProductSlug({
    tenantId,
    slug,
    name,
    excludeId = null,
    explicit = false,
}) {
    let base = slugifyProduct(slug);
    const fromExplicit = Boolean(base);
    if (!base) base = slugifyProduct(name);
    if (!base) throw slugRequiredError();

    const taken = async (candidate) => {
        const params = [tenantId, candidate];
        let sql = `SELECT id FROM products WHERE tenant_id = $1 AND lower(slug) = lower($2)`;
        if (excludeId) {
            params.push(excludeId);
            sql += ` AND id <> $3`;
        }
        sql += ` LIMIT 1`;
        const { rows } = await pool.query(sql, params);
        return Boolean(rows[0]);
    };

    if (!(await taken(base))) return base;

    // Explicit user-provided slug must not be silently rewritten.
    if (explicit || fromExplicit) throw slugConflictError();

    for (let i = 2; i <= 50; i += 1) {
        const candidate = slugifyProduct(`${base}-${i}`);
        if (candidate && !(await taken(candidate))) return candidate;
    }
    const fallback = slugifyProduct(`${base}-${uuidv4().slice(0, 8)}`);
    if (!fallback || (await taken(fallback))) throw slugConflictError();
    return fallback;
}

export const getAllProductsCountService = async (user) => {
    const result = await pool.query(`SELECT COUNT(id) FROM products WHERE tenant_id = $1`, [user.tenant_id]);
    if(result.rowCount) return {count: result.rows[0].count}  
    return {count: 0}
}

const CATALOG_SOLD_COUNT_SQL = `(
            SELECT COALESCE(SUM(oi.quantity), 0)::float8
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
            WHERE oi.product_id = p.id
              AND oi.tenant_id = p.tenant_id
              AND oi.warehouse_id = inv.warehouse_id
              AND lower(coalesce(o.status, '')) <> 'cancelled'
        ) AS sold_count`;

export const getCatalogService = async (user, queryParams = {}) => {
    const warehouseId = queryParams.warehouse_id || queryParams.warehouseId;
    if (!warehouseId) throw new Error("warehouse_id is required.");

    const profile = await pool.query(
        `SELECT id FROM customer_profiles WHERE user_id = $1 AND tenant_id = $2 LIMIT 1`,
        [user.id, user.tenant_id]
    );
    if (!profile.rowCount) return [];

    const access = await pool.query(
        `SELECT 1
         FROM customer_store_access
         WHERE customer_profile_id = $1 AND tenant_id = $2 AND warehouse_id = $3
         LIMIT 1`,
        [profile.rows[0].id, user.tenant_id, warehouseId]
    );
    if (!access.rowCount) return [];

    const searchKey = String(queryParams.search || queryParams.q || queryParams.searchKey || "").trim();
    const params = [user.tenant_id, warehouseId];
    let where = `p.tenant_id = $1 AND inv.warehouse_id = $2 AND coalesce(inv.quantity_available, 0) > 0`;
    if (searchKey) {
        params.push(`%${searchKey}%`);
        where += ` AND (p.name ILIKE $3 OR p.sku ILIKE $3)`;
    }

    const result = await pool.query(
        `SELECT
            p.id, p.name, p.sku, p.unit_price, p.alt_price, p.actual_cost, p.thumbnail, p.slug,
            p.product_type, p.measurement_unit, p.allows_fractional_qty, p.min_order_qty, p.qty_step,
            p.installment_enabled, p.installment_min_initial_percent, p.installment_min_payment_amount,
            inv.quantity_available, inv.warehouse_id, w.name AS warehouse_name,
            ${CATALOG_SOLD_COUNT_SQL}
         FROM products p
         JOIN inventories inv ON inv.product_id = p.id AND inv.tenant_id = p.tenant_id
         LEFT JOIN warehouses w ON w.id = inv.warehouse_id
         WHERE ${where}
         ORDER BY p.updated_at DESC`,
        params
    );
    return result.rows.map(normalizeProductRow);
};

export const getCatalogProductByIdService = async (user, productId, queryParams = {}) => {
    const warehouseId = queryParams.warehouse_id || queryParams.warehouseId;
    if (!warehouseId) throw new Error("warehouse_id is required.");

    const profile = await pool.query(
        `SELECT id FROM customer_profiles WHERE user_id = $1 AND tenant_id = $2 LIMIT 1`,
        [user.id, user.tenant_id]
    );
    if (!profile.rowCount) return null;

    const access = await pool.query(
        `SELECT 1
         FROM customer_store_access
         WHERE customer_profile_id = $1 AND tenant_id = $2 AND warehouse_id = $3
         LIMIT 1`,
        [profile.rows[0].id, user.tenant_id, warehouseId]
    );
    if (!access.rowCount) return null;

    const result = await pool.query(
        `SELECT
            p.id, p.name, p.sku, p.unit_price, p.alt_price, p.actual_cost, p.thumbnail, p.slug,
            p.product_type, p.measurement_unit, p.allows_fractional_qty, p.min_order_qty, p.qty_step,
            p.description, p.picture1, p.picture2, p.picture3, p.picture4,
            p.installment_enabled, p.installment_min_initial_percent, p.installment_min_payment_amount,
            inv.quantity_available, inv.warehouse_id, w.name AS warehouse_name,
            ${CATALOG_SOLD_COUNT_SQL}
         FROM products p
         JOIN inventories inv ON inv.product_id = p.id AND inv.tenant_id = p.tenant_id
         LEFT JOIN warehouses w ON w.id = inv.warehouse_id
         WHERE p.tenant_id = $1
           AND p.id = $2
           AND inv.warehouse_id = $3
         LIMIT 1`,
        [user.tenant_id, productId, warehouseId]
    );

    const row = result.rows[0];
    return row ? normalizeProductRow(row) : null;
};

export const getProductsForExportService = async (user) => {
    const result = await pool.query(`
        SELECT 
            p.name,
            p.sku,
            p.unit_price,
            p.actual_cost,
            p.unit,
            COALESCE(SUM(inv.quantity_available), 0)::int AS inventory,
            p.reorder_quantity,
            p.alt_price
        FROM products p
        LEFT JOIN inventories inv ON inv.product_id = p.id AND inv.tenant_id = p.tenant_id
        WHERE p.tenant_id = $1
        GROUP BY p.id
        ORDER BY p.name ASC
    `, [user.tenant_id]);
    // pg numeric often arrives as "18.000" — coerce qty/money for a clean CSV.
    return result.rows.map((row) => ({
        name: row.name,
        sku: row.sku,
        unit: row.unit,
        unit_price: toNum(row.unit_price, { defaultValue: null }),
        alt_price: toNum(row.alt_price, { defaultValue: null }),
        actual_cost: toNum(row.actual_cost, { defaultValue: null }),
        inventory: toNum(row.inventory, { defaultValue: 0 }),
        reorder_quantity: toNum(row.reorder_quantity, { defaultValue: null }),
    }));
}

export const getAllProductsService = async (user, queryParams) => {
    queryParams = queryParams || {};

    // Paginate only when pageSize or page_size is a positive number; otherwise return all matching rows.
    const rawPageSize = queryParams.pageSize ?? queryParams.page_size;
    const pageSizeNum =
        rawPageSize != null && rawPageSize !== '' ? Number(rawPageSize) : NaN;
    const paginate = Number.isFinite(pageSizeNum) && pageSizeNum > 0;
    const page_size = paginate ? Math.floor(pageSizeNum) : 0;

    let page_number = 1;
    const rawPageNum = queryParams.pageNumber ?? queryParams.page_number;
    if (rawPageNum != null && rawPageNum !== '' && Number(rawPageNum) > 0) {
        page_number = Number(rawPageNum);
    }

    const limitOffsetClause = paginate
        ? `\n            LIMIT ${page_size} OFFSET ${(page_number - 1) * page_size}`
        : '';

    const params = [user.tenant_id];
    let filters = '';
    const search = queryParams.pageType === 'pos' ? queryParams.searchKey : queryParams.searchText;
    if (search) {
        params.push(`%${search}%`);
        filters += ` AND (p.name ILIKE $${params.length} OR p.sku ILIKE $${params.length})`;
    }
    if (queryParams.warehouse_id) {
        params.push(String(queryParams.warehouse_id));
        filters += ` AND inv.warehouse_id = $${params.length}`;
    }

    const excludeParents =
        queryParams.pageType === "pos" ||
        queryParams.exclude_parents === "1" ||
        queryParams.exclude_parents === "true" ||
        queryParams.excludeParents === "1" ||
        queryParams.excludeParents === "true";
    if (excludeParents) {
        filters += ` AND NOT EXISTS (
            SELECT 1 FROM products c
            WHERE c.parent_product_id = p.id AND c.tenant_id = p.tenant_id
        )`;
    }

    let query = "";

    if (queryParams.pageType === 'pos') {
        // console.log('for pos');
        
        query = `SELECT 
                p.id, 
                p.name, 
                p.sku, 
                p.unit_price,
                p.actual_cost,
                p.unit,
                p.alt_price, 
                p.bar_code,
                p.description, 
                p.categories, 
                array_remove(array_agg(DISTINCT c.name), NULL) AS category_names,
                p.slug,  
                p.thumbnail, 
                p.tags, 
                p.picture1, 
                p.reorder_quantity,
                p.is_active AS active,
                COALESCE(p.is_taxable, true) AS is_taxable,
                p.parent_product_id,
                p.variant_label,
                COALESCE(inv.quantity_available, 0) AS quantity_available, inv.minimum_stock_level,
                inv.id AS inventory_id,
                inv.warehouse_id,
		        COALESCE(wh.name, '') AS store_name,
                inv.expiration_date AS expiry_date
            FROM products p
            LEFT JOIN inventories inv ON inv.product_id = p.id
            LEFT JOIN warehouses wh ON inv.warehouse_id = wh.id
            LEFT JOIN categories c ON c.tenant_id = p.tenant_id AND c.id = ANY(p.categories)
            WHERE p.tenant_id = $1${filters}
            GROUP BY p.id, inv.id, wh.name, inv.expiration_date
            ORDER BY p.updated_at DESC${limitOffsetClause}
        `;
    } else {
        query = `SELECT 
                p.id, 
                p.name, 
                p.sku, 
                p.unit_price,
                p.actual_cost,
                p.unit,
                p.alt_price, 
                p.bar_code,
                p.description, 
                p.categories, 
                array_remove(array_agg(DISTINCT c.name), NULL) AS category_names,
                p.slug, 
                p.thumbnail, 
                p.tags, 
                p.picture1, 
                p.reorder_quantity,
                p.is_active AS active,
                COALESCE(p.is_taxable, true) AS is_taxable,
                p.parent_product_id,
                p.variant_label,
                COALESCE(inv.quantity_available, 0) AS quantity_available, inv.minimum_stock_level,
                inv.id AS inventory_id,
                inv.warehouse_id,
		        COALESCE(wh.name, '') AS store_name,
                inv.expiration_date AS expiry_date
            FROM products p
            LEFT JOIN inventories inv ON inv.product_id = p.id
            LEFT JOIN warehouses wh ON inv.warehouse_id = wh.id
            LEFT JOIN categories c ON c.tenant_id = p.tenant_id AND c.id = ANY(p.categories)
            WHERE p.tenant_id = $1${filters}
            GROUP BY p.id, inv.id, wh.name, inv.expiration_date
            ORDER BY p.updated_at DESC${limitOffsetClause};
        `;
    }

    // console.log('query prod',query);
    
    const result = await pool.query(query, params);
    if(result.rows) {
        const tmp = {};
        // console.log('rows.len',result.rows.length);
        
        result.rows.forEach(r=> {
            const qtyAvailable = toNum(r.quantity_available);
            const minStock = r.minimum_stock_level != null ? toNum(r.minimum_stock_level) : null;
            if(tmp[r.id]) {
                tmp[r.id].stores_quantities.push({
                    id: r.inventory_id,
                    name: r.store_name,
                    quantity_available: qtyAvailable,
                    minimum_stock_level: minStock,
                    warehouse_id: r.warehouse_id
                });
            }
            else if(r.store_name) {
                tmp[r.id] = {
                    ...r,
                    stores_quantities: [{
                        id: r.inventory_id,
                        name: r.store_name,
                        quantity_available: qtyAvailable,
                        minimum_stock_level: minStock,
                        warehouse_id: r.warehouse_id
                    }]
                }
            }
            else {
                tmp[r.id] = {
                    ...r,
                    stores_quantities: []
                }
            }
        })
        const data = Object.values(tmp);
        // console.log('data.len',data.length);
        
        const cleaned_data = data.map((d) => {
            delete d['store_name'];
            delete d['quantity_available'];
            delete d['minimum_stock_level'];
            delete d['warehouse_id'];
            d.inventory = (d.stores_quantities || []).reduce(
                (a, b) => toNum(a, { defaultValue: 0 }) + toNum(b?.quantity_available, { defaultValue: 0 }),
                0
            );
            return normalizeProductRow(d);
        });
        return cleaned_data;
    }

    return [];
}

export const getProductsByCategoryService = async (user, category_id, queryParams = {}) => {
    const pageSize = queryParams.pageSize && Number(queryParams.pageSize) > 0 ? Number(queryParams.pageSize) : 50;
    const pageNumber = queryParams.pageNumber && Number(queryParams.pageNumber) > 0 ? Number(queryParams.pageNumber) : 1;

    const searchText = queryParams.searchText ?? queryParams.search ?? queryParams.q;

    const params = [user.tenant_id, category_id];
    let where = "p.tenant_id = $1 AND $2 = ANY(p.categories)";
    let paramIndex = 3;

    if (searchText && String(searchText).trim()) {
        where += ` AND (p.name ILIKE $${paramIndex} OR p.sku ILIKE $${paramIndex})`;
        params.push(`%${String(searchText).trim()}%`);
        paramIndex += 1;
    }

    const query = `
        SELECT 
            p.id,
            p.name,
            p.sku,
            p.unit_price,
            p.actual_cost,
            p.unit,
            p.alt_price,
            p.bar_code,
            p.description,
            p.categories,
            array_remove(array_agg(DISTINCT c.name), NULL) AS category_names,
            p.slug,
            p.thumbnail,
            p.tags,
            p.picture1,
            p.reorder_quantity,
            p.is_active AS active,
            COALESCE(inv.quantity_available, 0) AS quantity_available, inv.minimum_stock_level,
            inv.id AS inventory_id,
            inv.warehouse_id,
            COALESCE(wh.name, '') AS store_name,
            inv.expiration_date AS expiry_date
        FROM products p
        LEFT JOIN inventories inv ON inv.product_id = p.id
        LEFT JOIN warehouses wh ON inv.warehouse_id = wh.id
        LEFT JOIN categories c ON c.tenant_id = p.tenant_id AND c.id = ANY(p.categories)
        WHERE ${where}
        GROUP BY p.id, inv.id, wh.name, inv.expiration_date
        ORDER BY p.updated_at DESC
        LIMIT ${pageSize}
        OFFSET ${(pageNumber - 1) * pageSize};
    `;

    const result = await pool.query(query, params);
    if (!result.rows) return [];

    const tmp = {};
    result.rows.forEach((r) => {
        if (tmp[r.id]) {
            tmp[r.id].stores_quantities.push({
                id: r.inventory_id,
                name: r.store_name,
                quantity_available: r.quantity_available,
                minimum_stock_level: r.minimum_stock_level,
                warehouse_id: r.warehouse_id,
            });
        } else if (r.store_name) {
            tmp[r.id] = {
                ...r,
                stores_quantities: [
                    {
                        id: r.inventory_id,
                        name: r.store_name,
                        quantity_available: r.quantity_available,
                        minimum_stock_level: r.minimum_stock_level,
                        warehouse_id: r.warehouse_id,
                    },
                ],
            };
        } else {
            tmp[r.id] = {
                ...r,
                stores_quantities: [],
            };
        }
    });

    const data = Object.values(tmp);
    const cleaned = data.map((d) => {
        delete d.store_name;
        delete d.quantity_available;
        delete d.minimum_stock_level;
        delete d.warehouse_id;
        d.inventory = (d.stores_quantities || []).reduce(
            (a, b) => toNum(a, { defaultValue: 0 }) + toNum(b?.quantity_available, { defaultValue: 0 }),
            0
        );
        return normalizeProductRow(d);
    });

    return cleaned;
}

export const getAllTransfersService = async (user, queryParams) => {
    const params = [user.tenant_id];
    let query = `
        SELECT
            trn.id,
            trn.notes,
            trn.number_of_items,
            trn.status,
            trn.sent_date,
            trn.received_date,
            trn.created_at,
            wh.name AS source,
            wh2.name AS destination,
            u.first_name,
            u.last_name,
            trim(concat_ws(' ', coalesce(u.first_name, ''), coalesce(u.last_name, ''))) AS attendant,
            ru.first_name AS receiver_first_name,
            ru.last_name AS receiver_last_name,
            trim(concat_ws(' ', coalesce(ru.first_name, ''), coalesce(ru.last_name, ''))) AS received_by
        FROM transfers trn
        LEFT JOIN warehouses wh ON trn.source_warehouse_id = wh.id
        LEFT JOIN warehouses wh2 ON trn.destination_warehouse_id = wh2.id
        LEFT JOIN users u ON trn.creator_id = u.id
        LEFT JOIN users ru ON trn.receiver_id = ru.id
        WHERE trn.tenant_id = $1
    `;

    if (queryParams && queryParams.startDate) {
        params.push(queryParams.startDate, queryParams.endDate);
        query += ` AND trn.created_at BETWEEN $2 AND $3`;
    }

    query += ' ORDER BY trn.created_at DESC';

    const result = await pool.query(query, params);
    return result.rows.map((row) => ({
        ...row,
        status_label:
            row.status === 'received' ? 'Received' : row.status === 'pending' ? 'Pending' : row.status,
    }));
};

export const getTransferByIdService = async (user, id) => {
    const result = await pool.query(
        `SELECT
            trn.id,
            trn.notes,
            trn.number_of_items,
            trn.status,
            trn.sent_date,
            trn.received_date,
            trn.created_at,
            trn.creator_id,
            trn.receiver_id,
            wh.name AS source,
            wh2.name AS destination,
            u.first_name,
            u.last_name,
            ru.first_name AS receiver_first_name,
            ru.last_name AS receiver_last_name
         FROM transfers trn
         LEFT JOIN warehouses wh ON trn.source_warehouse_id = wh.id
         LEFT JOIN warehouses wh2 ON trn.destination_warehouse_id = wh2.id
         LEFT JOIN users u ON trn.creator_id = u.id
         LEFT JOIN users ru ON trn.receiver_id = ru.id
         WHERE trn.tenant_id = $1
           AND trn.id = $2
         LIMIT 1`,
        [user.tenant_id, id]
    );

    if (!result.rowCount) return null;

    const transfer = result.rows[0];
    const lines = await pool.query(
        `SELECT
            tfd.id AS detail_id,
            tfd.product_id,
            tfd.quantity,
            tfd.quantity_received,
            pd.name
         FROM transferdetails tfd
         LEFT JOIN products pd ON tfd.product_id = pd.id
         WHERE tfd.transfer_id = $1
         ORDER BY pd.name ASC`,
        [id]
    );

    return {
        ...transfer,
        status_label:
            transfer.status === 'received'
                ? 'Received'
                : transfer.status === 'pending'
                  ? 'Pending'
                  : transfer.status,
        products: lines.rows,
    };
};

export const getProductVariantsService = async (tenantId, parentId) => {
    const result = await pool.query(
        `SELECT id, name, sku, unit_price, alt_price, variant_label, is_active, is_taxable, parent_product_id
         FROM products
         WHERE tenant_id = $1 AND parent_product_id = $2
         ORDER BY variant_label ASC NULLS LAST, name ASC`,
        [tenantId, parentId]
    );
    return result.rows.map(normalizeProductRow);
};

export const getProductByIdService = async (id) => {
    const productResult = await pool.query(
        `SELECT id, tenant_id, name, sku, unit_price, actual_cost, unit, bar_code, description, is_active,
                categories, slug, reorder_quantity, alt_price, tags,
                thumbnail, picture1, picture2, picture3, picture4,
                product_type, measurement_unit, allows_fractional_qty, min_order_qty, qty_step,
                COALESCE(is_taxable, true) AS is_taxable, parent_product_id, variant_label
         FROM products
         WHERE id = $1`,
        [id]
    );
    if (!productResult.rows[0]) return null;

    const product = productResult.rows[0];
    const variants = await getProductVariantsService(product.tenant_id, product.id);

    const invResult = await pool.query(
        `SELECT inv.id,
                inv.quantity_available,
                inv.minimum_stock_level,
                inv.warehouse_id,
                COALESCE(wh.name, '') AS store_name
         FROM inventories inv
         LEFT JOIN warehouses wh ON inv.warehouse_id = wh.id
         WHERE inv.product_id = $1`,
        [id]
    );

    const stores_quantities = invResult.rows.map((row) => ({
        id: row.id,
        name: row.store_name,
        quantity_available: toNum(row.quantity_available, { defaultValue: 0 }),
        minimum_stock_level:
            row.minimum_stock_level != null
                ? toNum(row.minimum_stock_level, { defaultValue: null })
                : null,
        warehouse_id: row.warehouse_id,
    }));

    const totalInventory = stores_quantities.reduce(
        (sum, s) => sum + toNum(s.quantity_available, { defaultValue: 0 }),
        0
    );

    return normalizeProductRow({
        ...product,
        inventory: totalInventory,
        stores_quantities,
        variants,
    });
}

export const getProductBySlugService = async (slug, tenantId) => {
    const result = await pool.query(
        `SELECT id, tenant_id, name, sku, unit_price, actual_cost, unit, inventory, bar_code, description, is_active,
                categories, slug, reorder_quantity, alt_price, tags,
                thumbnail, picture1, picture2, picture3, picture4,
                product_type, measurement_unit, allows_fractional_qty, min_order_qty, qty_step,
                COALESCE(is_taxable, true) AS is_taxable, parent_product_id, variant_label
         FROM products
         WHERE (slug = $1 OR id::text = $1) AND tenant_id = $2
         ORDER BY (slug = $1) DESC NULLS LAST
         LIMIT 1`,
        [slug, tenantId]
    );
    const row = result.rows[0];
    if (!row) return null;
    const variants = await getProductVariantsService(row.tenant_id, row.id);
    return normalizeProductRow({ ...row, variants });
}


const normalizeSku = (value) => {
    const s = String(value ?? "").trim();
    return s ? s : null;
};

const rethrowDuplicateProductConstraint = (error) => {
    if (error?.code === "23505") {
        const hay = String(error?.constraint || error?.detail || "");
        if (/sku/i.test(hay)) {
            const err = new Error("Another product in your shop already uses this SKU. Use a different SKU or leave it blank.");
            err.status = 409;
            throw err;
        }
        if (/slug/i.test(hay)) {
            throw slugConflictError();
        }
    }
    throw error;
};

export const createProductService = async (payload) => {
    console.log(' create product payload',payload);
    const {
        name,
        sku,
        unit_price,
        unit,
        tenant_id,
        alt_price,
        actual_cost,
        bar_code,
        slug,
        description,
        categories,
        creator_id,
        tags,
        warehouse_quantities,
        warehouse_id,
        opening_quantity,
        quantity,
        reorder_quantity,
        batch_number,
        serial_number,
        product_type,
        measurement_unit,
        allows_fractional_qty,
        min_order_qty,
        qty_step,
        installment_enabled,
        installment_min_initial_percent,
        installment_min_payment_amount,
        is_taxable,
        parent_product_id,
        variant_label,
    } = payload;
    const id = uuidv4();
    const normalizedMeasurementUnit = measurement_unit || unit || 'units';
    const normalizedProductType = product_type || 'standard';
    const normalizedAllowsFractionalQty = allows_fractional_qty === true;
    const minOrderQtyNumber = Number(min_order_qty);
    const qtyStepNumber = Number(qty_step);
    const normalizedMinOrderQty = Number.isFinite(minOrderQtyNumber) ? Math.max(1, minOrderQtyNumber) : 1;
    const normalizedQtyStep = Number.isFinite(qtyStepNumber) ? Math.max(1, qtyStepNumber) : 1;
    const explicitSlug = Boolean(slugifyProduct(slug));
    const normalizedSlug = await resolveUniqueProductSlug({
        tenantId: tenant_id,
        slug,
        name,
        explicit: explicitSlug,
    });
    const result = await pool.query(`
        INSERT INTO products (
            id, name, sku, unit_price, actual_cost, unit, tenant_id, alt_price, bar_code, slug,
            description, creator_id, tags, is_active, categories, reorder_quantity,
            product_type, measurement_unit, allows_fractional_qty, min_order_qty, qty_step,
            installment_enabled, installment_min_initial_percent, installment_min_payment_amount,
            is_taxable, parent_product_id, variant_label, created_at
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
            $11, $12, $13, $14, $15, $16,
            $17, $18, $19, $20, $21,
            $22, $23, $24, $25, $26, $27, $28
        ) RETURNING id`,
        [
            id, name, normalizeSku(sku), unit_price, actual_cost ?? null, normalizedMeasurementUnit, tenant_id, alt_price, bar_code, normalizedSlug,
            description, creator_id, tags, true, categories, reorder_quantity,
            normalizedProductType, normalizedMeasurementUnit, normalizedAllowsFractionalQty, normalizedMinOrderQty, normalizedQtyStep,
            installment_enabled === true,
            installment_min_initial_percent ?? null,
            installment_min_payment_amount ?? null,
            is_taxable !== false,
            parent_product_id || null,
            variant_label != null ? String(variant_label).slice(0, 120) : null,
            new Date()
        ]
    ).catch(rethrowDuplicateProductConstraint);

    // Opening stock: prefer explicit per-warehouse rows; otherwise seed the user's warehouse
    // so the product is sellable/adjustable without a purchase receive first.
    let qtyRows = Array.isArray(warehouse_quantities)
        ? warehouse_quantities.filter((row) => row && row.warehouse_id)
        : [];
    if (qtyRows.length === 0 && warehouse_id) {
        const opening = Number(opening_quantity ?? quantity ?? 0);
        qtyRows = [
            {
                warehouse_id,
                quantity: Number.isFinite(opening) ? Math.max(0, opening) : 0,
            },
        ];
    }
    for (const warehouse_quantity of qtyRows) {
        const whId = warehouse_quantity.warehouse_id;
        const qtyRaw = Number(warehouse_quantity.quantity ?? 0);
        const qty = Number.isFinite(qtyRaw) ? Math.max(0, qtyRaw) : 0;
        const inv_id = uuidv4();
        await pool.query(
            `
                INSERT INTO inventories (id, quantity_available, minimum_stock_level, product_id, warehouse_id, batch_number, serial_number, creator_id, tenant_id, created_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
            [
                inv_id,
                qty,
                Number(reorder_quantity) || 0,
                id,
                whId,
                batch_number,
                serial_number,
                creator_id,
                tenant_id,
                new Date(),
            ]
        );
        if (qty > 0) {
            await logOpeningStockMovement({
                product_id: id,
                warehouse_id: whId,
                quantity: qty,
                system_quantity: 0,
                tenant_id,
                creator_id,
            });
        }
    }

    const newProduct = result.rows[0];
    return newProduct;
}

async function resolveImportWarehouseId({
    tenant_id,
    store_code,
    store,
    warehouse_id,
    fallback_warehouse_id,
}) {
    const explicitId = String(warehouse_id || "").trim();
    if (explicitId) {
        const owned = await pool.query(
            `SELECT id FROM warehouses WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
            [explicitId, tenant_id]
        );
        if (!owned.rowCount) {
            const err = new Error("Store was not found in your shop.");
            err.status = 400;
            throw err;
        }
        return owned.rows[0].id;
    }

    const rawCode = String(store_code || store || "").trim();
    if (rawCode) {
        const normalized = normalizeReferenceCode(rawCode);
        if (normalized) {
            const byCode = await pool.query(
                `SELECT warehouse_id
                 FROM warehouse_reference_codes
                 WHERE tenant_id = $1
                   AND lower(reference_code) = lower($2)
                   AND coalesce(is_active, true) = true
                 LIMIT 1`,
                [tenant_id, normalized]
            );
            if (byCode.rowCount) return byCode.rows[0].warehouse_id;
        }

        const byName = await pool.query(
            `SELECT id
             FROM warehouses
             WHERE tenant_id = $1 AND lower(name) = lower($2)
             LIMIT 1`,
            [tenant_id, rawCode]
        );
        if (byName.rowCount) return byName.rows[0].id;

        // Also try raw lowercased code even if it failed pattern validation length-wise
        // (e.g. short internal labels) against reference_codes table.
        const byRawCode = await pool.query(
            `SELECT warehouse_id
             FROM warehouse_reference_codes
             WHERE tenant_id = $1
               AND lower(reference_code) = lower($2)
               AND coalesce(is_active, true) = true
             LIMIT 1`,
            [tenant_id, rawCode.toLowerCase()]
        );
        if (byRawCode.rowCount) return byRawCode.rows[0].warehouse_id;

        const err = new Error(
            `Unknown store "${rawCode}". Use a store reference code or exact store name from your shop.`
        );
        err.status = 400;
        throw err;
    }

    const fallback = String(fallback_warehouse_id || "").trim();
    if (!fallback) {
        const err = new Error("No store was provided for opening stock.");
        err.status = 400;
        throw err;
    }
    return fallback;
}

async function findProductBySkuService(tenant_id, sku) {
    const normalized = normalizeSku(sku);
    if (!normalized) return null;
    const result = await pool.query(
        `SELECT id, name, sku
         FROM products
         WHERE tenant_id = $1 AND lower(sku) = lower($2)
         LIMIT 1`,
        [tenant_id, normalized]
    );
    return result.rows[0] || null;
}

/**
 * Audit-only opening-stock movement (does not change inventory — caller already did).
 * Shows up in product transactions as type 2 / Opening.
 */
async function logOpeningStockMovement({
    product_id,
    warehouse_id,
    quantity,
    system_quantity = null,
    tenant_id,
    creator_id,
    db = pool,
}) {
    const qty = Number(quantity);
    if (!product_id || !warehouse_id || !tenant_id || !Number.isFinite(qty) || qty <= 0) {
        return null;
    }
    const now = new Date();
    const adjustmentId = uuidv4();
    const detailId = uuidv4();
    await db.query(
        `INSERT INTO adjustments (
            id, number_of_items, total_amount, reference_number, tenant_id, warehouse_id, notes, creator_id, created_at
         ) VALUES ($1, 1, 0, NULL, $2, $3, $4, $5, $6)`,
        [adjustmentId, tenant_id, warehouse_id, "Opening stock", creator_id || null, now]
    );
    await db.query(
        `INSERT INTO adjustmentdetails (
            id, adjustment_id, product_id, quantity, system_quantity, adjustment_type, category, comment, created_at
         ) VALUES ($1, $2, $3, $4, $5, 'addition', NULL, $6, $7)`,
        [detailId, adjustmentId, product_id, qty, system_quantity, "Opening stock", now]
    );
    return { adjustment_id: adjustmentId, detail_id: detailId };
}

/**
 * Add opening stock for an existing product at one warehouse.
 * Inserts an inventory row when missing; otherwise adds to quantity_available.
 */
export const addProductOpeningStockService = async ({
    product_id,
    warehouse_id,
    quantity,
    tenant_id,
    creator_id,
    reorder_quantity = 0,
}) => {
    const qtyRaw = Number(quantity);
    const qty = Number.isFinite(qtyRaw) ? Math.max(0, qtyRaw) : 0;
    if (!product_id || !warehouse_id || !tenant_id) {
        const err = new Error("product_id, warehouse_id, and tenant_id are required.");
        err.status = 400;
        throw err;
    }

    const existing = await pool.query(
        `SELECT id, quantity_available
         FROM inventories
         WHERE product_id = $1 AND warehouse_id = $2 AND tenant_id = $3
         LIMIT 1`,
        [product_id, warehouse_id, tenant_id]
    );

    if (existing.rowCount) {
        if (qty <= 0) {
            return {
                inventory_id: existing.rows[0].id,
                quantity_available: Number(existing.rows[0].quantity_available) || 0,
                added: 0,
            };
        }
        const systemQuantity = Number(existing.rows[0].quantity_available) || 0;
        const updated = await pool.query(
            `UPDATE inventories
             SET quantity_available = quantity_available + $1, updated_at = $2
             WHERE id = $3
             RETURNING id, quantity_available`,
            [qty, new Date(), existing.rows[0].id]
        );
        await logOpeningStockMovement({
            product_id,
            warehouse_id,
            quantity: qty,
            system_quantity: systemQuantity,
            tenant_id,
            creator_id,
        });
        return {
            inventory_id: updated.rows[0].id,
            quantity_available: Number(updated.rows[0].quantity_available) || 0,
            added: qty,
        };
    }

    if (qty <= 0) {
        return { inventory_id: null, quantity_available: 0, added: 0 };
    }

    const invId = uuidv4();
    const minLevel =
        Number(reorder_quantity) ||
        (await defaultMinimumStockLevel(pool, tenant_id, product_id)) ||
        0;
    await pool.query(
        `INSERT INTO inventories (
            id, quantity_available, minimum_stock_level, product_id, warehouse_id,
            creator_id, tenant_id, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
        [invId, qty, minLevel, product_id, warehouse_id, creator_id, tenant_id, new Date()]
    );
    await logOpeningStockMovement({
        product_id,
        warehouse_id,
        quantity: qty,
        system_quantity: 0,
        tenant_id,
        creator_id,
    });
    return { inventory_id: invId, quantity_available: qty, added: qty };
};

/**
 * Bulk-import one sheet row: create product if SKU is new, otherwise add opening stock
 * at the resolved store for the existing product.
 */
export const importProductRowService = async (payload) => {
    const tenant_id = payload.tenant_id;
    const creator_id = payload.creator_id;
    const openingQty = Number(payload.opening_quantity ?? payload.quantity ?? 0);
    const quantity = Number.isFinite(openingQty) ? Math.max(0, openingQty) : 0;

    const warehouseId = await resolveImportWarehouseId({
        tenant_id,
        store_code: payload.store_code ?? payload.StoreCode ?? payload.storeCode,
        store: payload.store ?? payload.Store ?? payload.warehouse_name,
        warehouse_id: payload.import_warehouse_id,
        fallback_warehouse_id: payload.warehouse_id,
    });

    const sku = normalizeSku(payload.sku);
    if (!sku) {
        const err = new Error("SKU is required for bulk import.");
        err.status = 400;
        throw err;
    }

    const existing = await findProductBySkuService(tenant_id, sku);
    if (existing) {
        const stock = await addProductOpeningStockService({
            product_id: existing.id,
            warehouse_id: warehouseId,
            quantity,
            tenant_id,
            creator_id,
            reorder_quantity: payload.reorder_quantity,
        });
        return {
            id: existing.id,
            sku: existing.sku,
            created: false,
            stock_added: stock.added,
            warehouse_id: warehouseId,
            message:
                stock.added > 0
                    ? "Opening stock added to existing product."
                    : "Product already exists; no stock change.",
        };
    }

    const created = await createProductService({
        ...payload,
        sku,
        warehouse_id: warehouseId,
        opening_quantity: quantity,
        warehouse_quantities: [{ warehouse_id: warehouseId, quantity }],
    });

    return {
        id: created.id,
        sku,
        created: true,
        stock_added: quantity,
        warehouse_id: warehouseId,
        message: "Product created with opening stock.",
    };
};

export const updateProductService = async (payload) => {
    const { id } = payload;
    if (!id) return null;
    if (Object.prototype.hasOwnProperty.call(payload, "min_order_qty")) {
        const n = Number(payload.min_order_qty);
        payload.min_order_qty = Number.isFinite(n) ? Math.max(1, n) : 1;
    }
    if (Object.prototype.hasOwnProperty.call(payload, "qty_step")) {
        const n = Number(payload.qty_step);
        payload.qty_step = Number.isFinite(n) ? Math.max(1, n) : 1;
    }
    if (Object.prototype.hasOwnProperty.call(payload, "sku")) {
        payload.sku = normalizeSku(payload.sku);
    }
    if (Object.prototype.hasOwnProperty.call(payload, "slug") || Object.prototype.hasOwnProperty.call(payload, "name")) {
        const current = (
            await pool.query(`SELECT tenant_id, slug, name FROM products WHERE id = $1`, [id])
        ).rows[0];
        if (!current) return null;
        const nextSlugRaw = Object.prototype.hasOwnProperty.call(payload, "slug")
            ? payload.slug
            : current.slug;
        const nextName = Object.prototype.hasOwnProperty.call(payload, "name")
            ? payload.name
            : current.name;
        payload.slug = await resolveUniqueProductSlug({
            tenantId: current.tenant_id,
            slug: nextSlugRaw,
            name: nextName,
            excludeId: id,
            explicit: Object.prototype.hasOwnProperty.call(payload, "slug"),
        });
    }

    const columns = [
        "name",
        "sku",
        "unit",
        "product_type",
        "measurement_unit",
        "allows_fractional_qty",
        "min_order_qty",
        "qty_step",
        "bar_code",
        "slug",
        "description",
        "categories",
        "reorder_quantity",
        "tags",
        "unit_price",
        "alt_price",
        "actual_cost",
        "installment_enabled",
        "installment_min_initial_percent",
        "installment_min_payment_amount",
        "is_taxable",
        "parent_product_id",
        "variant_label",
    ];

    const sets = [];
    const values = [];
    let param = 1;

    for (const col of columns) {
        if (Object.prototype.hasOwnProperty.call(payload, col)) {
            sets.push(`${col} = $${param++}`);
            values.push(payload[col]);
        }
    }

    if (sets.length === 0) {
        const existing = await pool.query(`SELECT id FROM products WHERE id = $1`, [id]);
        return existing.rows[0] || null;
    }

    const reorderChanging = Object.prototype.hasOwnProperty.call(payload, "reorder_quantity");
    const previous = reorderChanging
        ? (await pool.query(`SELECT reorder_quantity FROM products WHERE id = $1`, [id])).rows[0]
        : null;

    sets.push(`updated_at = $${param++}`);
    values.push(new Date());
    values.push(id);

    const result = await pool.query(
        `UPDATE products SET ${sets.join(", ")} WHERE id = $${param} RETURNING id`,
        values
    ).catch(rethrowDuplicateProductConstraint);

    if (reorderChanging && result.rows[0]) {
        // Stores still on the old product level (or the old built-in 0/10 defaults) follow the new one;
        // stores with their own level keep it.
        const next = Number(payload.reorder_quantity) || 0;
        const old = previous?.reorder_quantity == null ? null : Number(previous.reorder_quantity);
        await pool.query(
            `UPDATE inventories SET minimum_stock_level = $1, updated_at = NOW()
             WHERE product_id = $2
               AND (minimum_stock_level IS NULL
                    OR ($3::numeric IS NOT NULL AND minimum_stock_level = $3::numeric)
                    OR ($3::numeric IS NULL AND minimum_stock_level IN (0, 10)))`,
            [next, id, old]
        );
    }

    return result.rows[0];
}

export const toggleProductStatusService = async (payload) => {
    const { id, status } = payload;
    const result = await pool.query(`
        UPDATE products SET is_active=$1, updated_at=$2  WHERE id=$3 RETURNING id`,
        [status, new Date(), id]
    );

    return result.rows[0];
}

export const changeProductPriceService = async (payload) => {
    const { id, unit_price, alt_price } = payload;

    const currentResult = await pool.query(
        "SELECT id, unit_price, alt_price FROM products WHERE id = $1",
        [id]
    );
    if (!currentResult.rows[0]) {
        return null;
    }
    const before = currentResult.rows[0];

    const result = await pool.query(
        `UPDATE products
         SET unit_price = COALESCE($1, unit_price),
             alt_price = COALESCE($2, alt_price),
             updated_at = $3
         WHERE id = $4
         RETURNING id, unit_price, alt_price`,
        [unit_price ?? null, alt_price ?? null, new Date(), id]
    );

    const after = result.rows[0];
    return { before, after };
}

export const updateProductImagesService = async (payload) => {
    const { id, tenant_id, thumbnail, picture1, picture2, picture3, picture4 } = payload;
    if (!tenant_id) throw new Error("tenant_id is required.");

    const norm = (v) => {
        if (v === undefined || v === null || v === '') return null;
        const s = String(v).trim();
        return s || null;
    };

    const current = await pool.query(
        `SELECT thumbnail, picture1, picture2, picture3, picture4 FROM products WHERE id = $1 AND tenant_id = $2`,
        [id, tenant_id]
    );
    if (!current.rows?.[0]) return null;

    const row = current.rows[0];
    const oldKeys = [row.thumbnail, row.picture1, row.picture2, row.picture3, row.picture4]
        .map((k) => (k == null ? null : String(k).trim()))
        .filter(Boolean);

    const newThumb = norm(thumbnail);
    const newP1 = norm(picture1);
    const newP2 = norm(picture2);
    const newP3 = norm(picture3);
    const newP4 = norm(picture4);

    const newKeys = [newThumb, newP1, newP2, newP3, newP4].filter(Boolean);
    const ownPrefix = tenantImagePrefix(tenant_id);
    const oldKeySet = new Set(oldKeys);
    const foreign = newKeys.find((k) => !oldKeySet.has(k) && !keyHasPrefix(k, [ownPrefix]));
    if (foreign) {
        const err = new Error("Upload product images through Shopynn before attaching them.");
        err.status = 400;
        throw err;
    }
    const newKeySet = new Set(newKeys);
    const keysToDelete = oldKeys.filter((k) => !newKeySet.has(k));

    if (keysToDelete.length > 0) {
        await deleteS3Objects(keysToDelete, { allowedPrefixes: [ownPrefix] });
    }

    const result = await pool.query(
        `
        UPDATE products SET thumbnail=$1, picture1=$2, picture2=$3, picture3=$4, picture4=$5, updated_at=$6  WHERE id=$7 AND tenant_id=$8 RETURNING id`,
        [newThumb, newP1, newP2, newP3, newP4, new Date(), id, tenant_id]
    );

    return result.rows[0];
}

export const deleteProductService = async (id) => {
    const result = await pool.query(`
        UPDATE products SET is_active=$1, updated_at=$2  WHERE id=$3 RETURNING id`,
        [ false, new Date(), id]
    );

    return result.rows[0];
}

export const createTransferService = async (payload) => {
    const created = await createTransferCore(payload);
    return { status: 201, ...created };
};
