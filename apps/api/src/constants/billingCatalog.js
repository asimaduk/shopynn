/** subscription_type ↔ catalog plan_tier. Solo is 5 so existing 2–4 tenants stay put. */
export const SUBSCRIPTION_TYPE_TO_TIER = {
    1: "free",
    2: "basic",
    3: "standard",
    4: "premium",
    5: "solo",
};

export const TIER_TO_SUBSCRIPTION_TYPE = {
    free: 1,
    basic: 2,
    standard: 3,
    premium: 4,
    solo: 5,
};

/** Fallback amounts if DB catalog is empty (matches seed migration). */
export const FALLBACK_CATALOG_AMOUNTS = {
    subscription_monthly: { free: 0, solo: 99, basic: 149, standard: 349, premium: 649 },
    onboarding: { solo: 500, basic: 500, standard: 1300, premium: 2000 },
    /** Standalone thermal printer pairing help (not full go-live). */
    printer_setup: 150,
};

/** Catalog code for standalone printer setup add-on. */
export const PRINTER_SETUP_ADDON_CODE = "addon_printer_setup";

/**
 * Canonical catalog seed rows (same as migrations/20260526 + 20260909_reseed).
 * Used by ensureBillingCatalogSeededService after restores that wipe the table.
 */
export const DEFAULT_BILLING_CATALOG_SEED = [
    {
        code: "plan_free_monthly",
        item_type: "subscription_monthly",
        plan_tier: "free",
        label: "Free trial",
        description: "14-day trial",
        amount_ghs: 0,
        commission_eligible: "none",
        is_active: true,
        sort_order: 0,
    },
    {
        code: "plan_solo_monthly",
        item_type: "subscription_monthly",
        plan_tier: "solo",
        label: "Solo monthly",
        description: "Monthly subscription",
        amount_ghs: 99,
        commission_eligible: "subscription_residual_10",
        is_active: true,
        sort_order: 5,
    },
    {
        code: "plan_basic_monthly",
        item_type: "subscription_monthly",
        plan_tier: "basic",
        label: "Starter monthly",
        description: "Monthly subscription",
        amount_ghs: 149,
        commission_eligible: "subscription_residual_10",
        is_active: true,
        sort_order: 10,
    },
    {
        code: "plan_standard_monthly",
        item_type: "subscription_monthly",
        plan_tier: "standard",
        label: "Business monthly",
        description: "Monthly subscription",
        amount_ghs: 349,
        commission_eligible: "subscription_residual_10",
        is_active: true,
        sort_order: 20,
    },
    {
        code: "plan_premium_monthly",
        item_type: "subscription_monthly",
        plan_tier: "premium",
        label: "Scale monthly",
        description: "Monthly subscription",
        amount_ghs: 649,
        commission_eligible: "subscription_residual_10",
        is_active: true,
        sort_order: 30,
    },
    {
        code: "onboarding_solo",
        item_type: "onboarding",
        plan_tier: "solo",
        label: "Solo assisted go-live",
        description:
            "Setup & training including product import and opening stock for a one-person shop.",
        amount_ghs: 500,
        commission_eligible: "onboarding_15",
        is_active: true,
        sort_order: 6,
    },
    {
        code: "onboarding_basic",
        item_type: "onboarding",
        plan_tier: "basic",
        label: "Basic assisted go-live",
        description:
            "Setup & training including product import and opening stock for a typical single shop.",
        amount_ghs: 500,
        commission_eligible: "onboarding_15",
        is_active: true,
        sort_order: 11,
    },
    {
        code: "onboarding_standard",
        item_type: "onboarding",
        plan_tier: "standard",
        label: "Standard assisted go-live",
        description:
            "Setup & training including product import and opening stock; multi-branch basics as needed.",
        amount_ghs: 1300,
        commission_eligible: "onboarding_15",
        is_active: true,
        sort_order: 21,
    },
    {
        code: "onboarding_premium",
        item_type: "onboarding",
        plan_tier: "premium",
        label: "Premium assisted go-live",
        description:
            "Setup & training including product import and opening stock; multi-user / multi-branch handoff.",
        amount_ghs: 2000,
        commission_eligible: "onboarding_15",
        is_active: true,
        sort_order: 31,
    },
    {
        code: "addon_csv_import",
        item_type: "addon",
        plan_tier: null,
        label: "CSV product import",
        description: "Included in assisted go-live — no longer sold separately.",
        amount_ghs: 500,
        commission_eligible: "none",
        is_active: false,
        sort_order: 100,
    },
    {
        code: "addon_opening_stock",
        item_type: "addon",
        plan_tier: null,
        label: "Opening stock setup",
        description: "Included in assisted go-live — no longer sold separately.",
        amount_ghs: 1000,
        commission_eligible: "none",
        is_active: false,
        sort_order: 110,
    },
    {
        code: "addon_data_migration",
        item_type: "addon",
        plan_tier: null,
        label: "Data migration",
        description:
            "Migrate products/stock from another system (beyond normal CSV / opening stock included in go-live).",
        amount_ghs: 3000,
        commission_eligible: "none",
        is_active: true,
        sort_order: 120,
    },
    {
        code: "addon_extra_training_day",
        item_type: "addon",
        plan_tier: null,
        label: "Extra training day",
        description: "Additional training day beyond assisted go-live.",
        amount_ghs: 1000,
        commission_eligible: "none",
        is_active: true,
        sort_order: 130,
    },
    {
        code: "addon_printer_setup",
        item_type: "addon",
        plan_tier: null,
        label: "Thermal printer setup",
        description:
            "Standalone help pairing a receipt/thermal printer and test print. Included free when the shop pays for assisted go-live.",
        amount_ghs: 150,
        commission_eligible: "none",
        is_active: true,
        sort_order: 140,
    },
];

/** One-time assisted onboarding line commission (15%). */
export const ONBOARDING_COMMISSION_RATE = 0.15;
/**
 * Residual commission on paid subscription months (including first), while a serving agent is assigned.
 * Replaces the former one-time 10% first-month special / 5% residual.
 */
export const SUBSCRIPTION_RESIDUAL_COMMISSION_RATE = 0.1;
/** @deprecated Use SUBSCRIPTION_RESIDUAL_COMMISSION_RATE — kept for older quote line tags. */
export const SUBSCRIPTION_FIRST_MONTH_COMMISSION_RATE = SUBSCRIPTION_RESIDUAL_COMMISSION_RATE;
export const ONBOARDING_COMMISSION_CLAWBACK_DAYS = 30;

export const COMMISSION_KIND = {
    ACQUISITION: "acquisition",
    RESIDUAL: "residual",
    /** Agent manager's share of a team member's commission (paid on top, not deducted). */
    OVERRIDE: "override",
};

function envNumber(name, fallback) {
    const n = Number(process.env[name]);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Manager override as a fraction of the agent's commission. */
export const MANAGER_OVERRIDE_RATE = envNumber("AGENT_MANAGER_OVERRIDE_RATE", 0.2);
/** Payable commission must reach this before a weekly payout is prepared. */
export const AGENT_PAYOUT_MIN_GHS = envNumber("AGENT_PAYOUT_MIN_GHS", 50);
/**
 * Pilot pricing: until PILOT_ENDS_AT every paid plan's onboarding fee and monthly price is
 * PILOT_PRICE_GHS. Add-ons keep their catalog price. Set PILOT_ENDS_AT in the past to end early.
 */
export const PILOT_PRICE_GHS = envNumber("PILOT_PRICE_GHS", 1);
export const PILOT_ENDS_AT = new Date(process.env.PILOT_ENDS_AT || "2027-01-01T00:00:00Z");
export const isPilotPricingActive = (now = new Date()) => now < PILOT_ENDS_AT;

/** Paystack's Ghana MoMo transfer fee, absorbed by Shopynn (recorded for reporting only). */
export const AGENT_PAYOUT_MOMO_FEE_GHS = 1;

export const COMMISSION_ELIGIBLE = {
    ONBOARDING_15: "onboarding_15",
    SUBSCRIPTION_RESIDUAL_10: "subscription_residual_10",
    /** Legacy catalog / quote snapshots — still residual-eligible at current rate. */
    SUBSCRIPTION_RESIDUAL_5: "subscription_residual_5",
    /** Legacy quote snapshots — treated as residual at current rate. */
    SUBSCRIPTION_FIRST_MONTH_10: "subscription_first_month_10",
    NONE: "none",
};

export const QUOTE_STATUS = {
    PENDING_PAYMENT: "pending_payment",
    PAID: "paid",
    NOT_REQUIRED: "not_required",
    CANCELLED: "cancelled",
};

export const QUOTE_KIND = {
    FULL_ONBOARD: "full_onboard",
    ADDON_ONLY: "addon_only",
    /** Paid plan + onboarding for an existing tenant (e.g. after Free trial demo). */
    UPGRADE_COLLECT: "upgrade_collect",
};
