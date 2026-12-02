'use client';

import { useMemo, useState } from 'react';
import GlobalStyles from '@mui/material/GlobalStyles';
import Paper from '@mui/material/Paper';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import { useGetOutstandingArQuery } from '../../TradingApi';
import OutstandingBalancesHeader from './OutstandingBalancesHeader';
import OutstandingBalancesTable, {
	type OutstandingCustomerRow,
	type OutstandingSaleRow
} from './OutstandingBalancesTable';

type BalancesTab = 'customer' | 'sales';

/**
 * Outstanding AR balances for POS credit / partial sales.
 */
function OutstandingBalancesPage() {
	const [tab, setTab] = useState<BalancesTab>('customer');
	const [customerFilter, setCustomerFilter] = useState<string | undefined>();
	const [customerFilterName, setCustomerFilterName] = useState<string | undefined>();

	const queryArg = useMemo(() => {
		if (tab === 'customer' && !customerFilter) {
			return { group_by: 'customer' };
		}
		return customerFilter ? { customer_id: customerFilter } : {};
	}, [tab, customerFilter]);

	const { data, isLoading, isFetching } = useGetOutstandingArQuery(queryArg);

	const customers = (data?.customers || []) as OutstandingCustomerRow[];
	const items = (data?.items || []) as OutstandingSaleRow[];
	const total = Number(data?.total_outstanding) || 0;
	const showingCustomers = tab === 'customer' && !customerFilter;
	const rowCount = showingCustomers ? customers.length : items.length;
	const busy = isLoading || isFetching;

	const clearFilter = () => {
		setCustomerFilter(undefined);
		setCustomerFilterName(undefined);
		setTab('customer');
	};

	const viewCustomerSales = (row: OutstandingCustomerRow) => {
		setCustomerFilter(row.customer_id);
		setCustomerFilterName(row.customer_name || 'Customer');
		setTab('sales');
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
				<OutstandingBalancesHeader
					totalOutstanding={total}
					rowCount={rowCount}
					isLoading={busy}
					filterLabel={customerFilterName ? `Sales for ${customerFilterName}` : null}
					onClearFilter={customerFilter ? clearFilter : undefined}
				/>

				<Paper
					className="flex flex-auto flex-col overflow-hidden rounded-t-lg shadow-1 rounded-b-none"
					elevation={0}
				>
					<Tabs
						value={customerFilter ? 'sales' : tab}
						onChange={(_, v: BalancesTab) => {
							setTab(v);
							if (v === 'customer') {
								setCustomerFilter(undefined);
								setCustomerFilterName(undefined);
							}
						}}
						className="border-b border-divider px-2"
						variant="scrollable"
						scrollButtons="auto"
					>
						<Tab value="customer" label="By customer" />
						<Tab value="sales" label="By sale" />
					</Tabs>

					<div className="flex flex-auto flex-col min-h-0">
						{showingCustomers ? (
							<OutstandingBalancesTable
								key="customer"
								mode="customer"
								data={customers}
								isLoading={busy}
								onViewSales={viewCustomerSales}
							/>
						) : (
							<OutstandingBalancesTable
								key="sales"
								mode="sales"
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

export default OutstandingBalancesPage;
