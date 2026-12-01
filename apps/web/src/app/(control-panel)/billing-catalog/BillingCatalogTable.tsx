'use client';

import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import Chip from '@mui/material/Chip';
import MenuItem from '@mui/material/MenuItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import Paper from '@mui/material/Paper';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import type { BillingCatalogItem } from '../billing/BillingCatalogApi';
import { formatCatalogAmount, formatCatalogCommission, formatCatalogItemType } from './billingCatalogFormat';

type BillingCatalogTableProps = {
	data: BillingCatalogItem[];
	isLoading: boolean;
	onView: (row: BillingCatalogItem) => void;
	/** When true, omit outer Paper (use inside a parent panel). */
	embedded?: boolean;
};

function BillingCatalogTable({ data, isLoading, onView, embedded }: BillingCatalogTableProps) {
	const columns = useMemo<MRT_ColumnDef<BillingCatalogItem>[]>(
		() => [
			{
				accessorKey: 'label',
				header: 'Item',
				enableColumnFilter: false,
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				Cell: ({ row }) => (
					<div>
						<div className="font-medium">{row.original.label}</div>
						<div className="text-sm opacity-60 font-mono">{row.original.code}</div>
					</div>
				)
			},
			{
				accessorKey: 'item_type',
				header: 'Type',
				size: 160,
				accessorFn: (row) => formatCatalogItemType(row.item_type)
			},
			{
				accessorKey: 'plan_tier',
				header: 'Tier',
				size: 110,
				accessorFn: (row) => row.plan_tier || '—',
				Cell: ({ row }) => (
					<span className="capitalize">{row.original.plan_tier || '—'}</span>
				)
			},
			{
				accessorKey: 'amount_ghs',
				header: 'Amount (GHS)',
				size: 130,
				accessorFn: (row) => Number(row.amount_ghs) || 0,
				Cell: ({ row }) => (
					<span className="tabular-nums font-medium">
						{formatCatalogAmount(row.original.amount_ghs)}
					</span>
				)
			},
			{
				accessorKey: 'is_active',
				header: 'Status',
				size: 110,
				accessorFn: (row) => (row.is_active ? 'Active' : 'Inactive'),
				Cell: ({ row }) => (
					<Chip
						size="small"
						label={row.original.is_active ? 'Active' : 'Inactive'}
						color={row.original.is_active ? 'success' : 'default'}
						variant="outlined"
					/>
				)
			},
			{
				accessorKey: 'commission_eligible',
				header: 'Commission',
				size: 140,
				accessorFn: (row) => formatCatalogCommission(row.commission_eligible)
			}
		],
		[]
	);

	const table = (
		<DataTable
			data={data}
			columns={columns}
			initialState={{
				density: 'compact',
				showColumnFilters: false,
				showGlobalFilter: true,
				sorting: [{ id: 'label', desc: false }]
			}}
			state={{ isLoading }}
			enableRowSelection={false}
			enableRowActions
			muiTableBodyRowProps={({ row }) => ({
				onClick: () => onView(row.original),
				sx: { cursor: 'pointer' }
			})}
			renderRowActionMenuItems={({ row, closeMenu }) => [
				<MenuItem
					key="view"
					onClick={() => {
						closeMenu();
						onView(row.original);
					}}
				>
					<ListItemIcon>
						<FuseSvgIcon size={20}>heroicons-outline:eye</FuseSvgIcon>
					</ListItemIcon>
					View details
				</MenuItem>
			]}
		/>
	);

	if (embedded) {
		return <div className="flex flex-col flex-auto min-h-0 w-full">{table}</div>;
	}

	return (
		<Paper
			className="flex flex-col flex-auto shadow-1 rounded-t-lg overflow-hidden rounded-b-none w-full h-full"
			elevation={0}
		>
			{table}
		</Paper>
	);
}

export default BillingCatalogTable;
