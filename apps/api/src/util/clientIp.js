import crypto from "node:crypto";
import net from "node:net";

/** Header the Next.js web proxy sets to the real browser IP. */
export const CLIENT_IP_HEADER = "x-client-ip";
/** Shared secret between apps/web and apps/api (INTERNAL_PROXY_SECRET). */
export const INTERNAL_PROXY_SECRET_HEADER = "x-internal-proxy-secret";

const MAX_IP_LENGTH = 64;

const readHeader = (req, name) => {
    const value = typeof req?.get === "function" ? req.get(name) : req?.headers?.[name];
    return Array.isArray(value) ? value[0] : value;
};

/** Compares fixed-length digests so the comparison never leaks the secret's length. */
const secretMatches = (provided, expected) => {
    if (!provided || !expected) return false;
    const a = crypto.createHash("sha256").update(String(provided), "utf8").digest();
    const b = crypto.createHash("sha256").update(String(expected), "utf8").digest();
    return crypto.timingSafeEqual(a, b);
};

/** Returns a valid IP literal from a forwarded header, or null. Rejects lists and junk. */
const validForwardedIp = (value) => {
    const ip = String(value ?? "").trim();
    if (!ip || ip.length > MAX_IP_LENGTH) return null;
    return net.isIP(ip) ? ip : null;
};

/**
 * Real client IP for rate limits and audit/session logs.
 *
 * X-Client-IP is trusted only when X-Internal-Proxy-Secret matches INTERNAL_PROXY_SECRET.
 * Anything else (mobile apps, direct callers, spoofed headers, a missing or unset secret)
 * falls back to req.ip, which Express derives from the single Railway proxy hop.
 */
export const getClientIp = (req) => {
    const expected = String(process.env.INTERNAL_PROXY_SECRET || "").trim();
    if (expected) {
        const provided = readHeader(req, INTERNAL_PROXY_SECRET_HEADER);
        if (secretMatches(provided, expected)) {
            const forwarded = validForwardedIp(readHeader(req, CLIENT_IP_HEADER));
            if (forwarded) return forwarded;
        }
    }
    return req?.ip ?? null;
};
