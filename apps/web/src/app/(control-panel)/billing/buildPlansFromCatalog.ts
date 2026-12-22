import type {
	BillingCatalogGrouped,
	BillingCatalogItem,
	BillingCatalogResponse
} from './BillingCatalogApi';
import { toGroupedBillingCatalog } from './BillingCatalogApi';
import type { ChooseablePlan, ChooseableSubscriptionType } from './subscriptionPlans';

const TIER_TO_TYPE: Record<string, ChooseableSubscriptionType> = {
	solo: 5,
	basic: 2,
	standard: 3,
	premium: 4
};

const PAID_FEATURES: Record<ChooseableSubscriptionType, ChooseablePlan['features']> = {
	5: [
		'1 branch · 2 users',
		'Inventory, products & categories',
		'Correct stock for one product',
		'Sales & purchases with returns',
		'Cash, MoMo, and credit',
		'Share or print sales receipts',
		'Customers, suppliers & reports'
	],
	2: [
		'Up to 2 branches · up to 5 users',
		'Stock transfers between those branches',
		'Correct stock for one product',
		'Inventory, products & categories (create, import, export)',
		'Sales & purchases with returns',
		'Share or print sales receipts',
		'Daily sales trends · reports with CSV/Excel export',
		'Customers, suppliers & expenditures',
		'Dashboard, company profile & receipt settings'
	],
	3: [
		'Up to 5 branches · up to 15 users',
		'Everything in Starter',
		'Multi-store switching',
		'Stock adjustments',
		'Stock counts',
		'Reorder list, expiring stock & low-stock alerts',
		'Supplier purchases & stock receipts',
		'Roles & permissions',
		'Staff notifications · locations within branches'
	],
	4: [
		'Up to 10 branches · up to 30 users',
		'Everything in Business',
		'Customer online orders (store queue, fulfilment & delivery)',
		'Audit logs',
		'Order payment history · order export',
		'Product catalog CSV export',
		'Priority WhatsApp support'
	]
};

const PAID_DESCRIPTIONS: Record<ChooseableSubscriptionType, string> = {
	5: 'Best for an owner and one cashier.',
	2: 'Best for two shops and a small team.',
	3: 'Best for multi-branch teams that need controls and reporting.',
	4: 'Best for full operations, customer ordering at scale, and administration.'
};

const PAID_NAMES: Record<ChooseableSubscriptionType, ChooseablePlan['name']> = {
	5: 'Solo',
	2: 'Starter',
	3: 'Business',
	4: 'Scale'
};

const PAID_AMOUNTS: Record<ChooseableSubscriptionType, number> = {
	5: 99,
	2: 149,
	3: 349,
	4: 649
};

export function buildChooseablePlansFromCatalog(
	catalog: BillingCatalogResponse | undefined
): ChooseablePlan[] {
	const grouped = toGroupedBillingCatalog(catalog);
	if (!grouped?.plans) return [];
	const out: ChooseablePlan[] = [];
	for (const tier of ['solo', 'basic', 'standard', 'premium'] as const) {
		const monthly = grouped.plans[tier]?.subscription_monthly as BillingCatalogItem | undefined;
		const key = TIER_TO_TYPE[tier];
		if (!key) continue;
		const catalogAmount = monthly != null
			? Number((monthly as { amount_ghs?: number; amount?: number }).amount_ghs ?? (monthly as { amount?: number }).amount ?? 0)
			: NaN;
		const amount = Number.isFinite(catalogAmount) && catalogAmount > 0
			? catalogAmount
			: PAID_AMOUNTS[key];
		out.push({
			key,
			name: PAID_NAMES[key],
			amount,
			billing: 'Monthly',
			description: PAID_DESCRIPTIONS[key],
			features: PAID_FEATURES[key]
		});
	}
	return out.sort((a, b) => a.key - b.key);
}

export function getOnboardingAmountFromCatalog(
	catalog: BillingCatalogResponse | undefined,
	subscriptionType: number
): number {
	const grouped = toGroupedBillingCatalog(catalog);
	const tierMap: Record<number, string> = { 5: 'solo', 2: 'basic', 3: 'standard', 4: 'premium' };
	const tier = tierMap[subscriptionType];
	if (!tier || !grouped?.plans) return 0;
	const row = grouped.plans[tier]?.onboarding as BillingCatalogItem | undefined;
	return row ? Number(row.amount_ghs) : 0;
}

export function formatPlanSignupLabel(
	catalog: BillingCatalogResponse | undefined,
	subscriptionType: number
): string {
	if (subscriptionType === 1) return 'Free — 14 days';
	const plans = buildChooseablePlansFromCatalog(catalog);
	const plan = plans.find((p) => p.key === subscriptionType);
	return plan ? `${plan.name} — GHS ${plan.amount}/mo` : `Plan ${subscriptionType}`;
}
