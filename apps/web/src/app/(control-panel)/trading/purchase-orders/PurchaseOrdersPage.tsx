'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import Paper from '@mui/material/Paper';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import PurchaseOrdersHeader from './PurchaseOrdersHeader';
import PurchaseOrdersTable from './PurchaseOrdersTable';
import { useListPurchaseOrdersQuery } from './PurchaseOrdersApi';

export default function PurchaseOrdersPage() {
	const { data, isLoading, isFetching } = useListPurchaseOrdersQuery(undefined, {
		refetchOnMountOrArgChange: true
	});
	const orders = Array.isArray(data) ? data : [];
	const busy = isLoading || isFetching;

	return (
		<PlanFeatureGate
			requiredPermissions="purchase_orders.view"
			requiredFeatures="purchase_orders.view"
			featureTitle="Purchase orders"
			backHref="/trading/purchases"
		>
			<GlobalStyles
				styles={() => ({
					'#root': { maxHeight: '100vh' }
				})}
			/>
			<div className="w-full h-full flex flex-col px-4">
				<PurchaseOrdersHeader count={orders.length} isLoading={busy} />
				<Paper
					className="flex flex-auto flex-col overflow-hidden rounded-t-lg shadow-1 rounded-b-none"
					elevation={0}
				>
					<div className="flex flex-auto flex-col min-h-0">
						<PurchaseOrdersTable orders={orders} isLoading={busy} />
					</div>
				</Paper>
			</div>
		</PlanFeatureGate>
	);
}