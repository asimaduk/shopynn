'use client';

import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import ListItemIcon from '@mui/material/ListItemIcon';
import MenuItem from '@mui/material/MenuItem';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import useNavigate from '@fuse/hooks/useNavigate';
import { purchaseReceiptPath } from '@/utils/recordPaths';
import { formatPhoneLocal } from '@/utils/formatContact';
import { formatGhsCurrency } from '../../../dashboards/analytics/daily-sales/formatGhsCurrency';

export type OutstandingSupplierRow = {
	supplier_id: string;
	supplier_name?: string | null;
	supplier_phone?: string | null;
	open_purchases?: number | string | null;
	balance_due?: number | string | null;
};

export type OutstandingPurchaseRow = {
	id: string;
	invoice_number?: string | null;
	supplier?: string | null;
	amount_paid?: number | string | null;
	balance_due?: number | string | null;
	created_at?: string | null;
};

type SuppliersTableProps = {
	mode: 'supplier';
	data: OutstandingSupplierRow[];
	isLoading: boolean;
	onViewPurchases: (row: OutstandingSupplierRow) => void;
};

type PurchasesTableProps = {
	mode: 'purchases';
	data: OutstandingPurchaseRow[];
	isLoading: boolean;
};

type SupplierBalancesTableProps = SuppliersTableProps | PurchasesTableProps;

function SupplierBalancesTable(props: SupplierBalancesTableProps) {
	const navigate = useNavigate();

	const supplierColumns = useMemo<MRT_ColumnDef<OutstandingSupplierRow>[]>(
		() => [
			{
				accessorKey: 'supplier_name',
				header: 'Supplier',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				accessorFn: (row) => row.supplier_name ?? '',
				Cell: ({ row }) => (
					<span className="font-medium">{row.original.supplier_name || '—'}</span>
				)
			},
			{
				accessorKey: 'supplier_phone',
				header: 'Phone',
				accessorFn: (row) => (row.supplier_phone ? formatPhoneLocal(row.supplier_phone) : '—'),
				Cell: ({ row }) => (row.original.supplier_phone ? formatPhoneLocal(row.original.supplier_phone) : '—')
			},
			{
				accessorKey: 'open_purchases',
				header: 'Open purchases',
				size: 140,
				accessorFn: (row) => Number(row.open_purchases) || 0
			},
			{
				accessorKey: 'balance_due',
				header: 'Balance',
				size: 140,
				accessorFn: (row) => Number(row.balance_due) || 0,
				Cell: ({ row }) => (
					<span className="tabular-nums font-medium">
						{formatGhsCurrency(Number(row.original.balance_due) || 0, 2, 2)}
					</span>
				)
			}
		],
		[]
	);

	const purchaseColumns = useMemo<MRT_ColumnDef<OutstandingPurchaseRow>[]>(
		() => [
			{
				accessorKey: 'invoice_number',
				header: 'Invoice',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				accessorFn: (row) => row.invoice_number ?? row.id,
				Cell: ({ row }) => (
					<Link
						to={purchaseReceiptPath(row.original.invoice_number, row.original.id)}
						className="font-medium"
						sx={{ textDecoration: 'underline' }}
					>
						#{row.original.invoice_number || row.original.id}
					</Link>
				)
			},
			{
				accessorKey: 'supplier',
				header: 'Supplier',
				accessorFn: (row) => row.supplier ?? '—'
			},
			{
				accessorKey: 'amount_paid',
				header: 'Paid',
				size: 130,
				accessorFn: (row) => Number(row.amount_paid) || 0,
				Cell: ({ row }) => (
					<span className="tabular-nums">
						{formatGhsCurrency(Number(row.original.amount_paid) || 0, 2, 2)}
					</span>
				)
			},
			{
				accessorKey: 'balance_due',
				header: 'Balance',
				size: 140,
				accessorFn: (row) => Number(row.balance_due) || 0,
				Cell: ({ row }) => (
					<span className="tabular-nums font-medium">
						{formatGhsCurrency(Number(row.original.balance_due) || 0, 2, 2)}
					</span>
				)
			},
			{
				accessorKey: 'created_at',
				header: 'Date',
				size: 140,
				accessorFn: (row) => (row.created_at ? new Date(row.created_at).toLocaleDateString() : '—')
			}
		],
		[]
	);

	if (props.mode === 'supplier') {
		const { data, isLoading, onViewPurchases } = props;
		return (
			<div className="flex flex-col flex-auto min-h-0 w-full">
				<DataTable
					data={data}
					columns={supplierColumns}
					state={{ isLoading }}
					initialState={{
						density: 'compact',
						showColumnFilters: false,
						showGlobalFilter: true,
						sorting: [{ id: 'balance_due', desc: true }]
					}}
					enableRowSelection={false}
					enableRowActions
					globalFilterFn="contains"
					muiTableBodyRowProps={({ row }) => ({
						onClick: () => onViewPurchases(row.original),
						sx: { cursor: 'pointer' }
					})}
					renderRowActionMenuItems={({ closeMenu, row }) => [
						<MenuItem
							key="view-purchases"
							onClick={() => {
								onViewPurchases(row.original);
								closeMenu();
							}}
						>
							<ListItemIcon>
								<FuseSvgIcon>heroicons-outline:eye</FuseSvgIcon>
							</ListItemIcon>
							View purchases
						</MenuItem>
					]}
				/>
			</div>
		);
	}

	const { data, isLoading } = props;
	return (
		<div className="flex flex-col flex-auto min-h-0 w-full">
			<DataTable
				data={data}
				columns={purchaseColumns}
				state={{ isLoading }}
				initialState={{
					density: 'compact',
					showColumnFilters: false,
					showGlobalFilter: true,
					sorting: [{ id: 'balance_due', desc: true }]
				}}
				enableRowSelection={false}
				enableRowActions
				globalFilterFn="contains"
				muiTableBodyRowProps={({ row }) => ({
					onClick: () => navigate(purchaseReceiptPath(row.original.invoice_number, row.original.id)),
					sx: { cursor: 'pointer' }
				})}
				renderRowActionMenuItems={({ closeMenu, row }) => [
					<MenuItem
						key="open"
						onClick={() => {
							navigate(purchaseReceiptPath(row.original.invoice_number, row.original.id));
							closeMenu();
						}}
					>
						<ListItemIcon>
							<FuseSvgIcon>heroicons-outline:arrow-top-right-on-square</FuseSvgIcon>
						</ListItemIcon>
						Open purchase
					</MenuItem>
				]}
			/>
		</div>
	);
}

export default SupplierBalancesTable;
