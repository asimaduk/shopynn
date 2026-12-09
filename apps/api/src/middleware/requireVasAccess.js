/**
 * Enforce platform ∩ shop Quick Vend gate after requireActiveSubscription.
 * Returns VAS_* codes (not FEATURE_NOT_AVAILABLE) so clients do not treat this as a plan upsell.
 */
export default function requireVasAccess(req, res, next) {
    const access = req.vasAccess;
    if (access?.enabled) return next();

    if (access && access.platform_enabled === false) {
        return res.status(403).json({
            error: "Quick Vend is temporarily unavailable.",
            code: "VAS_PLATFORM_DISABLED",
        });
    }

    return res.status(403).json({
        error: "Quick Vend is not enabled for your shop. Contact Shopynn support.",
        code: "VAS_DISABLED",
    });
}
