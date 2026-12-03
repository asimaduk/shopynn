/**
 * OTP proof that a new shop email or phone is reachable, before platform support saves it.
 * The code is bound to one tenant. A verified code returns a short-lived token the save must send.
 */

import crypto from "crypto";
import { v4 as uuidv4 } from "uuid";
import pool from "../config/db.js";
import { generateOtp } from "../util/secureRandom.js";
import { assertOtpQuota } from "../util/otpQuota.js";
import { maskEmail, maskPhone, otpForLog } from "../util/devOtp.js";
import { sendSmsService } from "../services/sms.js";
import { sendEmailService } from "./mail.js";
import { buildVerificationCodeEmail } from "../services/accountEmails.js";
import { normalizeStorefrontPhone } from "./storefront.js";

const OTP_TTL_MS = 10 * 60 * 1000;
const TOKEN_TTL_MS = 30 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

const contactError = (message) => {
    const err = new Error(message);
    err.isContactOtp = true;
    return err;
};

const hashOtp = (purpose, target, code) =>
    crypto
        .createHash("sha256")
        .update(`${process.env.OTP_SECRET || "ims-email-otp"}:${purpose}:${target}:${code}`)
        .digest("hex");

export const normalizeTenantEmail = (email) => String(email || "").trim().toLowerCase();

const emailPurpose = (tenantId) => `temail:${tenantId}`;
const phonePurpose = (tenantId) => `tphone:${tenantId}`;

function assertValidEmail(email) {
    if (!email) throw contactError("Email is required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw contactError("Enter a valid email address.");
    if (email.endsWith("@otp.shopynn.local")) throw contactError("Enter a real email address.");
}

function assertValidPhone(digits) {
    if (!digits || digits.length < 10 || digits.length > 15) {
        throw contactError("Enter a valid mobile number.");
    }
}

async function loadTenant(tenantId) {
    const id = String(tenantId || "").trim();
    if (!id) throw contactError("Tenant id required.");
    const res = await pool.query(`SELECT id, email, phone FROM tenants WHERE id = $1`, [id]);
    if (!res.rowCount) throw contactError("Tenant not found.");
    return res.rows[0];
}

function phoneCandidates(normalized) {
    const values = [normalized];
    if (normalized.startsWith("233") && normalized.length === 12) values.push(`0${normalized.slice(3)}`);
    return values;
}

async function assertPhoneAvailable(tenantId, normalized) {
    const taken = await pool.query(
        `SELECT id FROM tenants
         WHERE id <> $1
           AND regexp_replace(coalesce(phone, ''), '\\D', '', 'g') = ANY($2::text[])
         LIMIT 1`,
        [tenantId, phoneCandidates(normalized)]
    );
    if (taken.rowCount) throw contactError("Another shop already uses this phone number.");
}

async function assertResendWait(target, purpose) {
    const recent = await pool.query(
        `SELECT created_at FROM email_verification_codes
         WHERE lower(email) = $1 AND purpose = $2
         ORDER BY created_at DESC LIMIT 1`,
        [target, purpose]
    );
    if (!recent.rowCount) return;
    const elapsed = Date.now() - new Date(recent.rows[0].created_at).getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
        const retryAfter = Math.max(1, Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000));
        throw contactError(`Please wait ${retryAfter}s before requesting another code.`);
    }
}

async function storeCode(target, purpose, code) {
    await pool.query(
        `INSERT INTO email_verification_codes (id, email, purpose, code_hash, attempts, expires_at, created_at)
         VALUES ($1, $2, $3, $4, 0, $5, now())`,
        [uuidv4(), target, purpose, hashOtp(purpose, target, code), new Date(Date.now() + OTP_TTL_MS)]
    );
}

const sent = (extra) => ({
    expires_in_seconds: Math.floor(OTP_TTL_MS / 1000),
    resend_cooldown_seconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
    ...extra,
});

export async function sendTenantContactEmailOtp({ tenantId, email }) {
    const tenant = await loadTenant(tenantId);
    const normalized = normalizeTenantEmail(email);
    assertValidEmail(normalized);
    if (normalized === normalizeTenantEmail(tenant.email)) {
        throw contactError("That is already this shop's email.");
    }
    const purpose = emailPurpose(tenant.id);
    await assertResendWait(normalized, purpose);
    await assertOtpQuota(normalized);
    const code = generateOtp();
    await storeCode(normalized, purpose, code);
    sendEmailService({
        sender_name: "Shopynn",
        receipient: normalized,
        from: "noreply",
        ...buildVerificationCodeEmail({ purpose: "tenant_contact_email", code }),
    }).catch((err) => {
        console.info(
            `[tenant contact email OTP] email=${maskEmail(normalized)} code=${otpForLog(code)} mail=${err?.message || "n/a"}`
        );
    });
    return sent({ email: normalized });
}

export async function sendTenantContactPhoneOtp({ tenantId, phone }) {
    const tenant = await loadTenant(tenantId);
    const normalized = normalizeStorefrontPhone(phone);
    assertValidPhone(normalized);
    if (normalized === normalizeStorefrontPhone(tenant.phone)) {
        throw contactError("That is already this shop's phone number.");
    }
    await assertPhoneAvailable(tenant.id, normalized);
    const purpose = phonePurpose(tenant.id);
    await assertResendWait(normalized, purpose);
    await assertOtpQuota(normalized);
    const code = generateOtp();
    await storeCode(normalized, purpose, code);
    const sms = await sendSmsService({
        to: normalized,
        message: `Your Shopynn code to confirm this shop phone number is ${code}. It expires in 10 minutes.`,
    });
    if (!sms.ok) {
        console.info(
            `[tenant contact phone OTP] phone=${maskPhone(normalized)} code=${otpForLog(code)} sms=${sms.error || "n/a"}`
        );
    }
    return sent({ phone: normalized, sms_sent: Boolean(sms.ok) });
}

async function verifyCode({ tenantId, target, purpose, otp, invalidMessage }) {
    const code = String(otp || "").trim();
    if (!/^\d{6}$/.test(code)) throw contactError("Enter the 6-digit code.");
    const rowRes = await pool.query(
        `SELECT id, code_hash, attempts, expires_at
         FROM email_verification_codes
         WHERE lower(email) = $1 AND purpose = $2 AND verified_at IS NULL
         ORDER BY created_at DESC
         LIMIT 1`,
        [target, purpose]
    );
    if (!rowRes.rowCount) throw contactError("No active verification code. Request a new code.");
    const row = rowRes.rows[0];
    if (new Date(row.expires_at).getTime() < Date.now()) {
        throw contactError("This code has expired. Request a new code.");
    }
    if (Number(row.attempts) >= MAX_ATTEMPTS) {
        throw contactError("Too many attempts. Request a new code.");
    }
    await pool.query(`UPDATE email_verification_codes SET attempts = attempts + 1 WHERE id = $1`, [row.id]);
    if (hashOtp(purpose, target, code) !== row.code_hash) throw contactError(invalidMessage);
    const verificationToken = uuidv4().replace(/-/g, "");
    await pool.query(
        `UPDATE email_verification_codes
         SET verified_at = now(), verification_token = $2, expires_at = $3
         WHERE id = $1`,
        [row.id, verificationToken, new Date(Date.now() + TOKEN_TTL_MS)]
    );
    return verificationToken;
}

export async function verifyTenantContactEmailOtp({ tenantId, email, otp }) {
    const tenant = await loadTenant(tenantId);
    const normalized = normalizeTenantEmail(email);
    assertValidEmail(normalized);
    if (normalized === normalizeTenantEmail(tenant.email)) {
        throw contactError("That is already this shop's email.");
    }
    const verification_token = await verifyCode({
        tenantId: tenant.id,
        target: normalized,
        purpose: emailPurpose(tenant.id),
        otp,
        invalidMessage: "Incorrect code. Check the email and try again.",
    });
    return { email: normalized, verification_token };
}

export async function verifyTenantContactPhoneOtp({ tenantId, phone, otp }) {
    const tenant = await loadTenant(tenantId);
    const normalized = normalizeStorefrontPhone(phone);
    assertValidPhone(normalized);
    if (normalized === normalizeStorefrontPhone(tenant.phone)) {
        throw contactError("That is already this shop's phone number.");
    }
    await assertPhoneAvailable(tenant.id, normalized);
    const verification_token = await verifyCode({
        tenantId: tenant.id,
        target: normalized,
        purpose: phonePurpose(tenant.id),
        otp,
        invalidMessage: "Incorrect code. Check the SMS and try again.",
    });
    return { phone: normalized, verification_token };
}

/** Returns the proof row id when the token matches this tenant and contact. */
export async function assertTenantContactProof({ tenantId, kind, value, token }) {
    const normalized = kind === "phone" ? normalizeStorefrontPhone(value) : normalizeTenantEmail(value);
    const purpose = kind === "phone" ? phonePurpose(tenantId) : emailPurpose(tenantId);
    const proof = String(token || "").trim();
    const missing =
        kind === "phone"
            ? "Verify the new phone number with the code we sent before saving."
            : "Verify the new email with the code we sent before saving.";
    if (!proof) throw contactError(missing);
    const res = await pool.query(
        `SELECT id, expires_at
         FROM email_verification_codes
         WHERE lower(email) = $1
           AND purpose = $2
           AND verification_token = $3
           AND verified_at IS NOT NULL
         ORDER BY verified_at DESC
         LIMIT 1`,
        [normalized, purpose, proof]
    );
    if (!res.rowCount) throw contactError(missing);
    if (new Date(res.rows[0].expires_at).getTime() < Date.now()) {
        throw contactError("That verification has expired. Request a new code.");
    }
    return res.rows[0].id;
}

export async function consumeTenantContactProof(id) {
    if (!id) return;
    await pool.query(`UPDATE email_verification_codes SET verification_token = NULL WHERE id = $1`, [id]);
}
