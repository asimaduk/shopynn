import crypto from "crypto";
import { getVasService } from "./hubtelVasCatalog.js";

const CS_BASE = (process.env.HUBTEL_VAS_CS_BASE || "https://cs.hubtel.com/commissionservices").replace(/\/$/, "");
const STATUS_BASE = (
    process.env.HUBTEL_VAS_STATUS_BASE || "https://api-txnstatus.hubtel.com/transactions"
).replace(/\/$/, "");
const ACCOUNT = String(process.env.HUBTEL_VAS_ACCOUNT || "").trim();
const CLIENT_ID = String(process.env.HUBTEL_VAS_CLIENT_ID || "").trim();
const CLIENT_SECRET = String(process.env.HUBTEL_VAS_CLIENT_SECRET || "").trim();
const CALLBACK_URL =
    process.env.HUBTEL_VAS_CALLBACK_URL ||
    (process.env.API_PUBLIC_URL
        ? `${String(process.env.API_PUBLIC_URL).replace(/\/$/, "")}/api/webhooks/hubtel/vas`
        : "");

export function isHubtelVasConfigured() {
    return Boolean(ACCOUNT && CLIENT_ID && CLIENT_SECRET);
}

export function getVasCallbackUrl() {
    return CALLBACK_URL;
}

function basicAuthHeader() {
    const token = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
    return `Basic ${token}`;
}

function money(n) {
    return Math.round(Number(n) * 100) / 100;
}

async function hubtelFetch(url, options = {}) {
    const res = await fetch(url, {
        ...options,
        headers: {
            Accept: "application/json",
            Authorization: basicAuthHeader(),
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...(options.headers || {}),
        },
    });
    const text = await res.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        json = { Message: text, ResponseCode: String(res.status) };
    }
    return { ok: res.ok, status: res.status, json };
}

function stubInquire(serviceCode, destination) {
    // Mirror Hubtel's Display/Value/Amount inquiry shapes for local testing.
    if (serviceCode === "ECG") {
        return {
            ResponseCode: "0000",
            Message: "Successful (stub)",
            Data: [
                { Display: `STUB CUSTOMER A (${destination})`, Value: "P1910099999", Amount: 0 },
                { Display: "STUB CUSTOMER B (24911947992)", Value: "24911947992", Amount: 0 },
            ],
            _stub: true,
        };
    }
    if (serviceCode === "GHANA_WATER") {
        return {
            ResponseCode: "0000",
            Message: "Successful (stub)",
            Data: [
                { Display: "name", Value: "STUB WATER CUSTOMER", Amount: 0 },
                { Display: "amountDue", Value: "25.00", Amount: 25 },
                { Display: "minimumAmount", Value: "1.00", Amount: 1 },
                { Display: "sessionId", Value: `stub-session-${destination}`, Amount: 0 },
            ],
            _stub: true,
        };
    }
    const amountDue = ["DSTV", "GOTV", "TELECEL_POSTPAID", "TELECEL_BROADBAND"].includes(serviceCode)
        ? 15
        : 0;
    return {
        ResponseCode: "0000",
        Message: "Successful (stub)",
        Data: [
            { Display: "name", Value: `Stub Customer (${destination})`, Amount: 0 },
            { Display: "amountDue", Value: amountDue.toFixed(2), Amount: amountDue },
            { Display: "account", Value: destination, Amount: 0 },
            ...(amountDue > 0
                ? [{ Display: "minimumAmount", Value: "1.00", Amount: 1 }]
                : []),
        ],
        _stub: true,
    };
}

function stubBundles(serviceCode) {
    return {
        ResponseCode: "0000",
        Message: "Successful (stub)",
        Data: [
            { Display: "Stub Bundle S", Value: "stub_bundle_s", Amount: 5 },
            { Display: "Stub Bundle M", Value: "stub_bundle_m", Amount: 10 },
            { Display: "Stub Bundle L", Value: "stub_bundle_l", Amount: 20 },
        ],
        _stub: true,
        serviceCode,
    };
}

function stubPurchase({ destination, amount, clientReference, serviceCode, bundle }) {
    const immediate = !["ECG", "DSTV", "GOTV", "GHANA_WATER"].includes(serviceCode);
    const token =
        serviceCode === "ECG"
            ? Array.from({ length: 20 }, () => Math.floor(Math.random() * 10)).join("")
            : undefined;
    if (immediate) {
        return {
            ResponseCode: "0000",
            Message: "Transaction Successful (stub)",
            Data: {
                TransactionId: `stub-${crypto.randomBytes(8).toString("hex")}`,
                ClientReference: clientReference,
                Amount: amount,
                Charges: 0,
                AmountAfterCharges: amount,
                Description: `${serviceCode} stub`,
                Meta: {
                    Token: token,
                    Commission: String(money(amount * (getVasService(serviceCode)?.commissionRate || 0.05))),
                    Bundle: bundle || "",
                },
            },
            _stub: true,
        };
    }
    return {
        ResponseCode: "0001",
        Message: "Transaction pending. Expect callback request for final state. (stub)",
        Data: {
            TransactionId: `stub-${crypto.randomBytes(8).toString("hex")}`,
            ClientReference: clientReference,
            Amount: amount,
            Meta: { Commission: "0.0000", Bundle: bundle || "" },
        },
        _stub: true,
        _stubPending: true,
        destination,
        serviceCode,
        token,
    };
}

/**
 * Account / meter inquiry (GET ?destination=&mobile=).
 */
export async function inquireDestination(serviceCode, destination, { mobile } = {}) {
    const service = getVasService(serviceCode);
    if (!service) {
        const err = new Error("Unknown VAS service.");
        err.status = 400;
        throw err;
    }
    const dest = String(destination || "").trim();
    if (!dest) {
        const err = new Error("Destination is required.");
        err.status = 400;
        throw err;
    }
    let mob = String(mobile || "").replace(/\D/g, "");
    if (mob.startsWith("233") && mob.length >= 12) mob = `0${mob.slice(3)}`;
    else if (mob.length === 9) mob = `0${mob}`;
    mob = mob.slice(0, 10);
    if (service.inquiryRequiresMobile) {
        if (!/^0\d{9}$/.test(mob)) {
            const err = new Error("Enter a valid 10-digit Ghana mobile number (e.g. 024XXXXXXX).");
            err.status = 400;
            throw err;
        }
    }
    if (!isHubtelVasConfigured()) {
        return stubInquire(service.code, dest);
    }
    const qs = new URLSearchParams({ destination: dest });
    if (mob) qs.set("mobile", mob);
    const url = `${CS_BASE}/${encodeURIComponent(ACCOUNT)}/${service.serviceId}?${qs.toString()}`;
    const { json } = await hubtelFetch(url, { method: "GET" });
    return json;
}

/**
 * List bundles for data / TV / broadband services.
 */
export async function listBundles(serviceCode, destination) {
    const service = getVasService(serviceCode);
    if (!service) {
        const err = new Error("Unknown VAS service.");
        err.status = 400;
        throw err;
    }
    const dest = String(destination || "").trim();
    if (!dest) {
        const err = new Error("Destination is required.");
        err.status = 400;
        throw err;
    }
    if (!isHubtelVasConfigured()) {
        return stubBundles(service.code);
    }
    const url = `${CS_BASE}/${encodeURIComponent(ACCOUNT)}/${service.serviceId}?destination=${encodeURIComponent(dest)}`;
    const { json } = await hubtelFetch(url, { method: "GET" });
    return json;
}

/**
 * Purchase / vend.
 */
export async function purchaseCommissionService({
    serviceCode,
    destination,
    amount,
    clientReference,
    bundle,
    sessionId,
    callbackUrl,
}) {
    const service = getVasService(serviceCode);
    if (!service) {
        const err = new Error("Unknown VAS service.");
        err.status = 400;
        throw err;
    }
    const dest = String(destination || "").trim();
    const amt = money(amount);
    const ref = String(clientReference || "").trim();
    if (!dest || !ref || !(amt > 0)) {
        const err = new Error("Destination, amount and client reference are required.");
        err.status = 400;
        throw err;
    }

    if (!isHubtelVasConfigured()) {
        return stubPurchase({
            destination: dest,
            amount: amt,
            clientReference: ref,
            serviceCode: service.code,
            bundle,
        });
    }

    const url = `${CS_BASE}/${encodeURIComponent(ACCOUNT)}/${service.serviceId}`;
    const extradata = { bundle: bundle ? String(bundle) : "" };
    if (sessionId) extradata.SessionId = String(sessionId);
    const body = {
        Destination: dest,
        Amount: amt,
        CallbackUrl: callbackUrl || CALLBACK_URL,
        ClientReference: ref,
        Extradata: extradata,
    };
    const { json, status } = await hubtelFetch(url, {
        method: "POST",
        body: JSON.stringify(body),
    });
    if (!json) {
        const err = new Error(`VAS purchase failed (HTTP ${status}).`);
        err.status = 502;
        throw err;
    }
    return json;
}

/**
 * Transaction status check by clientReference.
 */
export async function checkTransactionStatus(clientReference) {
    const ref = String(clientReference || "").trim();
    if (!ref) {
        const err = new Error("Client reference is required.");
        err.status = 400;
        throw err;
    }
    if (!isHubtelVasConfigured()) {
        return {
            responseCode: "0000",
            message: "Successful (stub)",
            data: {
                status: "Paid",
                clientReference: ref,
                transactionId: `stub-status-${ref.slice(-8)}`,
            },
            _stub: true,
        };
    }
    const url = `${STATUS_BASE}/${encodeURIComponent(ACCOUNT)}/status?clientReference=${encodeURIComponent(ref)}`;
    const { json } = await hubtelFetch(url, { method: "GET" });
    return json;
}

export function parseHubtelResponseCode(payload) {
    return String(payload?.ResponseCode ?? payload?.responseCode ?? "").trim();
}

export function extractHubtelMeta(payload) {
    const data = payload?.Data ?? payload?.data ?? {};
    const meta = data?.Meta ?? data?.meta ?? {};
    return {
        transactionId: data?.TransactionId || data?.transactionId || null,
        clientReference: data?.ClientReference || data?.clientReference || null,
        amount: data?.Amount ?? data?.amount ?? null,
        token: meta?.Token || meta?.token || null,
        commission: meta?.Commission != null ? Number(meta.Commission) : null,
        description: data?.Description || data?.description || payload?.Message || payload?.message || null,
        status: data?.status || data?.Status || null,
        rawData: data,
        meta,
    };
}
