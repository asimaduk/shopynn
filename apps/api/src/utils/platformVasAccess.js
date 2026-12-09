/**
 * Platform-wide Quick Vend (VAS) kill switch.
 * Stored in platform_settings under key vas_access.
 * Default enabled=true when unset so per-shop toggles remain the opt-in.
 */

export const PLATFORM_VAS_ACCESS_KEY = "vas_access";

export function normalizePlatformVasAccess(raw) {
    const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const enabled = Object.prototype.hasOwnProperty.call(src, "enabled")
        ? Boolean(src.enabled)
        : true;
    return { enabled };
}
