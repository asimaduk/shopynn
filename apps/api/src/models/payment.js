import pool from "../config/db.js";
import { v4 as uuidv4 } from "uuid";
import { createNotificationService } from "./notification.js";
import { applyOrderPartialPayment } from "./orderInstallment.js";
import { maybeRecordSaleForOrder } from "./orderSale.js";
import { activatePendingSubscriptionService } from "./subscription.js";
import { createAuditLogService } from "./auditLog.js";
import {
    markQuotePaidService,
    finalizeMerchantCommissionForQuoteService,
    getOnboardingQuoteByIdService,
} from "./onboardingQuote.js";
import {
    createResidualCommissionForSubscriptionPaymentService,
    lockServingAgentOnFirstPaymentService,
    isMerchantActiveService,
} from "./merchant.js";
import { createManagerOverrideForCommissionService } from "./agentPayout.js";
import crypto from "crypto";

const buildTransactionRef = (paymentMethodType = "PAY") => {
    const method = String(paymentMethodType || "PAY").trim().toUpperCase();
    const methodCode = method
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 3)
        .padEnd(3, "X");
    const timePart = Date.now().toString(36).toUpperCase();
    const randPart = crypto.randomBytes(4).toString("hex").toUpperCase(); // 8 chars
    // Example: TX-CAR-MA6JYQ7G-9F3A1BCD (27 chars)
    return `TX-${methodCode}-${timePart}-${randPart}`;
};

const createUniqueTransactionRef = async (paymentMethodType) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const ref = buildTransactionRef(paymentMethodType);
        const exists = await pool.query(
            `SELECT 1 FROM payments WHERE transaction_ref = $1 LIMIT 1`,
            [ref]
        );
        if (exists.rowCount === 0) return ref;
    }
    // Last-resort fallback with UUID entropy.
    return `TX-${uuidv4().replace(/-/g, "").slice(0, 20).toUpperCase()}`;
};

/**
 * List payments history with optional filters: tenant_id (via user), startDate, endDate, status.
 */
export const getPaymentsHistoryService = async (user, requestQuery = {}) => {
    const conditions = ["p.tenant_id = $1"];
    const params = [user.tenant_id];
    let paramIndex = 2;

    if (requestQuery.startDate && requestQuery.endDate) {
        conditions.push(`p.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`);
        params.push(requestQuery.startDate, requestQuery.endDate);
        paramIndex += 2;
    }

    const status = requestQuery.status;
    if (status !== undefined && status !== null && status !== "") {
        conditions.push(`p.status = $${paramIndex}`);
        params.push(String(status).trim());
        paramIndex += 1;
    }

    const subscriptionId = requestQuery.subscription_id ?? requestQuery.subscriptionId;
    if (subscriptionId) {
        conditions.push(`p.subscription_id = $${paramIndex}`);
        params.push(subscriptionId);
        paramIndex += 1;
    }

    const customerId = requestQuery.customer_id ?? requestQuery.customerId;
    if (customerId) {
        conditions.push(`p.customer_id = $${paramIndex}`);
        params.push(customerId);
        paramIndex += 1;
    }

    const orderId = requestQuery.order_id ?? requestQuery.orderId;
    if (orderId) {
        conditions.push(`p.order_id = $${paramIndex}`);
        params.push(orderId);
        paramIndex += 1;
    }

    const orderOnlyRaw = requestQuery.order_only ?? requestQuery.orderOnly;
    const posOnlyRaw = requestQuery.pos_only ?? requestQuery.posOnly ?? requestQuery.payment_source;
    const method = requestQuery.method ?? requestQuery.payment_method_type ?? requestQuery.paymentMethodType;
    if (method) {
        conditions.push(`lower(coalesce(p.payment_method_type, '')) = $${paramIndex}`);
        params.push(String(method).trim().toLowerCase());
        paramIndex += 1;
    }

    const storeId = requestQuery.store_id ?? requestQuery.warehouse_id ?? requestQuery.warehouseId;
    if (storeId) {
        conditions.push(`COALESCE(o.warehouse_id, s.warehouse_id) = $${paramIndex}`);
        params.push(storeId);
        paramIndex += 1;
    }

    const markedBy = requestQuery.marked_by ?? requestQuery.creator_id ?? requestQuery.creatorId;
    if (markedBy) {
        conditions.push(`p.creator_id = $${paramIndex}`);
        params.push(markedBy);
        paramIndex += 1;
    }

    const customerSearch = requestQuery.customer ?? requestQuery.customer_name ?? requestQuery.customerName;
    if (customerSearch) {
        conditions.push(
            `(lower(coalesce(cu.first_name, '') || ' ' || coalesce(cu.last_name, '')) LIKE $${paramIndex}
              OR lower(coalesce(cu.email, '')) LIKE $${paramIndex}
              OR lower(coalesce(sc.name, '')) LIKE $${paramIndex})`
        );
        params.push(`%${String(customerSearch).trim().toLowerCase()}%`);
        paramIndex += 1;
    }

    const orderSearch = requestQuery.order ?? requestQuery.order_number ?? requestQuery.orderNumber;
    if (orderSearch) {
        conditions.push(`(lower(coalesce(o.order_number, '')) LIKE $${paramIndex} OR lower(coalesce(p.order_id, '')) LIKE $${paramIndex})`);
        params.push(`%${String(orderSearch).trim().toLowerCase()}%`);
        paramIndex += 1;
    }

    const saleSearch = requestQuery.sale ?? requestQuery.invoice ?? requestQuery.q ?? requestQuery.search;
    if (saleSearch) {
        conditions.push(
            `(lower(coalesce(s.invoice_number, '')) LIKE $${paramIndex}
              OR lower(coalesce(p.sale_id::text, '')) LIKE $${paramIndex}
              OR lower(coalesce(p.transaction_ref, '')) LIKE $${paramIndex}
              OR lower(coalesce(p.payment_number, '')) LIKE $${paramIndex})`
        );
        params.push(`%${String(saleSearch).trim().toLowerCase()}%`);
        paramIndex += 1;
    }

    const sortByRaw = String(requestQuery.sort_by ?? requestQuery.sortBy ?? "created_at").trim().toLowerCase();
    const sortDirRaw = String(requestQuery.sort_dir ?? requestQuery.sortDir ?? "desc").trim().toLowerCase();
    const sortDir = sortDirRaw === "asc" ? "ASC" : "DESC";
    const SORT_MAP = {
        created_at: "p.created_at",
        amount: "p.amount",
        status: "p.status",
        method: "p.payment_method_type",
    };
    const sortBy = SORT_MAP[sortByRaw] || SORT_MAP.created_at;

    const orderOnly = String(orderOnlyRaw || "").trim().toLowerCase();
    if (orderOnly === "true" || orderOnly === "1") {
        conditions.push(`p.order_id IS NOT NULL`);
    }

    const posOnly = String(posOnlyRaw || "").trim().toLowerCase();
    if (posOnly === "true" || posOnly === "1" || posOnly === "pos_sale") {
        conditions.push(`coalesce(p.payment_source, '') = 'pos_sale'`);
        // Default POS MoMo history to mobile money unless caller asks for another method
        if (!method) {
            conditions.push(`lower(coalesce(p.payment_method_type, '')) = 'mobile_money'`);
        }
    }

    const where = conditions.join(" AND ");
    const query = `
        SELECT p.id, p.amount, p.face_amount, p.fee_amount, p.subscription_id, p.customer_id, p.order_id, p.sale_id,
               p.payment_method_type, p.payment_number, p.transaction_ref, p.status, p.payment_source, p.created_at,
               o.order_number, o.warehouse_id, COALESCE(w.name, sw.name) AS warehouse_name,
               s.invoice_number AS sale_invoice_number, s.id AS sale_row_id,
               p.creator_id,
               u.first_name AS creator_first_name, u.last_name AS creator_last_name,
               cu.id AS customer_user_id, cu.first_name AS customer_first_name, cu.last_name AS customer_last_name, cu.email AS customer_email,
               sc.name AS sale_customer_name
        FROM payments p
        LEFT JOIN orders o ON p.order_id = o.id
        LEFT JOIN sales s ON p.sale_id = s.id
        LEFT JOIN warehouses w ON o.warehouse_id = w.id
        LEFT JOIN warehouses sw ON s.warehouse_id = sw.id
        LEFT JOIN users u ON p.creator_id = u.id
        LEFT JOIN customer_profiles cp ON o.customer_profile_id = cp.id
        LEFT JOIN users cu ON cp.user_id = cu.id
        LEFT JOIN customers sc ON s.customer_id = sc.id
        WHERE ${where}
        ORDER BY ${sortBy} ${sortDir}
        LIMIT 500
    `;
    const result = await pool.query(query, params);
    return result.rows;
};

/**
 * List payments for a tenant. Caller must ensure user.tenant_id === tenant_id for authorization.
 */
export const getPaymentsByTenantIdService = async (user, tenant_id, requestQuery = {}) => {
    return getPaymentsHistoryService({ tenant_id }, requestQuery);
};

export const getPaymentsByCustomerIdService = async (user, customer_id, requestQuery = {}) => {
    const params = [user.tenant_id, customer_id];
    let paramIndex = 3;
    let dateClause = "";
    let saleDateClause = "";
    let statusClause = "";

    if (requestQuery.startDate && requestQuery.endDate) {
        dateClause = ` AND p.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`;
        saleDateClause = ` AND sp.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`;
        params.push(requestQuery.startDate, requestQuery.endDate);
        paramIndex += 2;
    }

    const statusRaw = requestQuery.status;
    const status = statusRaw !== undefined && statusRaw !== null && String(statusRaw).trim() !== ""
        ? String(statusRaw).trim().toLowerCase()
        : "";
    if (status) {
        statusClause = ` AND lower(coalesce(p.status, '')) = $${paramIndex}`;
        params.push(status);
        paramIndex += 1;
    }

    // Include POS cash/credit collections (sale_payments). Skip rows already linked to a
    // payments record so MoMo gateway collections are not doubled.
    const includePosCollections =
        !status || status === "completed" || status === "success" || status === "paid";

    const posUnion = includePosCollections
        ? `
            UNION ALL
            SELECT sp.id,
                   sp.amount,
                   coalesce(sp.payment_method, 'cash') AS payment_method_type,
                   sp.payment_number,
                   coalesce(sp.payment_reference, s.invoice_number) AS transaction_ref,
                   'completed'::text AS status,
                   sp.created_at,
                   u.first_name AS creator_first_name,
                   u.last_name AS creator_last_name,
                   'pos_sale'::text AS source
            FROM sale_payments sp
            INNER JOIN sales s ON s.id = sp.sale_id AND s.tenant_id = sp.tenant_id
            LEFT JOIN users u ON sp.recorded_by = u.id
            WHERE sp.tenant_id = $1
              AND s.customer_id = $2
              AND sp.payments_id IS NULL
              ${saleDateClause}
        `
        : "";

    const query = `
        SELECT * FROM (
            SELECT p.id,
                   p.amount,
                   coalesce(p.payment_method_type, 'payment') AS payment_method_type,
                   p.payment_number,
                   p.transaction_ref,
                   coalesce(p.status, 'completed') AS status,
                   p.created_at,
                   u.first_name AS creator_first_name,
                   u.last_name AS creator_last_name,
                   'gateway'::text AS source
            FROM payments p
            LEFT JOIN users u ON p.creator_id = u.id
            WHERE p.tenant_id = $1 AND p.customer_id = $2
              ${dateClause}
              ${statusClause}
            ${posUnion}
        ) payments_union
        ORDER BY created_at DESC
    `;
    const result = await pool.query(query, params);
    return result.rows;
};

export const getPaymentByIdService = async (id, tenant_id) => {
    const result = await pool.query(
        `SELECT p.*, u.first_name AS creator_first_name, u.last_name AS creator_last_name,
                o.order_number, o.status AS order_status, o.payment_status AS order_payment_status,
                o.created_at AS ordered_at,
                o.warehouse_id, COALESCE(w.name, sw.name) AS warehouse_name,
                s.invoice_number AS sale_invoice_number, s.id AS sale_row_id,
                sc.name AS sale_customer_name,
                cu.id AS customer_user_id, cu.first_name AS customer_first_name, cu.last_name AS customer_last_name, cu.email AS customer_email
         FROM payments p
         LEFT JOIN users u ON p.creator_id = u.id
         LEFT JOIN orders o ON p.order_id = o.id
         LEFT JOIN sales s ON p.sale_id = s.id
         LEFT JOIN warehouses w ON o.warehouse_id = w.id
         LEFT JOIN warehouses sw ON s.warehouse_id = sw.id
         LEFT JOIN customers sc ON s.customer_id = sc.id
         LEFT JOIN customer_profiles cp ON o.customer_profile_id = cp.id
         LEFT JOIN users cu ON cp.user_id = cu.id
         WHERE p.id = $1 AND p.tenant_id = $2`,
        [id, tenant_id]
    );
    return result.rows[0];
};

export const logPaymentEventService = async ({
    payment_id,
    order_id = null,
    tenant_id,
    actor_user_id = null,
    event_type,
    note = null,
    metadata = null,
}) => {
    if (!payment_id || !tenant_id || !event_type) return null;
    const id = uuidv4();
    await pool.query(
        `INSERT INTO payment_events (id, payment_id, order_id, tenant_id, actor_user_id, event_type, note, metadata, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, now())`,
        [id, payment_id, order_id, tenant_id, actor_user_id, event_type, note, metadata ? JSON.stringify(metadata) : null]
    );
    return id;
};

export const getPaymentEventsService = async (paymentId, tenantId) => {
    const result = await pool.query(
        `SELECT pe.id, pe.payment_id, pe.order_id, pe.actor_user_id, pe.event_type, pe.note, pe.metadata, pe.created_at,
                u.first_name AS actor_first_name, u.last_name AS actor_last_name
         FROM payment_events pe
         LEFT JOIN users u ON pe.actor_user_id = u.id
         WHERE pe.payment_id = $1 AND pe.tenant_id = $2
         ORDER BY pe.created_at ASC`,
        [paymentId, tenantId]
    );
    return result.rows;
};

export const getPaymentReceiptService = async (paymentId, tenantId) => {
    const payment = await getPaymentByIdService(paymentId, tenantId);
    if (!payment) return null;
    const events = await getPaymentEventsService(paymentId, tenantId);
    return { ...payment, events };
};

export const createPaymentService = async (payload) => {
    const { amount, subscription_id, customer_id, order_id, tenant_id, creator_id, payment_method_type, transaction_ref, payment_number, status } = payload;
    const id = uuidv4();
    const computedTransactionRef = transaction_ref || (await createUniqueTransactionRef(payment_method_type));
    await pool.query(
        `INSERT INTO payments (id, amount, subscription_id, customer_id, order_id, tenant_id, creator_id, payment_method_type, payment_number, transaction_ref, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)`,
        [id, amount ?? 0, subscription_id || null, customer_id || null, order_id || null, tenant_id, creator_id, payment_method_type || null, payment_number || null, computedTransactionRef, status || "pending", new Date()]
    );
    await logPaymentEventService({
        payment_id: id,
        order_id: order_id || null,
        tenant_id,
        actor_user_id: creator_id || null,
        event_type: "payment_recorded",
        note: `Payment recorded with status ${status || "pending"}.`,
        metadata: { amount: amount ?? 0, payment_method_type: payment_method_type || null },
    });
    return getPaymentByIdService(id, tenant_id);
};

/** Create a pending payment and return id + reference for checkout flow. Reference is short for gateway (e.g. Paystack). */
export const createPendingPaymentForCheckoutService = async (payload) => {
    let {
        amount,
        subscription_id,
        customer_id,
        order_id,
        sale_id,
        tenant_id,
        creator_id,
        payment_method_type,
        quote_id,
        face_amount,
        fee_amount,
        payment_source,
        payment_number,
        fee_payer,
    } = payload;
    if (!subscription_id && !order_id && !sale_id && tenant_id && payment_source !== "pos_sale") {
        const tenantRow = await pool.query(
            "SELECT subscription_id FROM tenants WHERE id = $1",
            [tenant_id]
        );
        subscription_id = tenantRow.rows[0]?.subscription_id ?? null;
    }
    const id = uuidv4();
    const transaction_ref = await createUniqueTransactionRef(payment_method_type);
    const face =
        face_amount != null && Number.isFinite(Number(face_amount))
            ? Number(face_amount)
            : Number(amount) || 0;
    const fee =
        fee_amount != null && Number.isFinite(Number(fee_amount)) ? Number(fee_amount) : 0;
    const payer = String(fee_payer || "").trim().toLowerCase() === "shop" ? "shop" : "customer";
    await pool.query(
        `INSERT INTO payments (
            id, amount, subscription_id, customer_id, order_id, sale_id, tenant_id, creator_id,
            payment_method_type, payment_number, transaction_ref, status, quote_id,
            face_amount, fee_amount, payment_source, fee_payer, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18)`,
        [
            id,
            amount ?? 0,
            subscription_id || null,
            customer_id || null,
            order_id || null,
            sale_id || null,
            tenant_id,
            creator_id,
            payment_method_type || null,
            payment_number || null,
            transaction_ref,
            "pending",
            quote_id || null,
            face,
            fee,
            payment_source || null,
            payer,
            new Date(),
        ]
    );
    await logPaymentEventService({
        payment_id: id,
        order_id: order_id || null,
        tenant_id,
        actor_user_id: creator_id || null,
        event_type: "payment_initiated",
        note: `Payment initiated via ${payment_method_type || "unknown"}.`,
        metadata: {
            transaction_ref,
            amount: amount ?? 0,
            face_amount: face,
            fee_amount: fee,
            payment_method_type: payment_method_type || null,
            payment_source: payment_source || null,
            quote_id: quote_id || null,
            fee_payer: payer,
        },
    });
    return { id, transaction_ref, face_amount: face, fee_amount: fee, amount: Number(amount) || 0, fee_payer: payer };
};

/** Get payment by gateway transaction reference and tenant (for verify/submit-otp and webhook). */
export const getPaymentByTransactionRefService = async (transaction_ref, tenant_id) => {
    const result = await pool.query(
        `SELECT id, amount, face_amount, fee_amount, payment_source, tenant_id, transaction_ref, status,
                order_id, sale_id, subscription_id, quote_id, payment_method_type, payment_number
         FROM payments WHERE transaction_ref = $1 AND tenant_id = $2`,
        [transaction_ref, tenant_id]
    );
    return result.rows[0];
};

/** Webhook: resolve payment row by reference only (reference should be unique). */
export const getPaymentByTransactionRefGlobalService = async (transaction_ref) => {
    const result = await pool.query(
        `SELECT id, amount, face_amount, fee_amount, payment_source, tenant_id, transaction_ref, status,
                order_id, sale_id, subscription_id, quote_id, payment_method_type, payment_number
         FROM payments WHERE transaction_ref = $1 LIMIT 1`,
        [transaction_ref]
    );
    return result.rows[0];
};

export const amountsMatchOrderTotal = (paymentAmount, orderTotal) => {
    const a = Number(paymentAmount);
    const b = Number(orderTotal);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    return Math.abs(a - b) <= 0.02;
};

/** Face value credited to merchant settlements (falls back to amount for legacy rows). */
export const paymentFaceAmount = (payment) => {
    if (payment?.face_amount != null && Number.isFinite(Number(payment.face_amount))) {
        return Math.round(Number(payment.face_amount) * 100) / 100;
    }
    return Math.round((Number(payment?.amount) || 0) * 100) / 100;
};

/**
 * Find a recent POS MoMo payment that can be reused (success, unlinked) or resumed (pending).
 * Prevents orphaned double-charges when cashier cancels/re-sends.
 */
export const findOpenPosMomoPaymentService = async ({
    tenant_id,
    face_amount,
    phone,
}) => {
    const face = Math.round((Number(face_amount) || 0) * 100) / 100;
    if (!tenant_id || !(face > 0)) return null;
    const phoneDigits = String(phone || "").replace(/\D/g, "");

    const successRes = await pool.query(
        `SELECT id, transaction_ref, status, face_amount, fee_amount, amount, payment_number, created_at
         FROM payments
         WHERE tenant_id = $1
           AND coalesce(payment_source, '') = 'pos_sale'
           AND coalesce(payment_method_type, '') = 'mobile_money'
           AND sale_id IS NULL
           AND order_id IS NULL
           AND lower(coalesce(status, '')) = 'success'
           AND abs(coalesce(face_amount, amount) - $2) < 0.02
           AND created_at > now() - interval '24 hours'
           AND (
             $3 = ''
             OR regexp_replace(coalesce(payment_number, ''), '\\D', '', 'g') = $3
           )
         ORDER BY created_at DESC
         LIMIT 1`,
        [tenant_id, face, phoneDigits]
    );
    if (successRes.rows[0]) {
        return { ...successRes.rows[0], reuse_mode: "success" };
    }

    const pendingRes = await pool.query(
        `SELECT id, transaction_ref, status, face_amount, fee_amount, amount, payment_number, created_at
         FROM payments
         WHERE tenant_id = $1
           AND coalesce(payment_source, '') = 'pos_sale'
           AND coalesce(payment_method_type, '') = 'mobile_money'
           AND sale_id IS NULL
           AND order_id IS NULL
           AND lower(coalesce(status, '')) IN ('pending', 'otp', 'ongoing', 'send_otp')
           AND abs(coalesce(face_amount, amount) - $2) < 0.02
           AND created_at > now() - interval '45 minutes'
           AND (
             $3 = ''
             OR regexp_replace(coalesce(payment_number, ''), '\\D', '', 'g') = $3
           )
         ORDER BY created_at DESC
         LIMIT 1`,
        [tenant_id, face, phoneDigits]
    );
    if (pendingRes.rows[0]) {
        return { ...pendingRes.rows[0], reuse_mode: "pending" };
    }
    return null;
};

/**
 * Recent unlinked POS card checkout for this sale total.
 * Success can be reused; a pending row returns the same Paystack link.
 */
export const findOpenPosCardPaymentService = async ({ tenant_id, face_amount }) => {
    const face = Math.round((Number(face_amount) || 0) * 100) / 100;
    if (!tenant_id || !(face > 0)) return null;

    const checkoutUrlSql = `(
        SELECT pe.metadata->>'checkout_url'
        FROM payment_events pe
        WHERE pe.payment_id = payments.id
          AND pe.event_type = 'checkout_link_created'
          AND coalesce(pe.metadata->>'checkout_url', '') <> ''
        ORDER BY pe.created_at DESC
        LIMIT 1
    )`;

    const successRes = await pool.query(
        `SELECT id, transaction_ref, status, face_amount, fee_amount, amount, created_at,
                ${checkoutUrlSql} AS checkout_url
         FROM payments
         WHERE tenant_id = $1
           AND coalesce(payment_source, '') = 'pos_sale'
           AND coalesce(payment_method_type, '') = 'card'
           AND sale_id IS NULL
           AND order_id IS NULL
           AND lower(coalesce(status, '')) = 'success'
           AND abs(coalesce(face_amount, amount) - $2) < 0.02
           AND created_at > now() - interval '24 hours'
         ORDER BY created_at DESC
         LIMIT 1`,
        [tenant_id, face]
    );
    if (successRes.rows[0]) {
        return { ...successRes.rows[0], reuse_mode: "success" };
    }

    const pendingRes = await pool.query(
        `SELECT id, transaction_ref, status, face_amount, fee_amount, amount, created_at,
                ${checkoutUrlSql} AS checkout_url
         FROM payments
         WHERE tenant_id = $1
           AND coalesce(payment_source, '') = 'pos_sale'
           AND coalesce(payment_method_type, '') = 'card'
           AND sale_id IS NULL
           AND order_id IS NULL
           AND lower(coalesce(status, '')) IN ('pending', 'ongoing')
           AND abs(coalesce(face_amount, amount) - $2) < 0.02
           AND created_at > now() - interval '45 minutes'
         ORDER BY created_at DESC
         LIMIT 1`,
        [tenant_id, face]
    );
    if (pendingRes.rows[0]) {
        return { ...pendingRes.rows[0], reuse_mode: "pending" };
    }
    return null;
};

export const recordCheckoutUrlService = async ({
    payment_id,
    tenant_id,
    actor_user_id,
    checkout_url,
    transaction_ref,
}) => {
    if (!payment_id || !tenant_id || !checkout_url) return null;
    return logPaymentEventService({
        payment_id,
        tenant_id,
        actor_user_id: actor_user_id || null,
        event_type: "checkout_link_created",
        note: "Paystack checkout link created for the till.",
        metadata: { checkout_url, transaction_ref: transaction_ref || null },
    });
};

/**
 * Attach / refresh a POS cart snapshot on an unlinked POS MoMo payment so the cashier
 * can serve other customers and resume later.
 */
export const parkPosMomoPaymentService = async ({
    tenant_id,
    transaction_ref,
    cart_snapshot,
    actor_user_id,
}) => {
    if (!tenant_id || !transaction_ref) {
        const err = new Error("reference is required.");
        err.status = 400;
        throw err;
    }
    if (!cart_snapshot || typeof cart_snapshot !== "object" || Array.isArray(cart_snapshot)) {
        const err = new Error("cart_snapshot object is required.");
        err.status = 400;
        throw err;
    }
    const products = Array.isArray(cart_snapshot.products)
        ? cart_snapshot.products
        : Array.isArray(cart_snapshot.currentOrder)
          ? cart_snapshot.currentOrder
          : null;
    if (!products || products.length === 0) {
        const err = new Error("cart_snapshot must include products.");
        err.status = 400;
        throw err;
    }

    const payRes = await pool.query(
        `SELECT id, status, sale_id, payment_source, payment_method_type, face_amount, amount,
                fee_amount, payment_number, transaction_ref, created_at
         FROM payments
         WHERE transaction_ref = $1 AND tenant_id = $2`,
        [transaction_ref, tenant_id]
    );
    const payment = payRes.rows[0];
    if (!payment) {
        const err = new Error("Payment not found.");
        err.status = 404;
        throw err;
    }
    if (payment.sale_id) {
        const err = new Error("Payment is already linked to a sale.");
        err.status = 400;
        err.code = "PAYMENT_ALREADY_LINKED";
        throw err;
    }
    if (String(payment.payment_source || "") !== "pos_sale") {
        const err = new Error("Only POS MoMo payments can be parked.");
        err.status = 400;
        throw err;
    }

    const snapshot = {
        ...cart_snapshot,
        products,
        parked_at: new Date().toISOString(),
        parked_by_user_id: actor_user_id || null,
    };

    const upd = await pool.query(
        `UPDATE payments
         SET pos_cart_snapshot = $1::jsonb, updated_at = now()
         WHERE id = $2
         RETURNING id, transaction_ref, status, face_amount, fee_amount, amount, payment_number,
                   created_at, pos_cart_snapshot`,
        [JSON.stringify(snapshot), payment.id]
    );

    await logPaymentEventService({
        payment_id: payment.id,
        order_id: null,
        tenant_id,
        actor_user_id: actor_user_id || null,
        event_type: "pos_payment_parked",
        note: "POS MoMo payment parked with cart snapshot.",
        metadata: { transaction_ref, product_count: products.length },
    });

    return upd.rows[0];
};

/** Unlinked POS MoMo payments for the pending-payments screen (open or abandoned history). */
export const listUnlinkedPosMomoPaymentsService = async (user, requestQuery = {}) => {
    const tenant_id = user?.tenant_id;
    if (!tenant_id) return [];

    const status = requestQuery.status;
    const st =
        status !== undefined && status !== null && String(status).trim() !== ""
            ? String(status).trim().toLowerCase()
            : "";

    const conditions = [
        "p.tenant_id = $1",
        "coalesce(p.payment_source, '') = 'pos_sale'",
        "coalesce(p.payment_method_type, '') = 'mobile_money'",
        "p.sale_id IS NULL",
        "p.order_id IS NULL",
    ];
    const params = [tenant_id];
    let paramIndex = 2;

    if (st === "abandoned") {
        conditions.push("lower(coalesce(p.status, '')) = 'abandoned'");
        conditions.push("p.updated_at > now() - interval '30 days'");
    } else {
        conditions.push("p.pos_cart_snapshot IS NOT NULL");
        conditions.push("p.created_at > now() - interval '48 hours'");
        conditions.push(
            "lower(coalesce(p.status, '')) NOT IN ('abandoned', 'failed', 'reversed', 'cancelled')"
        );
        if (st === "pending") {
            conditions.push(
                `lower(coalesce(p.status, '')) IN ('pending', 'otp', 'ongoing', 'send_otp')`
            );
        } else if (st === "success" || st === "paid") {
            conditions.push(`lower(coalesce(p.status, '')) IN ('success', 'paid', 'completed')`);
        } else if (st) {
            conditions.push(`lower(coalesce(p.status, '')) = $${paramIndex}`);
            params.push(st);
            paramIndex += 1;
        }
    }

    const where = conditions.join(" AND ");
    const result = await pool.query(
        `SELECT p.id, p.amount, p.face_amount, p.fee_amount, p.payment_number, p.transaction_ref,
                p.status, p.created_at, p.updated_at, p.pos_cart_snapshot, p.creator_id,
                u.first_name AS creator_first_name, u.last_name AS creator_last_name,
                aband.actor_user_id AS abandoned_by_user_id,
                aband.created_at AS abandoned_at,
                aband.first_name AS abandoned_by_first_name,
                aband.last_name AS abandoned_by_last_name
         FROM payments p
         LEFT JOIN users u ON p.creator_id = u.id
         LEFT JOIN LATERAL (
            SELECT pe.actor_user_id, pe.created_at, au.first_name, au.last_name
            FROM payment_events pe
            LEFT JOIN users au ON pe.actor_user_id = au.id
            WHERE pe.payment_id = p.id AND pe.event_type = 'payment_abandoned'
            ORDER BY pe.created_at DESC
            LIMIT 1
         ) aband ON true
         WHERE ${where}
         ORDER BY COALESCE(p.updated_at, p.created_at) DESC
         LIMIT 200`,
        params
    );
    return result.rows;
};

/** Mark a pending POS MoMo payment abandoned so a new charge can be started.
 * Verifies with the payment gateway first — refuses if the customer already paid.
 */
export const abandonPosMomoPaymentService = async ({ tenant_id, transaction_ref, actor_user_id }) => {
    const pre = await pool.query(
        `SELECT id, status, sale_id
         FROM payments
         WHERE transaction_ref = $1 AND tenant_id = $2
         LIMIT 1`,
        [transaction_ref, tenant_id]
    );
    const existing = pre.rows[0];
    if (!existing) {
        const err = new Error("Payment not found.");
        err.status = 404;
        throw err;
    }
    if (existing.sale_id) {
        const err = new Error("Payment is already linked to a sale.");
        err.status = 400;
        err.code = "PAYMENT_ALREADY_LINKED";
        throw err;
    }
    const localSt = String(existing.status || "").toLowerCase();
    if (localSt === "success" || localSt === "paid" || localSt === "completed") {
        const err = new Error(
            "This payment already succeeded. Complete the sale with this reference — do not start another."
        );
        err.status = 400;
        err.code = "PAYMENT_ALREADY_SUCCESS";
        throw err;
    }

    // Live check with Paystack so we do not abandon after the customer already paid.
    let gatewayStatus = null;
    try {
        const { verifyTransaction } = await import("../services/paymentGateway.js");
        const gateway = await verifyTransaction(transaction_ref);
        gatewayStatus = String(gateway?.status || "").toLowerCase();
    } catch {
        const err = new Error(
            "Could not confirm payment status with Paystack. Tap Check status, then try again."
        );
        err.status = 409;
        err.code = "GATEWAY_VERIFY_FAILED";
        throw err;
    }
    if (["success", "paid", "completed"].includes(gatewayStatus)) {
        await updatePaymentStatusByTransactionRefService(transaction_ref, "success");
        const err = new Error(
            "This payment already succeeded. Complete the sale — do not start another."
        );
        err.status = 400;
        err.code = "PAYMENT_ALREADY_SUCCESS";
        throw err;
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const payRes = await client.query(
            `SELECT id, status, sale_id, payment_source
             FROM payments
             WHERE transaction_ref = $1 AND tenant_id = $2
             FOR UPDATE`,
            [transaction_ref, tenant_id]
        );
        const payment = payRes.rows[0];
        if (!payment) {
            const err = new Error("Payment not found.");
            err.status = 404;
            throw err;
        }
        if (payment.sale_id) {
            const err = new Error("Payment is already linked to a sale.");
            err.status = 400;
            err.code = "PAYMENT_ALREADY_LINKED";
            throw err;
        }
        const st = String(payment.status || "").toLowerCase();
        if (st === "success" || st === "paid" || st === "completed") {
            const err = new Error(
                "This payment already succeeded. Complete the sale with this reference — do not start another."
            );
            err.status = 400;
            err.code = "PAYMENT_ALREADY_SUCCESS";
            throw err;
        }
        await client.query(
            `UPDATE payments SET status = 'abandoned', updated_at = now() WHERE id = $1`,
            [payment.id]
        );
        await client.query("COMMIT");
        await logPaymentEventService({
            payment_id: payment.id,
            order_id: null,
            tenant_id,
            actor_user_id: actor_user_id || null,
            event_type: "payment_abandoned",
            note: "POS MoMo payment abandoned after gateway status check (not paid).",
            metadata: { transaction_ref, gateway_status: gatewayStatus },
        });
        return { transaction_ref, status: "abandoned", gateway_status: gatewayStatus };
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch {
            /* ignore */
        }
        throw error;
    } finally {
        client.release();
    }
};

/**
 * Attach a successful POS MoMo payment to a newly created sale.
 */
export const linkPosPaymentToSaleService = async ({
    client,
    transaction_ref,
    sale_id,
    tenant_id,
    expected_face_amount,
    payment_number,
}) => {
    const db = client || pool;
    const payRes = await db.query(
        `SELECT id, amount, face_amount, fee_amount, status, sale_id, payment_source, tenant_id
         FROM payments WHERE transaction_ref = $1 AND tenant_id = $2 FOR UPDATE`,
        [transaction_ref, tenant_id]
    );
    const payment = payRes.rows[0];
    if (!payment) {
        const err = new Error("Payment not found for this reference.");
        err.status = 400;
        err.code = "PAYMENT_NOT_FOUND";
        throw err;
    }
    if (String(payment.status || "").toLowerCase() !== "success") {
        const err = new Error("Payment is not confirmed yet. Wait for the customer to pay and try again.");
        err.status = 400;
        err.code = "PAYMENT_NOT_SUCCESS";
        throw err;
    }
    if (payment.sale_id && payment.sale_id !== sale_id) {
        const err = new Error("This payment is already linked to another sale.");
        err.status = 400;
        err.code = "PAYMENT_ALREADY_LINKED";
        throw err;
    }
    const face = paymentFaceAmount(payment);
    if (!amountsMatchOrderTotal(face, expected_face_amount)) {
        const err = new Error(
            `Payment amount mismatch: expected sale ${Number(expected_face_amount).toFixed(2)}, payment face ${face.toFixed(2)}.`
        );
        err.status = 400;
        err.code = "PAYMENT_FACE_MISMATCH";
        throw err;
    }
    await db.query(
        `UPDATE payments
         SET sale_id = $1,
             payment_number = COALESCE($2, payment_number),
             payment_source = COALESCE(payment_source, 'pos_sale'),
             pos_cart_snapshot = NULL,
             updated_at = now()
         WHERE id = $3`,
        [sale_id, payment_number || null, payment.id]
    );
    return payment;
};

/**
 * After gateway reports success for a subscription (non-order) payment: activate pending tenant plan.
 * Idempotent when subscription is already active.
 */
export const syncSubscriptionPaymentAfterSuccess = async (transaction_ref, tenant_id = null) => {
    const paymentColumns = `p.id, p.order_id, p.sale_id, p.payment_source, p.subscription_id, p.tenant_id,
                      p.amount, p.face_amount, p.quote_id, p.creator_id, t.subscription_id AS tenant_subscription_id`;
    const paymentRes = tenant_id
        ? await pool.query(
              `SELECT ${paymentColumns}
               FROM payments p
               LEFT JOIN tenants t ON t.id = p.tenant_id
               WHERE p.transaction_ref = $1 AND p.tenant_id = $2
               LIMIT 1`,
              [transaction_ref, tenant_id]
          )
        : await pool.query(
              `SELECT ${paymentColumns}
               FROM payments p
               LEFT JOIN tenants t ON t.id = p.tenant_id
               WHERE p.transaction_ref = $1
               LIMIT 1`,
              [transaction_ref]
          );
    const payment = paymentRes.rows[0];
    if (!payment?.tenant_id) return null;
    if (payment.order_id || payment.sale_id) return null;
    if (String(payment.payment_source || "").toLowerCase() === "pos_sale") return null;

    const subscriptionId = payment.subscription_id || payment.tenant_subscription_id;
    if (!subscriptionId) return null;

    const subRes = await pool.query("SELECT id, name, status, amount, features FROM subscriptions WHERE id = $1", [subscriptionId]);
    const sub = subRes.rows[0];
    if (!sub) return null;
    let upgradedFrom = null;
    try {
        const meta = typeof sub.features === "string" ? JSON.parse(sub.features) : sub.features;
        upgradedFrom = meta?.upgraded_from_subscription_id ?? null;
    } catch {
        upgradedFrom = null;
    }
    const ownedByTenant =
        subscriptionId === payment.tenant_subscription_id ||
        (upgradedFrom && upgradedFrom === payment.tenant_subscription_id);
    if (!ownedByTenant) {
        console.warn("[payments] Ignoring subscription payment for a plan the shop doesn't own", payment.id);
        return null;
    }
    // Quote checkouts are priced server-side by the agent; direct plan payments must cover the plan price.
    const paid = Number(payment.face_amount ?? payment.amount) || 0;
    if (!payment.quote_id && paid + 0.005 < (Number(sub.amount) || 0)) {
        console.warn("[payments] Subscription payment below plan price", payment.id, paid, sub.amount);
        return null;
    }

    const activated = await activatePendingSubscriptionService(subscriptionId, payment.tenant_id);

    if (String(sub.status || "").toLowerCase() === "pending") {
        try {
            await createAuditLogService({
                user_id: payment.creator_id || null,
                tenant_id: payment.tenant_id,
                action: upgradedFrom ? "PLAN_UPGRADE" : "PLAN_ACTIVATE",
                entity_type: "subscription",
                entity_id: subscriptionId,
                details: JSON.stringify({
                    plan: sub.name ?? null,
                    amount_paid: paid,
                    upgrade_bonus_days: activated?.upgrade_bonus_days ?? 0,
                    transaction_ref,
                }),
                ip_address: null,
            });
        } catch (err) {
            console.error("Plan audit log failed:", err?.message || err);
        }
    }

    // Renewals / non-quote subscription payments → residual to serving agent.
    // Quote checkouts already include residual in the acquisition commission row.
    if (!payment.quote_id) {
        try {
            await createResidualCommissionForSubscriptionPaymentService({
                tenantId: payment.tenant_id,
                paymentId: payment.id,
                subscriptionId,
                amountGhs: payment.amount,
            });
        } catch (err) {
            console.error("Residual commission create failed:", err?.message || err);
        }
    }

    await logPaymentEventService({
        payment_id: payment.id,
        order_id: null,
        tenant_id: payment.tenant_id,
        actor_user_id: null,
        event_type: "subscription_activated",
        note: activated?.upgrade_bonus_days
            ? `Subscription activated with ${activated.upgrade_bonus_days} bonus day(s) from plan upgrade credit.`
            : "Subscription activated after successful payment.",
        metadata: {
            transaction_ref,
            subscription_id: subscriptionId,
            upgrade_bonus_days: activated?.upgrade_bonus_days ?? 0,
        },
    });
    return activated;
};

/**
 * Onboarding quote checkout: mark quote paid and create merchant commission rows.
 */
export const syncOnboardingQuotePaymentAfterSuccess = async (transaction_ref, tenant_id = null) => {
    const paymentRes = tenant_id
        ? await pool.query(
              `SELECT p.id, p.quote_id, p.tenant_id FROM payments p
               WHERE p.transaction_ref = $1 AND p.tenant_id = $2 AND p.quote_id IS NOT NULL LIMIT 1`,
              [transaction_ref, tenant_id]
          )
        : await pool.query(
              `SELECT p.id, p.quote_id, p.tenant_id FROM payments p
               WHERE p.transaction_ref = $1 AND p.quote_id IS NOT NULL LIMIT 1`,
              [transaction_ref]
          );
    const payment = paymentRes.rows[0];
    if (!payment?.quote_id) return null;

    const quote = await getOnboardingQuoteByIdService(payment.quote_id);
    if (!quote || quote.status === "paid") {
        if (quote?.status === "paid") return quote;
        return null;
    }

    await markQuotePaidService(payment.quote_id);

    // Credit the agent who raised the quote; if they have since been deactivated, the shop's
    // current agent (their manager after hand-over). Inactive agents earn nothing.
    let creditedMerchantId = null;
    if (quote.merchant_id && (await isMerchantActiveService(quote.merchant_id))) {
        creditedMerchantId = quote.merchant_id;
    } else {
        const t = await pool.query(
            `SELECT COALESCE(serving_merchant_id, onboarded_by_merchant_id) AS agent_id FROM tenants WHERE id = $1`,
            [quote.tenant_id]
        );
        const fallback = t.rows[0]?.agent_id;
        if (fallback && (await isMerchantActiveService(fallback))) creditedMerchantId = fallback;
    }
    if (creditedMerchantId) {
        const commission = await finalizeMerchantCommissionForQuoteService(
            payment.quote_id,
            creditedMerchantId,
            quote.tenant_id,
            quote.subscription_id
        );
        if (commission?.id) await createManagerOverrideForCommissionService(commission.id);
        await lockServingAgentOnFirstPaymentService(quote.tenant_id, creditedMerchantId);
    }

    return quote;
};

/** Run order + subscription + onboarding quote side effects after Paystack success. */
export const applyPaymentGatewaySuccess = async (transaction_ref, tenant_id = null) => {
    await syncOrderPaymentAfterSuccess(transaction_ref, tenant_id);
    await syncOnboardingQuotePaymentAfterSuccess(transaction_ref, tenant_id);
    await syncSubscriptionPaymentAfterSuccess(transaction_ref, tenant_id);
};

/** After gateway reports success: apply full or partial order payment. Idempotent. */
export const syncOrderPaymentAfterSuccess = async (transaction_ref, tenant_id) => {
    const payment = tenant_id
        ? await getPaymentByTransactionRefService(transaction_ref, tenant_id)
        : await getPaymentByTransactionRefGlobalService(transaction_ref);
    if (!payment?.order_id || !payment.tenant_id) return null;

    const ord = await pool.query(
        `SELECT id, total_amount, payment_status, payment_mode, amount_paid, balance_due
         FROM orders WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [payment.order_id, payment.tenant_id]
    );
    const row = ord.rows[0];
    if (!row) return null;
    if (String(row.payment_status || "").toLowerCase() === "paid") return row;

    const paymentMode = String(row.payment_mode || "full").toLowerCase();

    if (paymentMode === "installment") {
        const ledger = await pool.query(
            `SELECT id, status, amount FROM order_installment_payments
             WHERE payments_id = $1 AND order_id = $2 AND tenant_id = $3 LIMIT 1`,
            [payment.id, payment.order_id, payment.tenant_id]
        );
        const ledgerRow = ledger.rows[0];
        if (!ledgerRow) return null;
        if (ledgerRow.status === "completed") return row;

        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            await client.query(
                `UPDATE order_installment_payments
                 SET status = 'completed', completed_at = now()
                 WHERE id = $1`,
                [ledgerRow.id]
            );
            const { fullyPaid } = await applyOrderPartialPayment(
                client,
                payment.order_id,
                payment.tenant_id,
                ledgerRow.amount
            );
            await client.query("COMMIT");

            if (fullyPaid) {
                await maybeRecordSaleForOrder(payment.order_id, payment.tenant_id);
                const customer = await pool.query(
                    `SELECT cp.user_id, o.order_number
                     FROM orders o
                     LEFT JOIN customer_profiles cp ON cp.id = o.customer_profile_id
                     WHERE o.id = $1 AND o.tenant_id = $2 LIMIT 1`,
                    [payment.order_id, payment.tenant_id]
                );
                const cust = customer.rows[0];
                await createNotificationService({
                    tenant_id: payment.tenant_id,
                    user_id: cust?.user_id ?? null,
                    type: "order_payment_paid",
                    title: `Payment complete for ${cust?.order_number || "order"}`,
                    message: "Your order balance is fully paid. The store can prepare it for pickup or delivery.",
                    mobile_screen: "MyOrderDetails",
                    mobile_params: { order_id: payment.order_id, payment_status: "paid" },
                }).catch(() => null);
            }
            return { id: payment.order_id, payment_status: fullyPaid ? "paid" : "installment_active" };
        } catch (e) {
            await client.query("ROLLBACK");
            throw e;
        } finally {
            client.release();
        }
    }

    // Match order total to face value (gross charge may include platform fee).
    if (!amountsMatchOrderTotal(paymentFaceAmount(payment), row.total_amount)) return null;

    const upd = await pool.query(
        `UPDATE orders SET payment_status = 'paid', amount_paid = total_amount, balance_due = 0, updated_at = now()
         WHERE id = $1 AND tenant_id = $2 AND lower(coalesce(payment_status, '')) <> 'paid'
         RETURNING id, payment_status`,
        [payment.order_id, payment.tenant_id]
    );
    const updatedOrder = upd.rows[0] ?? null;
    if (updatedOrder) {
        await maybeRecordSaleForOrder(payment.order_id, payment.tenant_id);
        await logPaymentEventService({
            payment_id: payment.id,
            order_id: payment.order_id,
            tenant_id: payment.tenant_id,
            actor_user_id: null,
            event_type: "payment_success",
            note: "Payment confirmed as successful.",
            metadata: { transaction_ref },
        });
        const customer = await pool.query(
            `SELECT cp.user_id, o.order_number
             FROM orders o
             LEFT JOIN customer_profiles cp ON cp.id = o.customer_profile_id
             WHERE o.id = $1 AND o.tenant_id = $2 LIMIT 1`,
            [payment.order_id, payment.tenant_id]
        );
        const cust = customer.rows[0];
        await createNotificationService({
            tenant_id: payment.tenant_id,
            user_id: cust?.user_id ?? null,
            type: "order_payment_paid",
            title: `Payment received for ${cust?.order_number || "order"}`,
            message: "Your order payment is now marked as paid.",
            mobile_screen: "MyOrderDetails",
            mobile_params: { order_id: payment.order_id, payment_status: "paid" },
        }).catch(() => null);
    }
    return updatedOrder;
};

/** After gateway reports failure: mark order payment failed so customer can retry (when not already paid). */
export const syncOrderPaymentAfterFailure = async (transaction_ref) => {
    const payment = await getPaymentByTransactionRefGlobalService(transaction_ref);
    if (!payment?.order_id || !payment.tenant_id) return null;

    await pool.query(
        `UPDATE orders SET payment_status = 'failed', updated_at = now()
         WHERE id = $1 AND tenant_id = $2
           AND lower(coalesce(payment_status, '')) NOT IN ('paid')`,
        [payment.order_id, payment.tenant_id]
    );
    await logPaymentEventService({
        payment_id: payment.id,
        order_id: payment.order_id,
        tenant_id: payment.tenant_id,
        actor_user_id: null,
        event_type: "payment_failed",
        note: "Payment failed at gateway.",
        metadata: { transaction_ref },
    });
    const customer = await pool.query(
        `SELECT cp.user_id, o.order_number
         FROM orders o
         LEFT JOIN customer_profiles cp ON cp.id = o.customer_profile_id
         WHERE o.id = $1 AND o.tenant_id = $2 LIMIT 1`,
        [payment.order_id, payment.tenant_id]
    );
    const row = customer.rows[0];
    await createNotificationService({
        tenant_id: payment.tenant_id,
        user_id: row?.user_id ?? null,
        type: "order_payment_failed",
        title: `Payment update for ${row?.order_number || "order"}`,
        message: "Payment failed. Please retry your payment.",
        mobile_screen: "MyOrderDetails",
        mobile_params: { order_id: payment.order_id, payment_status: "failed" },
    }).catch(() => null);
    return payment.order_id;
};

/** Update payment status by transaction reference (for webhook and after verify). */
export const updatePaymentStatusByTransactionRefService = async (transaction_ref, status) => {
    const result = await pool.query(
        `UPDATE payments
         SET status = $1, updated_at = $2
         WHERE transaction_ref = $3
         RETURNING id, order_id, tenant_id, creator_id, payment_source, payment_method_type,
                   face_amount, amount, payment_number`,
        [status, new Date(), transaction_ref]
    );
    const row = result.rowCount > 0 ? result.rows[0] : null;
    if (row) {
        await logPaymentEventService({
            payment_id: row.id,
            order_id: row.order_id || null,
            tenant_id: row.tenant_id,
            actor_user_id: row.creator_id || null,
            event_type: `payment_status_${String(status || "updated").toLowerCase()}`,
            note: `Payment status changed to ${status}.`,
            metadata: { transaction_ref, status },
        });
        await notifyPosMomoCreatorPush(row, status, transaction_ref).catch(() => null);
    }
    return row;
};

/**
 * Push MoMo terminal status to the cashier who initiated the POS charge.
 */
async function notifyPosMomoCreatorPush(payment, status, transaction_ref) {
    if (!payment?.creator_id) return;
    if (String(payment.payment_source || "").toLowerCase() !== "pos_sale") return;
    if (String(payment.payment_method_type || "").toLowerCase() !== "mobile_money") return;

    const st = String(status || "").toLowerCase();
    const paid = ["success", "paid", "completed"].includes(st);
    const failed = ["failed", "abandoned", "reversed", "cancelled"].includes(st);
    if (!paid && !failed) return;

    const userRes = await pool.query(
        `SELECT fcm_token FROM users WHERE id = $1 LIMIT 1`,
        [payment.creator_id]
    );
    const token = String(userRes.rows[0]?.fcm_token || "").trim();
    if (!token) return;

    const { sendToTokens } = await import("../services/firebaseMessaging.js");
    const amount =
        payment.face_amount != null && Number.isFinite(Number(payment.face_amount))
            ? Number(payment.face_amount).toFixed(2)
            : Number(payment.amount || 0).toFixed(2);

    await sendToTokens(token, {
        notification: {
            title: paid ? "MoMo paid" : "MoMo failed",
            body: paid
                ? `Customer paid GHS ${amount}. Complete the sale.`
                : `MoMo payment failed (GHS ${amount}). Try again or use another method.`,
        },
        data: {
            type: "pos_momo_status",
            transaction_ref: String(transaction_ref || ""),
            status: st,
            payment_id: String(payment.id || ""),
            amount: String(amount),
        },
        android: {
            priority: "high",
        },
        apns: {
            payload: {
                aps: {
                    sound: "default",
                    "content-available": 1,
                },
            },
        },
    });
}

export const reverseCashOrderPaymentService = async (user, paymentId, reason = "") => {
    const payment = await getPaymentByIdService(paymentId, user.tenant_id);
    if (!payment) throw new Error("Payment not found.");
    if (!payment.order_id) throw new Error("Only order-linked cash payments can be reversed.");
    const method = String(payment.payment_method_type || "").toLowerCase();
    if (method !== "cash") throw new Error("Only cash payments can be reversed.");
    const status = String(payment.status || "").toLowerCase();
    if (!["success", "paid", "completed"].includes(status)) {
        throw new Error("Only successful cash payments can be reversed.");
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query(
            `UPDATE payments
             SET status = 'voided', updated_at = now()
             WHERE id = $1 AND tenant_id = $2`,
            [paymentId, user.tenant_id]
        );

        const stillPaid = await client.query(
            `SELECT 1
             FROM payments
             WHERE order_id = $1
               AND tenant_id = $2
               AND id <> $3
               AND lower(coalesce(status, '')) IN ('success','paid','completed')
             LIMIT 1`,
            [payment.order_id, user.tenant_id, paymentId]
        );
        const nextOrderStatus = stillPaid.rowCount > 0 ? "paid" : "unpaid";
        await client.query(
            `UPDATE orders
             SET payment_status = $1, updated_at = now()
             WHERE id = $2 AND tenant_id = $3`,
            [nextOrderStatus, payment.order_id, user.tenant_id]
        );
        await client.query("COMMIT");

        await logPaymentEventService({
            payment_id: paymentId,
            order_id: payment.order_id,
            tenant_id: user.tenant_id,
            actor_user_id: user.id,
            event_type: "cash_payment_reversed",
            note: reason ? `Cash payment reversed: ${reason}` : "Cash payment reversed by staff.",
            metadata: { previous_status: status, new_status: "voided" },
        });

        await createNotificationService({
            tenant_id: user.tenant_id,
            user_id: payment.customer_user_id || null,
            type: "order_payment_reversed",
            title: `Payment reversed for ${payment.order_number || "order"}`,
            message: reason
                ? `A staff member reversed a cash payment. Reason: ${reason}`
                : "A staff member reversed a cash payment entry.",
            mobile_screen: "MyOrderDetails",
            mobile_params: { order_id: payment.order_id, payment_status: nextOrderStatus },
        }).catch(() => null);

        return getPaymentReceiptService(paymentId, user.tenant_id);
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};
