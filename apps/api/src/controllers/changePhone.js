import {
    sendChangePhoneOtpService,
    verifyChangePhoneOtpService,
} from "../models/changePhone.js";
import { handleResponse } from "../util/handleresponse.js";
import pool from "../config/db.js";
import { getUserPermissionsService } from "../models/userRole.js";
import { isSuperAdminUser } from "../util/roleGrants.js";

const isClientError = (message) => {
    const msg = String(message || "");
    return (
        msg.includes("required") ||
        msg.includes("valid") ||
        msg.includes("mobile number") ||
        msg.includes("already") ||
        msg.includes("wait") ||
        msg.includes("6-digit") ||
        msg.includes("Incorrect") ||
        msg.includes("expired") ||
        msg.includes("attempts") ||
        msg.includes("No active") ||
        msg.includes("Not authenticated") ||
        msg.includes("Could not update") ||
        msg.includes("phone")
    );
};

const replyPhoneError = (res, next, error) => {
    if (error?.status === 400 || error?.status === 403 || error?.status === 404) {
        return handleResponse(res, error.status, error.message);
    }
    if (isClientError(error.message)) {
        return handleResponse(res, 400, error.message);
    }
    return next(error);
};

/** Self, or a staff editor with users.update in the same shop. */
async function resolvePhoneChangeTarget(req) {
    const targetId = String(req.params?.id || req.user?.id || "").trim();
    if (!targetId || !req.user?.id) {
        const err = new Error("Not authenticated.");
        err.status = 401;
        throw err;
    }
    if (targetId === req.user.id) return targetId;

    const tenantId = req.user.tenant_id;
    const permissions = await getUserPermissionsService(req.user.id, tenantId);
    if (!permissions.includes("users.update")) {
        const err = new Error("Forbidden");
        err.status = 403;
        throw err;
    }
    const exists = await pool.query(
        `SELECT 1 FROM users WHERE id = $1 AND tenant_id = $2 AND deleted IS NOT TRUE LIMIT 1`,
        [targetId, tenantId]
    );
    if (!exists.rowCount) {
        const err = new Error("Not found.");
        err.status = 404;
        throw err;
    }
    const customer = await pool.query(
        `SELECT 1
         FROM user_roles ur
         INNER JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = $1 AND lower(r.name) = 'customer'
         UNION ALL
         SELECT 1
         FROM customer_profiles cp
         WHERE cp.user_id = $1
           AND (cp.profile_type IS NULL OR lower(trim(cp.profile_type)) = 'customer')
         LIMIT 1`,
        [targetId]
    );
    if (customer.rowCount) {
        const err = new Error("App signup customer accounts cannot be edited here.");
        err.status = 400;
        throw err;
    }
    if ((await isSuperAdminUser(targetId, tenantId)) && !(await isSuperAdminUser(req.user.id, tenantId))) {
        const err = new Error("Only a Super Admin can change a Super Admin's account.");
        err.status = 403;
        throw err;
    }
    return targetId;
}

export const sendChangePhoneOtp = async (req, res, next) => {
    try {
        const result = await sendChangePhoneOtpService({
            userId: req.user?.id,
            phone: req.body?.phone,
        });
        handleResponse(res, 200, "Verification code sent.", result);
    } catch (error) {
        replyPhoneError(res, next, error);
    }
};

export const verifyChangePhoneOtp = async (req, res, next) => {
    try {
        const result = await verifyChangePhoneOtpService({
            userId: req.user?.id,
            phone: req.body?.phone,
            otp: req.body?.otp,
        });
        handleResponse(res, 200, "Phone updated.", result);
    } catch (error) {
        replyPhoneError(res, next, error);
    }
};

export const sendStaffChangePhoneOtp = async (req, res, next) => {
    try {
        const targetId = await resolvePhoneChangeTarget(req);
        const result = await sendChangePhoneOtpService({
            userId: targetId,
            phone: req.body?.phone,
        });
        handleResponse(res, 200, "Verification code sent.", result);
    } catch (error) {
        replyPhoneError(res, next, error);
    }
};

export const verifyStaffChangePhoneOtp = async (req, res, next) => {
    try {
        const targetId = await resolvePhoneChangeTarget(req);
        const result = await verifyChangePhoneOtpService({
            userId: targetId,
            phone: req.body?.phone,
            otp: req.body?.otp,
        });
        handleResponse(res, 200, "Phone updated.", result);
    } catch (error) {
        replyPhoneError(res, next, error);
    }
};
