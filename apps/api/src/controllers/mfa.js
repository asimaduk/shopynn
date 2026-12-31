import { handleResponse } from "../util/handleresponse.js";
import { recordAudit } from "../util/audit.js";
import {
    disableMfaService,
    enableMfaService,
    getMfaStatusService,
    resetStaffMfaService,
    startMfaSetupService,
    verifyMfaLoginService,
} from "../models/mfa.js";

const sendError = (res, error) =>
    handleResponse(res, error.status || 400, error.message || "Failed.", error.code ? { code: error.code } : null);

export const getMfaStatus = async (req, res, next) => {
    try {
        handleResponse(res, 200, "Two-factor status.", await getMfaStatusService(req.user.id));
    } catch (error) {
        if (error?.status) return sendError(res, error);
        next(error);
    }
};

export const startMfaSetup = async (req, res, next) => {
    try {
        handleResponse(res, 200, "Scan the key in your authenticator app, then enter the code.", await startMfaSetupService(req.user.id));
    } catch (error) {
        if (error?.status) return sendError(res, error);
        next(error);
    }
};

export const enableMfa = async (req, res, next) => {
    try {
        const data = await enableMfaService(req.user.id, req.body?.code);
        handleResponse(res, 200, "Two-factor sign-in is on. Save your recovery codes.", data);
        await recordAudit(req, "MFA_ENABLE", "user", req.user.id);
    } catch (error) {
        if (error?.status) return sendError(res, error);
        next(error);
    }
};

export const disableMfa = async (req, res, next) => {
    try {
        const data = await disableMfaService(req.user.id, {
            password: req.body?.password,
            code: req.body?.code,
        });
        handleResponse(res, 200, "Two-factor sign-in is off.", data);
        await recordAudit(req, "MFA_DISABLE", "user", req.user.id);
    } catch (error) {
        if (error?.status) return sendError(res, error);
        next(error);
    }
};

export const resetStaffMfa = async (req, res, next) => {
    try {
        const data = await resetStaffMfaService(req.user.id, req.params.id, {
            password: req.body?.password,
            code: req.body?.code,
        });
        handleResponse(res, 200, "Two-factor sign-in is off for this staff account.", data);
        await recordAudit(req, "MFA_RESET", "user", req.params.id);
    } catch (error) {
        if (error?.status) return sendError(res, error);
        next(error);
    }
};

export const verifyMfaLogin = async (req, res, next) => {
    try {
        const data = await verifyMfaLoginService({
            mfaToken: req.body?.mfa_token || req.body?.mfaToken,
            code: req.body?.code,
        });
        handleResponse(res, 200, "Login success.", data);
    } catch (error) {
        if (error?.status) return sendError(res, error);
        next(error);
    }
};
