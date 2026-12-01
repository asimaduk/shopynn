import { handleResponse } from "../util/handleresponse.js";
import {
    BROADCAST_AUDIENCES,
    getBroadcastAudienceCountsService,
    normalizeBroadcastAudience,
    sendBroadcastService,
} from "../models/broadcast.js";

export const getBroadcastAudienceCounts = async (req, res, next) => {
    try {
        const audience = normalizeBroadcastAudience(req.query?.audience);
        const counts = await getBroadcastAudienceCountsService({
            audience,
            user: req.user,
        });
        handleResponse(res, 200, "Broadcast audience counts.", counts);
    } catch (error) {
        next(error);
    }
};

export const sendBroadcast = async (req, res, next) => {
    try {
        const {
            title,
            body,
            channels,
            audience: rawAudience,
            confirm_all,
            create_in_app,
        } = req.body || {};

        const audience = normalizeBroadcastAudience(rawAudience);
        const meta = BROADCAST_AUDIENCES.find((a) => a.id === audience);
        if (meta?.needsConfirm && confirm_all !== true) {
            return handleResponse(
                res,
                400,
                "Broadcasting to this audience requires confirm_all: true.",
                null
            );
        }

        const summary = await sendBroadcastService({
            audience,
            channels: channels || {},
            title,
            body,
            user: req.user,
            createInApp: create_in_app !== false,
        });
        handleResponse(res, 200, "Broadcast completed.", summary);
    } catch (error) {
        if (
            error?.message?.includes("required") ||
            error?.message?.includes("Select at least")
        ) {
            return handleResponse(res, 400, error.message, null);
        }
        next(error);
    }
};
