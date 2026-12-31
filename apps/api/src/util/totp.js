import crypto from "node:crypto";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;
const DIGITS = 6;

export const randomBase32Secret = (bytes = 20) => base32Encode(crypto.randomBytes(bytes));

export function base32Encode(buffer) {
    let bits = 0;
    let value = 0;
    let output = "";
    for (const byte of buffer) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += BASE32[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
    return output;
}

export function base32Decode(input) {
    const cleaned = String(input || "")
        .toUpperCase()
        .replace(/=+$/g, "")
        .replace(/[^A-Z2-7]/g, "");
    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const char of cleaned) {
        const idx = BASE32.indexOf(char);
        if (idx < 0) continue;
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(bytes);
}

const hotp = (secret, counter) => {
    const key = base32Decode(secret);
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac("sha1", key).update(buf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const bin =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff);
    return String(bin % 10 ** DIGITS).padStart(DIGITS, "0");
};

/** Current 6-digit code. Exported for tests. */
export const totpCode = (secret, atMs = Date.now()) => hotp(secret, Math.floor(atMs / 1000 / STEP_SECONDS));

/** Accepts the current step and one step either side, to allow for clock skew. */
export function verifyTotp(secret, code, atMs = Date.now()) {
    const given = String(code || "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(given) || !secret) return false;
    const counter = Math.floor(atMs / 1000 / STEP_SECONDS);
    for (const delta of [-1, 0, 1]) {
        const expected = hotp(secret, counter + delta);
        if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given))) return true;
    }
    return false;
}

export const otpauthUri = ({ secret, email, issuer = "Shopynn" }) => {
    const label = encodeURIComponent(`${issuer}:${email}`);
    const params = new URLSearchParams({
        secret,
        issuer,
        algorithm: "SHA1",
        digits: String(DIGITS),
        period: String(STEP_SECONDS),
    });
    return `otpauth://totp/${label}?${params.toString()}`;
};
