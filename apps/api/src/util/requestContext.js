import { AsyncLocalStorage } from "node:async_hooks";
import { getClientIp } from "./clientIp.js";

const storage = new AsyncLocalStorage();

const header = (req, name, max) => {
    const value = String(req.get(name) || "").trim();
    return value ? value.slice(0, max) : null;
};

/** Makes the caller's IP and device headers available to services that don't receive `req`. */
export const requestContextMiddleware = (req, _res, next) => {
    const clientIp = getClientIp(req);
    storage.run(
        {
            ip: clientIp ? String(clientIp).slice(0, 64) : null,
            userAgent: header(req, "user-agent", 300),
            deviceName: header(req, "x-device-name", 120),
            platform: header(req, "x-platform", 20),
            appVersion: header(req, "x-app-version", 40),
            tenantId: null,
        },
        next
    );
};

export const getRequestContext = () => storage.getStore() || {};

/** Attach JWT tenant so mail/SMS can suppress demo outbound. */
export const setRequestTenantId = (tenantId) => {
    const store = storage.getStore();
    if (store) store.tenantId = tenantId ? String(tenantId) : null;
};
