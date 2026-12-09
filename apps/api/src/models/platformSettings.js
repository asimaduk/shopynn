import pool from "../config/db.js";
import {
    PLATFORM_MOMO_CHARGE_KEY,
    normalizeMomoPaymentCharge,
    computePlatformCollectionCharge,
    getMomoFeePayerFromSettings,
    normalizeFeePayer,
} from "../utils/platformMomoCharge.js";
import {
    SIGNUP_NOTIFICATION_EMAILS_KEY,
    normalizeSignupNotificationEmails,
} from "../utils/platformSignupNotify.js";
import {
    PLATFORM_VAS_ACCESS_KEY,
    normalizePlatformVasAccess,
} from "../utils/platformVasAccess.js";

/** Short TTL so login/subscription checks stay cheap after admin toggles. */
let platformVasCache = { at: 0, value: null };
const PLATFORM_VAS_CACHE_MS = 10_000;

export async function getPlatformSettingService(key) {
    const res = await pool.query(
        `SELECT key, value, updated_at, updated_by FROM platform_settings WHERE key = $1 LIMIT 1`,
        [key]
    );
    return res.rows[0] || null;
}

export async function upsertPlatformSettingService(key, value, updatedBy = null) {
    const res = await pool.query(
        `INSERT INTO platform_settings (key, value, updated_at, updated_by)
         VALUES ($1, $2::jsonb, now(), $3)
         ON CONFLICT (key) DO UPDATE
           SET value = EXCLUDED.value,
               updated_at = now(),
               updated_by = EXCLUDED.updated_by
         RETURNING key, value, updated_at, updated_by`,
        [key, JSON.stringify(value), updatedBy]
    );
    return res.rows[0];
}

export async function getMomoPaymentChargeSettingsService() {
    const row = await getPlatformSettingService(PLATFORM_MOMO_CHARGE_KEY);
    return normalizeMomoPaymentCharge(row?.value);
}

export async function updateMomoPaymentChargeSettingsService(patch, updatedBy = null) {
    const current = await getMomoPaymentChargeSettingsService();
    const next = normalizeMomoPaymentCharge({
        ...current,
        ...(patch && typeof patch === "object" ? patch : {}),
    });
    await upsertPlatformSettingService(PLATFORM_MOMO_CHARGE_KEY, {
        enabled: next.enabled,
        percent: next.percent,
    }, updatedBy);
    return next;
}

export async function getTenantMomoFeePayerService(tenantId) {
    if (!tenantId) return getMomoFeePayerFromSettings(null);
    const row = await pool.query(`SELECT settings FROM tenants WHERE id = $1 LIMIT 1`, [tenantId]);
    return getMomoFeePayerFromSettings(row.rows[0]?.settings);
}

export async function computeChargeForFaceAmountService(faceAmount, opts = {}) {
    const settings = await getMomoPaymentChargeSettingsService();
    const feePayer = opts.feePayer
        ? normalizeFeePayer(opts.feePayer)
        : await getTenantMomoFeePayerService(opts.tenantId);
    return computePlatformCollectionCharge(faceAmount, settings, feePayer);
}

export async function getSignupNotificationEmailsService() {
    const row = await getPlatformSettingService(SIGNUP_NOTIFICATION_EMAILS_KEY);
    return normalizeSignupNotificationEmails(row?.value);
}

/**
 * Update signup notification recipients.
 * Accepts `{ emails: string[] }`, `{ emails: "a@x,b@y" }`, or a raw comma-separated string body.
 */
export async function updateSignupNotificationEmailsService(patch, updatedBy = null) {
    let raw = patch;
    if (patch && typeof patch === "object" && !Array.isArray(patch)) {
        if (typeof patch.emails === "string" || Array.isArray(patch.emails)) {
            raw = patch.emails;
        } else if (patch.emails == null && typeof patch.value === "string") {
            raw = patch.value;
        }
    }
    const next = normalizeSignupNotificationEmails(raw);
    await upsertPlatformSettingService(SIGNUP_NOTIFICATION_EMAILS_KEY, next, updatedBy);
    return next;
}

export async function getPlatformVasAccessSettingsService({ bypassCache = false } = {}) {
    const now = Date.now();
    if (
        !bypassCache &&
        platformVasCache.value &&
        now - platformVasCache.at < PLATFORM_VAS_CACHE_MS
    ) {
        return platformVasCache.value;
    }
    const row = await getPlatformSettingService(PLATFORM_VAS_ACCESS_KEY);
    const next = normalizePlatformVasAccess(row?.value);
    platformVasCache = { at: now, value: next };
    return next;
}

export async function updatePlatformVasAccessSettingsService(patch, updatedBy = null) {
    const current = await getPlatformVasAccessSettingsService({ bypassCache: true });
    const next = normalizePlatformVasAccess({
        ...current,
        ...(patch && typeof patch === "object" ? patch : {}),
        enabled:
            patch && typeof patch === "object" && Object.prototype.hasOwnProperty.call(patch, "enabled")
                ? Boolean(patch.enabled)
                : current.enabled,
    });
    await upsertPlatformSettingService(PLATFORM_VAS_ACCESS_KEY, next, updatedBy);
    platformVasCache = { at: Date.now(), value: next };
    return next;
}
