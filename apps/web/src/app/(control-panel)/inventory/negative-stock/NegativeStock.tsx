'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import { useMemo } from 'react';
import NegativeStockHeader from './NegativeStockHeader';
import NegativeStockTable from './NegativeStockTable';
import { useGetNegativeStockItemsQuery } from '../InventoryAlertsApi';

export type NegativeStockListItem = {
	id: string;
	name: string;
	sku: string;
	currentStock: number;
	warehouse: string;
	reportedAt: string;
};

export default function NegativeStock() {
	const { data: apiItems = [], isLoading } = useGetNegativeStockItemsQuery();

	const items = useMemo<NegativeStockListItem[]>(
		() =>
			apiItems.map((it: any) => ({
				id: String(it?.inventory_id ?? it?.id ?? it?.product_id ?? it?.sku ?? Math.random()),
				name: String(it?.name ?? it?.product_name ?? '—'),
				sku: String(it?.sku ?? it?.product_sku ?? '—'),
				currentStock: Number(
					it?.inventory ?? it?.current ?? it?.quantity_available ?? it?.quantityAvailable ?? 0
				),
				warehouse: String(it?.warehouse ?? it?.warehouse_name ?? it?.warehouseName ?? '—'),
				reportedAt: String(
					it?.updated_at ?? it?.updatedAt ?? it?.created_at ?? it?.createdAt ?? new Date().toISOString()
				)
			})),
		[apiItems]
	);

	const shortfallUnits = useMemo(
		() => items.reduce((sum, row) => sum + Math.abs(Math.min(0, row.currentStock)), 0),
		[items]
	);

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
				<NegativeStockHeader
					itemCount={items.length}
					shortfallUnits={shortfallUnits}
					isLoading={isLoading}
				/>
				<NegativeStockTable data={items} />
			</div>
		</>
	);
}
