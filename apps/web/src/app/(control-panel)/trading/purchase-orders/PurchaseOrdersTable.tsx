'use client';

import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import { Paper } from '@mui/material';
import Typography from '@mui/material/Typography';
import Link from '@fuse/core/Link';
import type { PurchaseOrder } from './PurchaseOrdersApi';
import { PurchaseOrderStatusChip } from './poStatusChip';

type Props = {
	orders: PurchaseOrder[];
};

export default function PurchaseOrdersTable({ orders }: Props) {
	const columns = useMemo<MRT_ColumnDef<PurchaseOrder>[]>(
		() => [
			{
				accessorKey: 'created_at',
				header: 'Created',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				Cell: ({ row }) => new Date(row.original.created_at).toLocaleString()
			},
			{
				id: 'id',
				header: 'PO #',
				size: 120,
				Cell: ({ row }) => (
					<Typography
						component={Link}
						to={`/trading/purchase-orders/${row.original.id}`}
						className="underline"
						sx={{ color: 'primary.main', fontWeight: 600 }}
					>
						{String(row.original.id).slice(0, 8).toUpperCase()}
					</Typography>
				)
			},
			{ accessorKey: 'supplier_name', header: 'Supplier' },
			{ accessorKey: 'warehouse_name', header: 'Store' },
			{
				accessorKey: 'status',
				header: 'Status',
				Cell: ({ row }) => <PurchaseOrderStatusChip status={row.original.status} />
			},
			{
				id: 'lines',
				header: 'Lines',
				accessorFn: (row) =>
					row.lines?.length ??
					(typeof row.line_count === 'number' ? row.line_count : '—'),
				size: 72
			},
			{
				accessorKey: 'expected_date',
				header: 'Expected',
				Cell: ({ row }) =>
					row.original.expected_date
						? new Date(row.original.expected_date).toLocaleDateString()
						: '—'
			}
		],
		[]
	);

	return (
		<Paper
			className="flex h-full w-full flex-auto flex-col overflow-hidden rounded-t-lg rounded-b-none shadow-1"
			elevation={0}
		>
			<DataTable
				initialState={{
					density: 'compact',
					showColumnFilters: false,
					showGlobalFilter: true,
					sorting: [{ id: 'created_at', desc: true }]
				}}
				columns={columns}
				data={orders}
			/>
		</Paper>
	);
}