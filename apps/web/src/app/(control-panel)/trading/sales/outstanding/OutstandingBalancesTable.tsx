'use client';

import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import ListItemIcon from '@mui/material/ListItemIcon';
import MenuItem from '@mui/material/MenuItem';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import useNavigate from '@fuse/hooks/useNavigate';
import { formatGhsCurrency } from '../../../dashboards/analytics/daily-sales/formatGhsCurrency';

export type OutstandingCustomerRow = {
	customer_id: string;
	customer_name?: string | null;
	customer_phone?: string | null;
	open_sales?: number | string | null;
	balance_due?: number | string | null;
	store_credit_balance?: number | string | null;
};

export type OutstandingSaleRow = {
	id: string;
	invoice_number?: string | null;
	customer?: string | null;
	amount_paid?: number | string | null;
	balance_due?: number | string | null;
	created_at?: string | null;
};

type CustomersTableProps = {
	mode: 'customer';
	data: OutstandingCustomerRow[];
	isLoading: boolean;
	onViewSales: (row: OutstandingCustomerRow) => void;
};

type SalesTableProps = {
	mode: 'sales';
	data: OutstandingSaleRow[];
	isLoading: boolean;
};

type OutstandingBalancesTableProps = CustomersTableProps | SalesTableProps;

function OutstandingBalancesTable(props: OutstandingBalancesTableProps) {
	const navigate = useNavigate();

	const customerColumns = useMemo<MRT_ColumnDef<OutstandingCustomerRow>[]>(
		() => [
			{
				accessorKey: 'customer_name',
				header: 'Customer',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				accessorFn: (row) => row.customer_name ?? '',
				Cell: ({ row }) => (
					<span className="font-medium">{row.original.customer_name || '—'}</span>
				)
			},
			{
				accessorKey: 'customer_phone',
				header: 'Phone',
				accessorFn: (row) => row.customer_phone ?? '—'
			},
			{
				accessorKey: 'open_sales',
				header: 'Open sales',
				size: 120,
				accessorFn: (row) => Number(row.open_sales) || 0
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
				accessorKey: 'store_credit_balance',
				header: 'Store credit',
				size: 140,
				accessorFn: (row) => Number(row.store_credit_balance) || 0,
				Cell: ({ row }) => (
					<span className="tabular-nums">
						{formatGhsCurrency(Number(row.original.store_credit_balance) || 0, 2, 2)}
					</span>
				)
			}
		],
		[]
	);

	const salesColumns = useMemo<MRT_ColumnDef<OutstandingSaleRow>[]>(
		() => [
			{
				accessorKey: 'invoice_number',
				header: 'Invoice',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				accessorFn: (row) => row.invoice_number ?? row.id,
				Cell: ({ row }) => (
					<Link
						to={`/trading/sales/${row.original.id}`}
						className="font-medium"
						sx={{ textDecoration: 'underline' }}
					>
						#{row.original.invoice_number || row.original.id}
					</Link>
				)
			},
			{
				accessorKey: 'customer',
				header: 'Customer',
				accessorFn: (row) => row.customer ?? '—'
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

	if (props.mode === 'customer') {
		const { data, isLoading, onViewSales } = props;
		return (
			<div className="flex flex-col flex-auto min-h-0 w-full">
				<DataTable
					data={data}
					columns={customerColumns}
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
						onClick: () => onViewSales(row.original),
						sx: { cursor: 'pointer' }
					})}
					renderRowActionMenuItems={({ closeMenu, row }) => [
						<MenuItem
							key="view-sales"
							onClick={() => {
								onViewSales(row.original);
								closeMenu();
							}}
						>
							<ListItemIcon>
								<FuseSvgIcon>heroicons-outline:eye</FuseSvgIcon>
							</ListItemIcon>
							View sales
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
				columns={salesColumns}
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
					onClick: () => navigate(`/trading/sales/${row.original.id}`),
					sx: { cursor: 'pointer' }
				})}
				renderRowActionMenuItems={({ closeMenu, row }) => [
					<MenuItem
						key="open"
						onClick={() => {
							navigate(`/trading/sales/${row.original.id}`);
							closeMenu();
						}}
					>
						<ListItemIcon>
							<FuseSvgIcon>heroicons-outline:arrow-top-right-on-square</FuseSvgIcon>
						</ListItemIcon>
						Open sale
					</MenuItem>
				]}
			/>
		</div>
	);
}

export default OutstandingBalancesTable;
