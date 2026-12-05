'use client';

import PlanFeatureGate from '@auth/PlanFeatureGate';
import NegativeStock from './NegativeStock';

export default function NegativeStockPage() {
	return (
		<PlanFeatureGate
			requiredPermissions={['inventory.view']}
			requiredFeatures={['inventory.view']}
			featureTitle="Negative stock"
			backHref="/inventory/products"
		>
			<NegativeStock />
		</PlanFeatureGate>
	);
}
