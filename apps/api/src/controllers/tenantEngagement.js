import { handleResponse } from "../util/handleresponse.js";
import { recordAudit } from "../util/audit.js";
import {
    createTenantEngagementNoteService,
    ENGAGEMENT_REASON_TAGS,
    ENGAGEMENT_SEGMENTS,
    listInactiveTenantsService,
    listTenantEngagementNotesService,
} from "../models/tenantEngagement.js";

export const listInactiveTenants = async (req, res, next) => {
    try {
        const data = await listInactiveTenantsService({
            segment: req.query?.segment,
            quiet_days: req.query?.quiet_days,
            cold_login_days: req.query?.cold_login_days,
            expiring_days: req.query?.expiring_days,
            expired_recent_days: req.query?.expired_recent_days,
            q: req.query?.q || req.query?.search,
            limit: req.query?.limit,
        });
        handleResponse(res, 200, "Inactive shops.", data);
    } catch (error) {
        next(error);
    }
};

export const getEngagementMeta = async (_req, res, next) => {
    try {
        handleResponse(res, 200, "Engagement metadata.", {
            reason_tags: ENGAGEMENT_REASON_TAGS,
            segments: ENGAGEMENT_SEGMENTS,
        });
    } catch (error) {
        next(error);
    }
};

export const listTenantEngagementNotes = async (req, res, next) => {
    try {
        const notes = await listTenantEngagementNotesService(req.params.id, {
            limit: req.query?.limit,
        });
        handleResponse(res, 200, "Engagement notes.", notes);
    } catch (error) {
        next(error);
    }
};

export const createTenantEngagementNote = async (req, res, next) => {
    try {
        const note = await createTenantEngagementNoteService(
            req.user,
            req.params.id,
            req.body || {}
        );
        handleResponse(res, 201, "Engagement note saved.", note);
        await recordAudit(
            req,
            "TENANT_ENGAGEMENT_NOTE",
            "tenant",
            req.params.id,
            {
                reason_tag: note?.reason_tag ?? null,
                contact_channel: note?.contact_channel ?? null,
            },
            req.params.id
        );
    } catch (error) {
        if (error.status === 404) {
            return handleResponse(res, 404, error.message);
        }
        if (
            error.message?.includes("reason_tag") ||
            error.message?.includes("contacted_at")
        ) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
};
