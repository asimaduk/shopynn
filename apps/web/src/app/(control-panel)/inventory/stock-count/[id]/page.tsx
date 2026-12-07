'use client';

import PlanFeatureGate from '@auth/PlanFeatureGate';
import StockCountDetails from './StockCountDetails';

export default function StockCountDetailsPage() {
	return (
		<PlanFeatureGate
			requiredPermissions={['stock_counts.details.view', 'stock_counts.view']}
			requiredFeatures={['stock_counts.details.view', 'stock_counts.view']}
			featureTitle="Stock count details"
			backHref="/inventory/stock-count"
		>
			<StockCountDetails />
		</PlanFeatureGate>
	);
}
