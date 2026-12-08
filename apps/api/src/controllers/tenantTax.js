import { handleResponse } from "../util/handleresponse.js";
import { getTenantTaxSettingsService, upsertTenantTaxSettingsService } from "../models/tenantTax.js";

export const getTaxSettings = async (req, res, next) => {
    try {
        const settings = await getTenantTaxSettingsService(req.user.tenant_id);
        handleResponse(res, 200, "Tax settings.", settings);
    } catch (error) {
        next(error);
    }
};

export const updateTaxSettings = async (req, res, next) => {
    try {
        const settings = await upsertTenantTaxSettingsService(req.user.tenant_id, req.body || {});
        handleResponse(res, 200, "Tax settings updated.", settings);
    } catch (error) {
        if (error.status === 400) return handleResponse(res, 400, error.message);
        next(error);
    }
};