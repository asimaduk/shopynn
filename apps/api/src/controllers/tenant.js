import { getClientIp } from "../util/clientIp.js";
import { handleResponse } from "../util/handleresponse.js";
import {
    createTenantService,
    updateTenantService,
    listTenantsDirectoryService,
    getTenantDirectoryDetailService,
    updateTenantVasAccessService,
} from "../models/tenant.js";
import { assignServingMerchantService } from "../models/merchant.js";
import { getPrinterSetupEntitlementForTenantService } from "../models/onboardingQuote.js";
import { createAuditLogService } from "../models/auditLog.js";
import { isValidStepUpToken } from "../models/stepUp.js";
import { normalizeStorefrontPhone } from "../models/storefront.js";
import {
    assertTenantContactProof,
    consumeTenantContactProof,
    normalizeTenantEmail,
    sendTenantContactEmailOtp,
    sendTenantContactPhoneOtp,
    verifyTenantContactEmailOtp,
    verifyTenantContactPhoneOtp,
} from "../models/tenantContactOtp.js";
import pool from "../config/db.js";

const COMPANY_AUDIT_FIELDS = [
    "name",
    "organization",
    "phone",
    "email",
    "address",
    "city",
    "state",
    "country",
    "postal_code",
    "website",
    "logo",
    "industry_id",
    "notes",
    "product_categorization",
];

async function loadCompanyAuditSnapshot(tenantId) {
    if (!tenantId) return null;
    const result = await pool.query(
        `SELECT name, organization, phone, email, address, city, state, country, postal_code,
                website, logo, industry_id, notes, product_categorization, settings
         FROM tenants
         WHERE id = $1
         LIMIT 1`,
        [tenantId]
    );
    const row = result.rows[0];
    if (!row) return null;
    let bulk = null;
    let feePayer = null;
    try {
        const settings =
            typeof row.settings === "string" ? JSON.parse(row.settings) : row.settings;
        bulk = settings?.bulk_discount ?? null;
        feePayer = settings?.momo_fee_payer ?? null;
    } catch (_) {
        bulk = null;
        feePayer = null;
    }
    const snap = {};
    for (const field of COMPANY_AUDIT_FIELDS) {
        snap[field] = row[field] ?? null;
    }
    snap.bulk_discount = bulk;
    snap.momo_fee_payer = feePayer;
    return snap;
}

function snapshotCompanyForAudit(tenant) {
    if (!tenant) return null;
    const snap = {};
    for (const field of COMPANY_AUDIT_FIELDS) {
        snap[field] = tenant[field] ?? null;
    }
    snap.bulk_discount = tenant.settings?.bulk_discount ?? null;
    snap.momo_fee_payer = tenant.settings?.momo_fee_payer ?? null;
    return snap;
}

function diffCompanySnapshots(before, after) {
    const changes = {};
    const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
    for (const key of keys) {
        const from = before?.[key] ?? null;
        const to = after?.[key] ?? null;
        if (JSON.stringify(from) !== JSON.stringify(to)) {
            changes[key] = { from, to };
        }
    }
    return changes;
}

async function logCompanyProfileUpdate(req, { tenantId, before, after, source }) {
    if (!req?.user?.id || !tenantId) return;
    const changes = diffCompanySnapshots(before, after);
    if (!Object.keys(changes).length) return;
    try {
        await createAuditLogService({
            user_id: req.user.id,
            tenant_id: tenantId,
            action: "COMPANY_PROFILE_UPDATE",
            entity_type: "company_profile",
            entity_id: tenantId,
            details: JSON.stringify({
                source: source || "company_profile",
                actor: {
                    id: req.user.id,
                    email: req.user.email || null,
                },
                changed_fields: Object.keys(changes),
                changes,
            }),
            ip_address: getClientIp(req),
        });
    } catch (err) {
        console.error("[audit] Failed to log company profile update", err?.message || err);
    }
}

/** GET /tenants/admin/list — permission tenants.directory.view */
export const listTenantsDirectory = async (req, res, next) => {
    try {
        const tenants = await listTenantsDirectoryService(req.query);
        handleResponse(res, 200, "Tenant directory.", { tenants });
    } catch (error) {
        next(error);
    }
};

/** GET /tenants/admin/:id — permission tenants.directory.view */
export const getTenantDirectoryDetail = async (req, res, next) => {
    try {
        const data = await getTenantDirectoryDetailService(req.params.id);
        if (!data) return handleResponse(res, 404, "Tenant not found.", null);
        handleResponse(res, 200, "Tenant detail.", data);
    } catch (error) {
        next(error);
    }
};

/** PUT /tenants/admin/:id/vas-access — platform enable/disable Quick Vend + services */
export const updateTenantVasAccess = async (req, res, next) => {
    try {
        const result = await updateTenantVasAccessService(req.params.id, req.body || {});
        handleResponse(res, 200, "VAS access updated.", result);
    } catch (error) {
        if (error.message?.includes("not found")) {
            return handleResponse(res, 404, error.message, null);
        }
        next(error);
    }
};

/** PUT /tenants/admin/:id/serving-merchant — switch field agent for residual commissions */
export const assignTenantServingMerchant = async (req, res, next) => {
    try {
        const result = await assignServingMerchantService({
            tenantId: req.params.id,
            merchantId: req.body?.merchant_id ?? null,
            reason: req.body?.reason,
            assignedBy: req.user?.id,
        });
        handleResponse(
            res,
            200,
            result.unchanged ? "Serving agent unchanged." : "Serving agent updated.",
            result
        );
    } catch (error) {
        if (
            error.message?.includes("not found") ||
            error.message?.includes("required")
        ) {
            return handleResponse(res, 400, error.message, null);
        }
        next(error);
    }
};

/** Identity fields merchants cannot change after company name is set — contact support / platform admin. */
const LOCKED_IDENTITY_FIELDS = ["name", "organization", "phone", "email", "address"];

function bodyHasLockedIdentityField(body) {
    if (!body || typeof body !== "object") return [];
    return LOCKED_IDENTITY_FIELDS.filter((field) => Object.prototype.hasOwnProperty.call(body, field));
}

/** Update the authenticated user's tenant (same as PUT /:id but tenant_id from req.user). */
export const updateMyCompanyInfo = async (req, res, next) => {
    try {
        if (!req.user) return handleResponse(res, 401, "Authentication required.", null);
        const tenant_id = req.user.tenant_id;
        if (!tenant_id) return handleResponse(res, 400, "User has no tenant.", null);
        const setup_inventory = true;//req.body.setup_inventory === true || req.query.setup_inventory === "true";
        const payload = { ...req.body };
        // delete payload.setup_inventory;
        const before = await loadCompanyAuditSnapshot(tenant_id);
        const profileAlreadySet = Boolean(String(before?.name || "").trim());
        if (profileAlreadySet) {
            const attempted = bodyHasLockedIdentityField(payload);
            if (attempted.length) {
                return handleResponse(
                    res,
                    400,
                    "Company name, organization, phone, email, and address can only be changed by Shopynn support. Contact hello@shopynn.app.",
                    { locked_fields: attempted }
                );
            }
            for (const field of LOCKED_IDENTITY_FIELDS) {
                delete payload[field];
            }
        }
        const options = { setup_inventory, creator_id: req.user.id };
        const tenant = await updateTenantService(tenant_id, payload, options);
        if (!tenant) return handleResponse(res, 404, "Tenant not found.", null);
        handleResponse(res, 200, setup_inventory ? "Company updated; inventories created where missing." : "Company updated.", tenant);
        await logCompanyProfileUpdate(req, {
            tenantId: tenant_id,
            before,
            after: snapshotCompanyForAudit(tenant),
            source: "company_profile",
        });
    } catch (error) {
        if (error.message?.includes("Tenant not found")) {
            return handleResponse(res, 404, error.message, null);
        }
        if (error.code === "23505") return handleResponse(res, 400, "Duplicate phone or invalid input.", null);
        next(error);
    }
};

const contactOtpMessage = (error) => (error?.isContactOtp ? error.message : null);

const stepUpRequired = (res) =>
    res.status(403).json({
        status: 403,
        code: "STEP_UP_REQUIRED",
        message: "Confirm it's you with the code we send to your phone or email.",
        data: {},
    });

export const sendAdminTenantEmailOtp = async (req, res, next) => {
    try {
        const result = await sendTenantContactEmailOtp({ tenantId: req.params.id, email: req.body?.email });
        handleResponse(res, 200, "Verification code sent.", result);
    } catch (error) {
        const message = contactOtpMessage(error);
        if (message) return handleResponse(res, 400, message, null);
        next(error);
    }
};

export const verifyAdminTenantEmailOtp = async (req, res, next) => {
    try {
        const result = await verifyTenantContactEmailOtp({
            tenantId: req.params.id,
            email: req.body?.email,
            otp: req.body?.otp,
        });
        handleResponse(res, 200, "Email verified.", result);
    } catch (error) {
        const message = contactOtpMessage(error);
        if (message) return handleResponse(res, 400, message, null);
        next(error);
    }
};

export const sendAdminTenantPhoneOtp = async (req, res, next) => {
    try {
        const result = await sendTenantContactPhoneOtp({ tenantId: req.params.id, phone: req.body?.phone });
        handleResponse(res, 200, "Verification code sent.", result);
    } catch (error) {
        const message = contactOtpMessage(error);
        if (message) return handleResponse(res, 400, message, null);
        next(error);
    }
};

export const verifyAdminTenantPhoneOtp = async (req, res, next) => {
    try {
        const result = await verifyTenantContactPhoneOtp({
            tenantId: req.params.id,
            phone: req.body?.phone,
            otp: req.body?.otp,
        });
        handleResponse(res, 200, "Phone verified.", result);
    } catch (error) {
        const message = contactOtpMessage(error);
        if (message) return handleResponse(res, 400, message, null);
        next(error);
    }
};

/** PUT /tenants/admin/:id/company-info — platform support updates identity fields. */
export const updateAdminCompanyInfo = async (req, res, next) => {
    try {
        if (!req.user) return handleResponse(res, 401, "Authentication required.", null);
        const tenant_id = req.params.id;
        if (!tenant_id) return handleResponse(res, 400, "Tenant id required.", null);

        const allowed = [
            "name",
            "organization",
            "phone",
            "email",
            "address",
            "website",
            "city",
            "state",
            "country",
            "postal_code",
        ];
        const payload = {};
        for (const field of allowed) {
            if (Object.prototype.hasOwnProperty.call(req.body || {}, field)) {
                payload[field] = req.body[field];
            }
        }
        if (Object.keys(payload).length === 0) {
            return handleResponse(res, 400, "No company fields to update.", null);
        }
        if (payload.name !== undefined && !String(payload.name || "").trim()) {
            return handleResponse(res, 400, "Company name cannot be empty.", null);
        }

        const before = await loadCompanyAuditSnapshot(tenant_id);
        if (!before) return handleResponse(res, 404, "Tenant not found.", null);

        const storedText = (value) => String(value ?? "").trim();
        const fieldChanging = (field) => {
            if (!Object.prototype.hasOwnProperty.call(payload, field)) return false;
            if (field === "email") {
                return normalizeTenantEmail(payload.email) !== normalizeTenantEmail(before.email);
            }
            if (field === "phone") {
                return normalizeStorefrontPhone(payload.phone) !== normalizeStorefrontPhone(before.phone);
            }
            return storedText(payload[field]) !== storedText(before[field]);
        };
        const emailChanging = fieldChanging("email");
        const phoneChanging = fieldChanging("phone");
        const proofIds = [];
        if (emailChanging) {
            if (!normalizeTenantEmail(payload.email)) {
                return handleResponse(res, 400, "Enter the new email, then verify it.", null);
            }
            proofIds.push(
                await assertTenantContactProof({
                    tenantId: tenant_id,
                    kind: "email",
                    value: payload.email,
                    token: req.body?.email_verification_token,
                })
            );
            payload.email = normalizeTenantEmail(payload.email);
        }
        if (phoneChanging) {
            const nextPhone = normalizeStorefrontPhone(payload.phone);
            if (!nextPhone) return handleResponse(res, 400, "Enter the new phone number, then verify it.", null);
            proofIds.push(
                await assertTenantContactProof({
                    tenantId: tenant_id,
                    kind: "phone",
                    value: nextPhone,
                    token: req.body?.phone_verification_token,
                })
            );
            payload.phone = nextPhone;
        }
        // Name, address, and the rest identify the shop. Phone and email are stricter: they also need a code to the new contact.
        if (allowed.some(fieldChanging) && !isValidStepUpToken(req.get("x-step-up-token"), req.user)) {
            return stepUpRequired(res);
        }

        const tenant = await updateTenantService(tenant_id, payload, {
            setup_inventory: false,
            creator_id: req.user.id,
        });
        if (!tenant) return handleResponse(res, 404, "Tenant not found.", null);

        handleResponse(res, 200, "Company info updated by support.", tenant);
        await Promise.all(proofIds.map((id) => consumeTenantContactProof(id)));
        await logCompanyProfileUpdate(req, {
            tenantId: tenant_id,
            before,
            after: snapshotCompanyForAudit(tenant),
            source: "platform_support",
        });
    } catch (error) {
        if (error.message?.includes("Tenant not found")) {
            return handleResponse(res, 404, error.message, null);
        }
        const contactMessage = contactOtpMessage(error);
        if (contactMessage) return handleResponse(res, 400, contactMessage, null);
        if (error.code === "23505") return handleResponse(res, 400, "Duplicate phone or invalid input.", null);
        next(error);
    }
};

/** GET /tenants/me/printer-setup-entitlement — whether thermal setup is unlocked (paid go-live or printer addon). */
export const getMyPrinterSetupEntitlement = async (req, res, next) => {
    try {
        if (!req.user) return handleResponse(res, 401, "Authentication required.", null);
        const tenant_id = req.user.tenant_id;
        if (!tenant_id) return handleResponse(res, 400, "User has no tenant.", null);
        const entitlement = await getPrinterSetupEntitlementForTenantService(tenant_id);
        handleResponse(res, 200, entitlement.message, entitlement);
    } catch (error) {
        next(error);
    }
};

/** GET /tenants/me/go-live-nav — show Go live checklist until the tenant records a first sale. */
export const getMyGoLiveNav = async (req, res, next) => {
    try {
        if (!req.user) return handleResponse(res, 401, "Authentication required.", null);
        const tenant_id = req.user.tenant_id;
        if (!tenant_id) {
            return handleResponse(res, 200, "Go live nav.", {
                show_go_live: false,
                has_first_sale: true,
            });
        }
        const saleCheck = await pool.query(
            `SELECT EXISTS (
                SELECT 1 FROM sales WHERE tenant_id = $1
             ) AS has_first_sale`,
            [tenant_id]
        );
        const has_first_sale = Boolean(saleCheck.rows[0]?.has_first_sale);
        handleResponse(res, 200, "Go live nav.", {
            show_go_live: !has_first_sale,
            has_first_sale,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Setup flow: tenant first, then subscription, then user (same as createTenant; full payload required).
 * Body: tenant fields + subscription_type (1-4) + user fields (first_name, last_name, email, phone?).
 */
export const setupTenant = async (req, res, next) => {
    try {
        // eslint-disable-next-line no-unused-vars
        const { skip_owner_email_verification, creator_id, ...body } = req.body || {};
        const result = await createTenantService(body);
        handleResponse(res, 201, "Tenant, subscription and user created (tenant first).", result);
    } catch (error) {
        if (
            error.message?.includes("subscription_type") ||
            error.message?.includes("Tenant not found") ||
            error.message?.includes("required") ||
            error.message?.includes("already exists") ||
            error.message?.includes("User creation") ||
            error.message?.includes("verification")
        ) {
            return handleResponse(res, 400, error.message, null);
        }
        if (error.code === "23505") {
            return handleResponse(res, 400, "Invalid input or duplicate phone or email.", null);
        }
        next(error);
    }
};
