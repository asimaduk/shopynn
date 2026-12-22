/**
 * Canonical paid-tier monthly prices (GHS).
 * Keep in sync with `ims-services/src/models/subscription.js` SUBSCRIPTION_TYPES.
 * Marketing names: Starter / Business / Scale (API still uses basic / standard / premium).
 */
export const MONTHLY_SUBSCRIPTION_AMOUNTS_GHS = {
	solo: 99,
	basic: 149,
	standard: 349,
	premium: 649
} as const;

export type ChooseableSubscriptionType = 5 | 2 | 3 | 4;

export type ChooseablePlan = {
	key: ChooseableSubscriptionType;
	name: 'Solo' | 'Starter' | 'Business' | 'Scale';
	amount: number;
	billing: string;
	/** Short summary shown above the feature list. */
	description: string;
	/** Major capabilities included on this tier (aligned with docs/PRICING_PACKAGES.md). */
	features: readonly string[];
};

/** Rank for upgrade gating — accepts marketing and legacy API names. Solo sits under Starter. */
export const PLAN_RANK_BY_NAME: Record<string, number> = {
	Free: 1,
	Solo: 2,
	Starter: 3,
	Basic: 3,
	Business: 4,
	Standard: 4,
	Scale: 5,
	Premium: 5
};

/** Map API / legacy plan names to marketing display names. */
export function displayPlanName(name: string | null | undefined): string {
	const raw = String(name || '').trim();
	const map: Record<string, string> = {
		Solo: 'Solo',
		Basic: 'Starter',
		Standard: 'Business',
		Premium: 'Scale',
		solo: 'Solo',
		basic: 'Starter',
		standard: 'Business',
		premium: 'Scale'
	};
	return map[raw] || raw || '—';
}

export const CHOOSEABLE_SUBSCRIPTION_PLANS: readonly ChooseablePlan[] = [
	{
		key: 5,
		name: 'Solo',
		amount: MONTHLY_SUBSCRIPTION_AMOUNTS_GHS.solo,
		billing: 'Monthly',
		description: 'Best for an owner and one cashier.',
		features: [
			'1 branch · 2 users',
			'Inventory, products & categories',
			'Correct stock for one product',
			'Sales & purchases with returns',
			'Cash, MoMo, and credit',
			'Share or print sales receipts',
			'Customers, suppliers & reports'
		]
	},
	{
		key: 2,
		name: 'Starter',
		amount: MONTHLY_SUBSCRIPTION_AMOUNTS_GHS.basic,
		billing: 'Monthly',
		description: 'Best for two shops and a small team.',
		features: [
			'Up to 2 branches · up to 5 users',
			'Stock transfers between those branches',
			'Correct stock for one product',
			'Inventory, products & categories (create, import, export)',
			'Sales & purchases with returns',
			'Share or print sales receipts',
			'Daily sales trends · reports with CSV/Excel export',
			'Customers, suppliers & expenditures',
			'Dashboard, company profile & receipt settings'
		]
	},
	{
		key: 3,
		name: 'Business',
		amount: MONTHLY_SUBSCRIPTION_AMOUNTS_GHS.standard,
		billing: 'Monthly',
		description: 'Best for multi-branch teams that need controls and reporting.',
		features: [
			'Up to 5 branches · up to 15 users',
			'Everything in Starter',
			'Multi-store switching',
			'Stock adjustments',
			'Stock counts',
			'Reorder list, expiring stock & low-stock alerts',
			'Supplier purchases & stock receipts',
			'Roles & permissions',
			'Staff notifications · locations within branches'
		]
	},
	{
		key: 4,
		name: 'Scale',
		amount: MONTHLY_SUBSCRIPTION_AMOUNTS_GHS.premium,
		billing: 'Monthly',
		description: 'Best for full operations, customer ordering at scale, and administration.',
		features: [
			'Up to 10 branches · up to 30 users',
			'Everything in Business',
			'Customer online orders (store queue, fulfilment & delivery)',
			'Audit logs',
			'Order payment history · order export',
			'Product catalog CSV export',
			'Priority WhatsApp support'
		]
	}
];
