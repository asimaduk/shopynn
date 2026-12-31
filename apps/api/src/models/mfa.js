import crypto from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import pool from "../config/db.js";
import { signUserToken } from "../util/authToken.js";
import { isSuperAdminUser } from "../util/roleGrants.js";
import { isDemoTenantId } from "../utils/demoTenant.js";
import { decryptMfaSecret, encryptMfaSecret } from "../util/mfaCrypto.js";
import { otpauthUri, randomBase32Secret, verifyTotp } from "../util/totp.js";
import QRCode from "qrcode";

const RECOVERY_COUNT = 8;
const SETUP_MINUTES = 10;
const CHALLENGE_TTL = "5m";

const fail = (message, status = 400, code) => {
    const err = new Error(message);
    err.status = status;
    if (code) err.code = code;
    return err;
};

const recoveryCode = () => {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const chars = Array.from(crypto.randomBytes(8), (b) => alphabet[b % alphabet.length]);
    return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
};

const normalizeRecovery = (value) => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

async function loadUser(userId) {
    const r = await pool.query(
        `SELECT id, email, tenant_id, warehouse_id, is_active, deleted,
                mfa_enabled, mfa_secret, mfa_pending_secret, mfa_pending_expires_at, mfa_recovery_hashes
         FROM users WHERE id = $1`,
        [userId]
    );
    return r.rows[0] || null;
}

async function assertOwnerCanManage(user) {
    if (!user || user.deleted) throw fail("Not found.", 404);
    if (await isDemoTenantId(user.tenant_id, pool)) {
        throw fail("This action is disabled in the live demo.", 403, "DEMO_ACTION_BLOCKED");
    }
    if (!(await isSuperAdminUser(user.id, user.tenant_id))) {
        throw fail("Only the shop owner can manage two-factor sign-in.", 403);
    }
}

async function consumeRecoveryCode(user, code) {
    const hashes = Array.isArray(user.mfa_recovery_hashes) ? user.mfa_recovery_hashes : [];
    const normalized = normalizeRecovery(code);
    if (normalized.length < 8) return false;
    for (let i = 0; i < hashes.length; i += 1) {
        if (await bcrypt.compare(normalized, hashes[i])) {
            const next = hashes.filter((_, idx) => idx !== i);
            await pool.query(
                `UPDATE users SET mfa_recovery_hashes = $1::jsonb, updated_at = now() WHERE id = $2`,
                [JSON.stringify(next), user.id]
            );
            return true;
        }
    }
    return false;
}

async function codeAccepted(user, code, secretCipher) {
    if (!secretCipher) return false;
    const secret = decryptMfaSecret(secretCipher);
    if (verifyTotp(secret, code)) return true;
    return consumeRecoveryCode(user, code);
}

export async function getMfaStatusService(userId) {
    const user = await loadUser(userId);
    if (!user) throw fail("Not found.", 404);
    const owner = await isSuperAdminUser(user.id, user.tenant_id);
    const demo = await isDemoTenantId(user.tenant_id, pool);
    return {
        enabled: Boolean(user.mfa_enabled),
        available: owner && !demo,
        recovery_codes_remaining: Array.isArray(user.mfa_recovery_hashes) ? user.mfa_recovery_hashes.length : 0,
    };
}

export async function startMfaSetupService(userId) {
    const user = await loadUser(userId);
    await assertOwnerCanManage(user);
    if (user.mfa_enabled) throw fail("Two-factor sign-in is already on.");
    const secret = randomBase32Secret();
    await pool.query(
        `UPDATE users
         SET mfa_pending_secret = $1, mfa_pending_expires_at = now() + make_interval(mins => $2), updated_at = now()
         WHERE id = $3`,
        [encryptMfaSecret(secret), SETUP_MINUTES, user.id]
    );
    const otpauthUrl = otpauthUri({ secret, email: user.email });
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 240, errorCorrectionLevel: "M" });
    return {
        secret,
        otpauth_url: otpauthUrl,
        qr_data_url: qrDataUrl,
        expires_in_minutes: SETUP_MINUTES,
    };
}

export async function enableMfaService(userId, code) {
    const user = await loadUser(userId);
    await assertOwnerCanManage(user);
    if (user.mfa_enabled) throw fail("Two-factor sign-in is already on.");
    if (!user.mfa_pending_secret || !user.mfa_pending_expires_at || new Date(user.mfa_pending_expires_at) < new Date()) {
        throw fail("Start setup again, then enter the code from your authenticator app.");
    }
    const secret = decryptMfaSecret(user.mfa_pending_secret);
    if (!verifyTotp(secret, code)) throw fail("That code is not valid. Try the current code from your authenticator app.");

    const plainCodes = Array.from({ length: RECOVERY_COUNT }, recoveryCode);
    const hashes = [];
    for (const plain of plainCodes) {
        hashes.push(await bcrypt.hash(normalizeRecovery(plain), 10));
    }
    await pool.query(
        `UPDATE users
         SET mfa_enabled = true,
             mfa_secret = mfa_pending_secret,
             mfa_pending_secret = NULL,
             mfa_pending_expires_at = NULL,
             mfa_recovery_hashes = $1::jsonb,
             updated_at = now()
         WHERE id = $2`,
        [JSON.stringify(hashes), user.id]
    );
    return { enabled: true, recovery_codes: plainCodes };
}

export async function disableMfaService(userId, { password, code }) {
    const user = await loadUser(userId);
    await assertOwnerCanManage(user);
    if (!user.mfa_enabled) throw fail("Two-factor sign-in is already off.");
    const row = await pool.query(`SELECT password FROM users WHERE id = $1`, [userId]);
    const ok = row.rows[0]?.password && (await bcrypt.compare(String(password || ""), row.rows[0].password));
    if (!ok) throw fail("Password is incorrect.", 403);
    if (!(await codeAccepted(user, code, user.mfa_secret))) {
        throw fail("That code is not valid.");
    }
    await pool.query(
        `UPDATE users
         SET mfa_enabled = false, mfa_secret = NULL, mfa_pending_secret = NULL,
             mfa_pending_expires_at = NULL, mfa_recovery_hashes = '[]'::jsonb, updated_at = now()
         WHERE id = $1`,
        [userId]
    );
    return { enabled: false };
}

export function issueMfaChallenge(userId) {
    return jwt.sign({ id: userId, purpose: "mfa_login" }, process.env.JWT_SECRET, { expiresIn: CHALLENGE_TTL });
}

export async function userRequiresMfa(userId) {
    const r = await pool.query(`SELECT mfa_enabled FROM users WHERE id = $1`, [userId]);
    return Boolean(r.rows[0]?.mfa_enabled);
}

export async function verifyMfaLoginService({ mfaToken, code }) {
    let decoded;
    try {
        decoded = jwt.verify(String(mfaToken || ""), process.env.JWT_SECRET);
    } catch {
        throw fail("That sign-in step expired. Sign in again.", 401, "MFA_EXPIRED");
    }
    if (decoded?.purpose !== "mfa_login" || !decoded?.id) {
        throw fail("That sign-in step expired. Sign in again.", 401, "MFA_EXPIRED");
    }
    const user = await loadUser(decoded.id);
    if (!user || !user.is_active || user.deleted || !user.mfa_enabled) {
        throw fail("That sign-in step expired. Sign in again.", 401, "MFA_EXPIRED");
    }
    if (!(await codeAccepted(user, code, user.mfa_secret))) {
        throw fail("That code is not valid.", 401, "MFA_INVALID");
    }
    const token = await signUserToken(user);
    await pool.query(`UPDATE users SET last_login = $1 WHERE id = $2`, [new Date(), user.id]);
    return { token };
}
