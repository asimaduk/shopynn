'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import FuseLoading from '@fuse/core/FuseLoading';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import PurchaseOrdersHeader from './PurchaseOrdersHeader';
import PurchaseOrdersTable from './PurchaseOrdersTable';
import { useListPurchaseOrdersQuery } from './PurchaseOrdersApi';

export default function PurchaseOrdersPage() {
	const { data, isLoading } = useListPurchaseOrdersQuery(undefined, {
		refetchOnMountOrArgChange: true
	});
	const orders = Array.isArray(data) ? data : [];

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
			<div className="container flex w-full flex-col">
				<PurchaseOrdersHeader count={orders.length} isLoading={isLoading} />
				<div className="flex min-h-0 flex-auto flex-col overflow-hidden">
					{isLoading ? <FuseLoading /> : <PurchaseOrdersTable orders={orders} />}
				</div>
			</div>
		</PlanFeatureGate>
	);
}