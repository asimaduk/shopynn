import { handleResponse } from "../util/handleresponse.js";
import { assertOwnRecord } from "../util/tenantScope.js";
import {
    cancelPurchaseOrderService,
    createPurchaseOrderService,
    getPurchaseOrderByIdService,
    resolvePurchaseOrderId,
    listPurchaseOrdersService,
    receivePurchaseOrderService,
    updatePurchaseOrderService,
} from "../models/purchaseOrder.js";

export const listPurchaseOrders = async (req, res, next) => {
    try {
        const rows = await listPurchaseOrdersService(req.user, req.query);
        handleResponse(res, 200, "Purchase orders.", rows);
    } catch (error) {
        next(error);
    }
};

export const getPurchaseOrderById = async (req, res, next) => {
    try {
        const orderId = await resolvePurchaseOrderId(req.user.tenant_id, req.params.id);
        if (!orderId) return handleResponse(res, 404, "Not found.");
        await assertOwnRecord(req, "purchase_orders", orderId);
        const row = await getPurchaseOrderByIdService(req.user.tenant_id, orderId);
        if (!row) return handleResponse(res, 404, "Not found.");
        handleResponse(res, 200, "Purchase order.", row);
    } catch (error) {
        next(error);
    }
};

export const createPurchaseOrder = async (req, res, next) => {
    try {
        const row = await createPurchaseOrderService(req.user, req.body || {});
        handleResponse(res, 201, "Purchase order created.", row);
    } catch (error) {
        if (error.status === 400) return handleResponse(res, 400, error.message);
        next(error);
    }
};

export const updatePurchaseOrder = async (req, res, next) => {
    try {
        await assertOwnRecord(req, "purchase_orders", req.params.id);
        const row = await updatePurchaseOrderService(req.user, req.params.id, req.body || {});
        handleResponse(res, 200, "Purchase order updated.", row);
    } catch (error) {
        if (error.status === 400) return handleResponse(res, 400, error.message);
        if (error.status === 404) return handleResponse(res, 404, error.message);
        next(error);
    }
};

export const cancelPurchaseOrder = async (req, res, next) => {
    try {
        await assertOwnRecord(req, "purchase_orders", req.params.id);
        const row = await cancelPurchaseOrderService(req.user, req.params.id);
        handleResponse(res, 200, "Purchase order cancelled.", row);
    } catch (error) {
        if (error.status === 400) return handleResponse(res, 400, error.message);
        if (error.status === 404) return handleResponse(res, 404, error.message);
        next(error);
    }
};

export const receivePurchaseOrder = async (req, res, next) => {
    try {
        await assertOwnRecord(req, "purchase_orders", req.params.id);
        const result = await receivePurchaseOrderService(req.user, req.params.id, req.body || {});
        handleResponse(res, 200, "Stock received against purchase order.", result);
    } catch (error) {
        if (error.status === 400) return handleResponse(res, 400, error.message);
        if (error.status === 404) return handleResponse(res, 404, error.message);
        next(error);
    }
};