'use client';

import { useMemo, useState } from 'react';
import GlobalStyles from '@mui/material/GlobalStyles';
import Paper from '@mui/material/Paper';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import { useGetOutstandingApQuery } from '../../TradingApi';
import SupplierBalancesHeader from './SupplierBalancesHeader';
import SupplierBalancesTable, {
	type OutstandingPurchaseRow,
	type OutstandingSupplierRow
} from './SupplierBalancesTable';

type BalancesTab = 'supplier' | 'purchases';

/**
 * Supplier AP balances for unpaid / partial purchases.
 */
function SupplierBalancesPage() {
	const [tab, setTab] = useState<BalancesTab>('supplier');
	const [supplierFilter, setSupplierFilter] = useState<string | undefined>();
	const [supplierFilterName, setSupplierFilterName] = useState<string | undefined>();

	const queryArg = useMemo(() => {
		if (tab === 'supplier' && !supplierFilter) {
			return { group_by: 'supplier' };
		}
		return supplierFilter ? { supplier_id: supplierFilter } : {};
	}, [tab, supplierFilter]);

	const { data, isLoading, isFetching } = useGetOutstandingApQuery(queryArg);

	const suppliers = (data?.suppliers || []) as OutstandingSupplierRow[];
	const items = (data?.items || []) as OutstandingPurchaseRow[];
	const total = Number(data?.total_outstanding) || 0;
	const showingSuppliers = tab === 'supplier' && !supplierFilter;
	const rowCount = showingSuppliers ? suppliers.length : items.length;
	const busy = isLoading || isFetching;

	const clearFilter = () => {
		setSupplierFilter(undefined);
		setSupplierFilterName(undefined);
		setTab('supplier');
	};

	const viewSupplierPurchases = (row: OutstandingSupplierRow) => {
		setSupplierFilter(row.supplier_id);
		setSupplierFilterName(row.supplier_name || 'Supplier');
		setTab('purchases');
	};

	return (
		<>
			<GlobalStyles
				styles={() => ({
					'#root': {
						maxHeight: '100vh'
					}
				})}
			/>
			<div className="w-full h-full flex flex-col px-4">
				<SupplierBalancesHeader
					totalOutstanding={total}
					rowCount={rowCount}
					isLoading={busy}
					filterLabel={supplierFilterName ? `Purchases for ${supplierFilterName}` : null}
					onClearFilter={supplierFilter ? clearFilter : undefined}
				/>

				<Paper
					className="flex flex-auto flex-col overflow-hidden rounded-t-lg shadow-1 rounded-b-none"
					elevation={0}
				>
					<Tabs
						value={supplierFilter ? 'purchases' : tab}
						onChange={(_, v: BalancesTab) => {
							setTab(v);
							if (v === 'supplier') {
								setSupplierFilter(undefined);
								setSupplierFilterName(undefined);
							}
						}}
						className="border-b border-divider px-2"
						variant="scrollable"
						scrollButtons="auto"
					>
						<Tab value="supplier" label="By supplier" />
						<Tab value="purchases" label="By purchase" />
					</Tabs>

					<div className="flex flex-auto flex-col min-h-0">
						{showingSuppliers ? (
							<SupplierBalancesTable
								key="supplier"
								mode="supplier"
								data={suppliers}
								isLoading={busy}
								onViewPurchases={viewSupplierPurchases}
							/>
						) : (
							<SupplierBalancesTable
								key="purchases"
								mode="purchases"
								data={items}
								isLoading={busy}
							/>
						)}
					</div>
				</Paper>
			</div>
		</>
	);
}

export default SupplierBalancesPage;
