import { VAS_SERVICES, VAS_CATEGORIES } from "../services/hubtelVasCatalog.js";
import { normalizePlatformVasAccess } from "./platformVasAccess.js";

export const VAS_FEATURE_CODES = Object.freeze([
    "vas.vend",
    "vas.wallet.view",
    "vas.wallet.deposit",
    "vas.commission.withdraw",
    "vas.commission.to_float",
]);

const SERVICE_CODES = Object.freeze(Object.keys(VAS_SERVICES));

/**
 * Per-shop VAS access stored on tenants.settings.vas:
 * {
 *   enabled: boolean,          // shop master (default false when unset)
 *   services: { CODE: boolean } // per-service; missing code = enabled when master on
 * }
 *
 * Effective access also requires platform_settings.vas_access.enabled (kill switch).
 */
export function normalizeVasTenantAccess(raw) {
    const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const servicesIn = src.services && typeof src.services === "object" && !Array.isArray(src.services)
        ? src.services
        : {};
    const services = {};
    for (const code of SERVICE_CODES) {
        if (Object.prototype.hasOwnProperty.call(servicesIn, code)) {
            services[code] = Boolean(servicesIn[code]);
        } else {
            services[code] = true;
        }
    }
    return {
        enabled: Boolean(src.enabled),
        services,
    };
}

export function getVasTenantAccessFromSettings(settings) {
    return normalizeVasTenantAccess(settings?.vas);
}

/**
 * Merge platform kill switch with per-shop access.
 * `enabled` is true only when both platform and shop allow VAS.
 */
export function applyPlatformVasGate(tenantAccess, platformAccess) {
    const tenant = normalizeVasTenantAccess(tenantAccess);
    const platform = normalizePlatformVasAccess(platformAccess);
    return {
        ...tenant,
        enabled: platform.enabled && tenant.enabled,
        platform_enabled: platform.enabled,
        tenant_enabled: tenant.enabled,
    };
}

/** Strip VAS plan features when effective access (platform ∩ shop) is off. */
export function applyVasFeatureGate(features, vasAccess) {
    const list = Array.isArray(features) ? features.map((f) => String(f || "").toLowerCase().trim()).filter(Boolean) : [];
    const access = vasAccess && typeof vasAccess === "object" && "platform_enabled" in vasAccess
        ? vasAccess
        : normalizeVasTenantAccess(vasAccess);
    if (access.enabled) return [...new Set(list)];
    const blocked = new Set(VAS_FEATURE_CODES);
    return list.filter((f) => !blocked.has(f));
}

export function isVasServiceEnabled(vasAccess, serviceCode) {
    const access = vasAccess && typeof vasAccess === "object" && "platform_enabled" in vasAccess
        ? vasAccess
        : normalizeVasTenantAccess(vasAccess);
    if (!access.enabled) return false;
    const code = String(serviceCode || "").trim().toUpperCase();
    if (!code || !SERVICE_CODES.includes(code)) return false;
    return access.services[code] !== false;
}

export function filterVasCatalogForTenant(catalog, vasAccess) {
    const access = vasAccess && typeof vasAccess === "object" && "platform_enabled" in vasAccess
        ? vasAccess
        : normalizeVasTenantAccess(vasAccess);
    const services = (catalog?.services || []).filter((s) => isVasServiceEnabled(access, s.code));
    const categoriesPresent = new Set(services.map((s) => s.category));
    const categories = (catalog?.categories || VAS_CATEGORIES).filter((c) =>
        categoriesPresent.has(c.code)
    );
    return {
        ...catalog,
        categories,
        services,
        vas_access: access,
    };
}

export function listVasServiceOptions() {
    return Object.values(VAS_SERVICES).map((s) => ({
        code: s.code,
        label: s.label,
        category: s.category,
    }));
}
