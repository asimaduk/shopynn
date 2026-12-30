/**
 * SMS send via configured provider.
 *
 * Hubtel (recommended for Ghana):
 *   SMS_PROVIDER=hubtel
 *   SMS_CLIENT_ID=...          # or SMS_API_KEY
 *   SMS_CLIENT_SECRET=...      # or SMS_API_SECRET
 *   SMS_SENDER_ID=Shopynn      # approved sender ID
 *   SMS_HUBTEL_URL=https://sms.hubtel.com/v1/messages/send  # optional override
 *
 * Hubtel send uses GET with clientid/clientsecret/from/to/content query params
 * (same shape as Hubtel's account test URL on sms.hubtel.com).
 *
 * Shared notification-service (required from 1 Jan 2027: Hubtel only accepts its whitelisted IPs):
 *   SMS_PROVIDER=notify
 *   NOTIFY_URL=https://...     # notification-service base URL
 *   NOTIFY_API_KEY=...         # this project's key (SHOPYNN_API_KEY on that service)
 *   SMS_SENDER_ID=Shopynn
 *
 * Placeholders (not implemented yet):
 *   SMS_PROVIDER=africastalking|twilio
 */

const HUBTEL_DEFAULT_URL = "https://sms.hubtel.com/v1/messages/send";

function providerName() {
    return String(process.env.SMS_PROVIDER || "")
        .trim()
        .toLowerCase();
}

function hubtelClientId() {
    return String(process.env.SMS_CLIENT_ID || process.env.SMS_API_KEY || "").trim();
}

function hubtelClientSecret() {
    return String(process.env.SMS_CLIENT_SECRET || process.env.SMS_API_SECRET || "").trim();
}

function senderId() {
    return String(process.env.SMS_SENDER_ID || "").trim();
}

function notifyUrl() {
    return String(process.env.NOTIFY_URL || "").trim().replace(/\/+$/, "");
}

function notifyApiKey() {
    return String(process.env.NOTIFY_API_KEY || "").trim();
}

/** Normalize to digits; convert Ghana local 0XXXXXXXXX → 233XXXXXXXXX. */
export function normalizeSmsPhone(raw) {
    let digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.startsWith("0") && digits.length === 10) digits = `233${digits.slice(1)}`;
    if (digits.length === 9) digits = `233${digits}`;
    return digits;
}

export function isSmsConfigured() {
    const provider = providerName();
    if (!provider) return false;
    if (provider === "hubtel") {
        return Boolean(hubtelClientId() && hubtelClientSecret() && senderId());
    }
    if (provider === "notify") {
        return Boolean(notifyUrl() && notifyApiKey() && senderId());
    }
    // Future providers: require at least an API key so callers can detect intent.
    return Boolean(String(process.env.SMS_API_KEY || "").trim());
}

async function sendViaHubtel({ to, message }) {
    const clientId = hubtelClientId();
    const clientSecret = hubtelClientSecret();
    const from = senderId();
    const phone = normalizeSmsPhone(to);
    if (!phone) return { ok: false, error: "Missing phone number", provider: "hubtel" };
    if (!from) return { ok: false, error: "SMS_SENDER_ID is not set", provider: "hubtel" };
    if (!clientId || !clientSecret) {
        return { ok: false, error: "Hubtel client id/secret not set", provider: "hubtel" };
    }

    const base = String(process.env.SMS_HUBTEL_URL || HUBTEL_DEFAULT_URL).trim() || HUBTEL_DEFAULT_URL;
    const url = new URL(base);
    // Match Hubtel liaison test URL: clientid/clientsecret/from/to/content as query params.
    url.searchParams.set("clientid", clientId);
    url.searchParams.set("clientsecret", clientSecret);
    url.searchParams.set("from", from);
    url.searchParams.set("to", phone);
    url.searchParams.set("content", message);

    let res;
    try {
        res = await fetch(url.toString(), {
            method: "GET",
            headers: {
                Accept: "application/json",
            },
        });
    } catch (e) {
        return {
            ok: false,
            provider: "hubtel",
            error: e?.message || "Hubtel request failed",
        };
    }

    let data = null;
    const text = await res.text();
    try {
        data = text ? JSON.parse(text) : null;
    } catch {
        data = { raw: text };
    }

    // Hubtel often returns HTTP 201 / 200 with status 0 on success.
    const statusCode = data?.status ?? data?.Status ?? data?.statusCode;
    const successHttp = res.ok || res.status === 201;
    const successBody =
        statusCode === 0 ||
        statusCode === "0" ||
        String(data?.statusDescription || data?.StatusDescription || "")
            .toLowerCase()
            .includes("success");

    if (successHttp && (successBody || statusCode == null)) {
        return {
            ok: true,
            provider: "hubtel",
            id: String(data?.messageId || data?.MessageId || data?.rate || "") || undefined,
            raw: data,
        };
    }

    const errMsg =
        data?.statusDescription ||
        data?.StatusDescription ||
        data?.message ||
        data?.Message ||
        text ||
        `Hubtel SMS failed (HTTP ${res.status})`;

    return {
        ok: false,
        provider: "hubtel",
        error: String(errMsg).slice(0, 300),
        raw: data,
    };
}

/** Not retried: after a timeout the text may already have gone out. */
async function sendViaNotify({ to, message }) {
    const provider = "notify";
    const phone = normalizeSmsPhone(to);
    if (!phone) return { ok: false, error: "Missing phone number", provider };

    try {
        const res = await fetch(`${notifyUrl()}/v1/sms`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${notifyApiKey()}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ to: phone, message, from: senderId() }),
            signal: AbortSignal.timeout(15_000),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success) {
            return { ok: true, provider, id: data.messageId || undefined, raw: data };
        }
        return {
            ok: false,
            provider,
            error: String(data?.error || `SMS failed (HTTP ${res.status})`).slice(0, 300),
            raw: data,
        };
    } catch (e) {
        return { ok: false, provider, error: e?.message || "Notification service request failed" };
    }
}

/**
 * @param {{ to: string, message: string }} payload
 * @returns {Promise<{ ok: boolean, provider?: string, id?: string, error?: string }>}
 */
export async function sendSmsService({ to, message }) {
    const phone = String(to || "").trim();
    const body = String(message || "").trim();
    if (!phone) return { ok: false, error: "Missing phone number" };
    if (!body) return { ok: false, error: "Missing message" };

    try {
        const { getRequestContext } = await import("../util/requestContext.js");
        const { isDemoTenantId } = await import("../utils/demoTenant.js");
        const tenantId = getRequestContext()?.tenantId;
        if (tenantId) {
            const { default: pool } = await import("../config/db.js");
            if (await isDemoTenantId(tenantId, pool)) {
                console.info("[sms] suppressed outbound SMS for demo tenant");
                return { ok: true, provider: "demo-suppressed", id: "demo-suppressed" };
            }
        }
    } catch {
        /* ignore — send normally */
    }

    const provider = providerName();
    if (!provider) {
        return { ok: false, error: "SMS not configured" };
    }

    if (provider === "hubtel") {
        if (!isSmsConfigured()) {
            return { ok: false, error: "SMS not configured" };
        }
        return sendViaHubtel({ to: phone, message: body });
    }

    if (provider === "notify") {
        if (!isSmsConfigured()) {
            return { ok: false, error: "SMS not configured" };
        }
        return sendViaNotify({ to: phone, message: body });
    }

    if (provider === "africastalking" || provider === "twilio") {
        return {
            ok: false,
            error: `SMS provider "${provider}" is not implemented yet. Use hubtel.`,
            provider,
        };
    }

    return { ok: false, error: `Unknown SMS provider "${provider}"` };
}

export default { sendSmsService, isSmsConfigured, normalizeSmsPhone };
