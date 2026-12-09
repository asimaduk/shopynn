import { handleResponse } from "../util/handleresponse.js";
import {
    getMomoPaymentChargeSettingsService,
    getPlatformVasAccessSettingsService,
    getSignupNotificationEmailsService,
    getTenantMomoFeePayerService,
    updateMomoPaymentChargeSettingsService,
    updatePlatformVasAccessSettingsService,
    updateSignupNotificationEmailsService,
} from "../models/platformSettings.js";

/** Any authenticated user — needed for POS / checkout fee display. */
export const getMomoPaymentCharge = async (req, res, next) => {
    try {
        const settings = await getMomoPaymentChargeSettingsService();
        const fee_payer = await getTenantMomoFeePayerService(req.user?.tenant_id);
        handleResponse(res, 200, "MoMo payment charge settings.", { ...settings, fee_payer });
    } catch (error) {
        next(error);
    }
};

/** Platform super admin (tenants.directory.view). */
export const updateMomoPaymentCharge = async (req, res, next) => {
    try {
        const settings = await updateMomoPaymentChargeSettingsService(req.body || {}, req.user?.id);
        handleResponse(res, 200, "MoMo payment charge updated.", settings);
    } catch (error) {
        next(error);
    }
};

/** Platform super admin — who gets emailed on new shop signup. */
export const getSignupNotificationEmails = async (req, res, next) => {
    try {
        const settings = await getSignupNotificationEmailsService();
        handleResponse(res, 200, "Signup notification emails.", settings);
    } catch (error) {
        next(error);
    }
};

export const updateSignupNotificationEmails = async (req, res, next) => {
    try {
        const settings = await updateSignupNotificationEmailsService(req.body || {}, req.user?.id);
        handleResponse(res, 200, "Signup notification emails updated.", settings);
    } catch (error) {
        next(error);
    }
};

/** Platform super admin — global Quick Vend kill switch. */
export const getPlatformVasAccess = async (req, res, next) => {
    try {
        const settings = await getPlatformVasAccessSettingsService({ bypassCache: true });
        handleResponse(res, 200, "Platform VAS access.", settings);
    } catch (error) {
        next(error);
    }
};

export const updatePlatformVasAccess = async (req, res, next) => {
    try {
        const settings = await updatePlatformVasAccessSettingsService(req.body || {}, req.user?.id);
        handleResponse(res, 200, "Platform VAS access updated.", settings);
    } catch (error) {
        next(error);
    }
};
