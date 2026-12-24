import { getClientIp } from "../util/clientIp.js";
import { handleResponse } from "../util/handleresponse.js";
import {
    createTransferService,
    getAllTransfersService,
    getAllTransferDetailsService,
    getTransfersSummaryService,
    getTransferDetailsByIdService,
    receiveTransferService,
} from "../models/transfer.js";
import { createAuditLogService } from "../models/auditLog.js";

export const createTransfer = async (req, res, next) => {
    try {
        const newTransfer = await createTransferService(req.body);

        if (req.user && newTransfer && newTransfer.id) {
            await createAuditLogService({
                user_id: req.user.id,
                tenant_id: req.user.tenant_id,
                action: "TRANSFER_CREATE",
                entity_type: "transfer",
                entity_id: newTransfer.id,
                details: JSON.stringify({
                    source_warehouse_id: req.body.source_warehouse_id,
                    destination_warehouse_id: req.body.destination_warehouse_id,
                    number_of_items: newTransfer.number_of_items,
                    notes: req.body.note ?? req.body.notes ?? null,
                    status: newTransfer.status,
                }),
                ip_address: getClientIp(req),
            });
        }

        handleResponse(res, 201, "Transfer sent — waiting for destination to receive.", newTransfer);
    } catch (error) {
        next(error);
    }
};

export const receiveTransfer = async (req, res, next) => {
    try {
        const received = await receiveTransferService(req.user, req.params.id, req.body);

        if (req.user && received?.id) {
            await createAuditLogService({
                user_id: req.user.id,
                tenant_id: req.user.tenant_id,
                action: "TRANSFER_RECEIVE",
                entity_type: "transfer",
                entity_id: received.id,
                details: JSON.stringify({
                    all_received: Boolean(req.body?.all_received ?? req.body?.allReceived),
                    shortfalls: received.shortfalls || [],
                }),
                ip_address: getClientIp(req),
            });
        }

        handleResponse(res, 200, "Transfer received.", received);
    } catch (error) {
        next(error);
    }
};

export const getAllTransfers = async (req, res, next) => {
    try {
        const transfers = await getAllTransfersService(req.user, req.query);
        handleResponse(res, 200, "Transfers list.", transfers);
    } catch (error) {
        next(error);
    }
};

export const getTransfersSummary = async (req, res, next) => {
    try {
        const summary = await getTransfersSummaryService(req.user, req.query);
        handleResponse(res, 200, "Transfers summary.", summary);
    } catch (error) {
        next(error);
    }
};

export const getAllTransferDetails = async (req, res, next) => {
    try {
        const transferItems = await getAllTransferDetailsService(req.user.tenant_id);
        handleResponse(res, 200, "Transfer items list.", transferItems);
    } catch (error) {
        next(error);
    }
};

export const getTransferById = async (req, res, next) => {
    try {
        const transfer = await getTransferDetailsByIdService(req.user, req.params.id);
        if (!transfer) return handleResponse(res, 404, "Not found.", null);
        handleResponse(res, 200, "Transfer found.", transfer);
    } catch (error) {
        next(error);
    }
};
