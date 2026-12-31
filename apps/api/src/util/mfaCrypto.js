import crypto from "node:crypto";

const keyBytes = () => {
    const material = String(process.env.MFA_ENCRYPTION_KEY || process.env.JWT_SECRET || "").trim();
    if (!material) {
        const err = new Error("MFA encryption key is not configured.");
        err.status = 500;
        throw err;
    }
    return crypto.scryptSync(material, "shopynn-mfa-v1", 32);
};

/** AES-256-GCM. Stored as base64(iv + tag + ciphertext). */
export function encryptMfaSecret(plain) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", keyBytes(), iv);
    const encrypted = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

export function decryptMfaSecret(payload) {
    const raw = Buffer.from(String(payload || ""), "base64");
    if (raw.length < 29) throw new Error("Invalid MFA secret.");
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyBytes(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
