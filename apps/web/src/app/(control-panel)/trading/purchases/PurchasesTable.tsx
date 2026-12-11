import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import { Paper } from '@mui/material';
import Typography from '@mui/material/Typography';
import Link from '@fuse/core/Link';
import { Purchase } from '../TradingApi';
import { formatCurrency } from 'src/app/(control-panel)/reports/reportMappers';
import { PurchasePaymentStatusChip } from './purchasePaymentStatus';
import { purchaseReceiptPath } from '@/utils/recordPaths';

function PurchasesTable({ purchases }) {

	const columns = useMemo<MRT_ColumnDef<Purchase>[]>(
		() => [
			{
				accessorKey: 'created_at',
				header: 'Date',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				accessorFn: (row) => new Date(row.created_at).toLocaleString()
			},
			{
				accessorKey: 'invoice_number',
				header: 'Invoice #',
				size: 64,
				Cell: ({ row }) => (
					<Typography
						component={Link}
						to={purchaseReceiptPath(row.original.invoice_number, row.original.id)}
						role="button"
						className="underline"
						sx={{
							color: 'primary.main',
							fontWeight: 600,
							'&:hover': { color: 'primary.dark' }
						}}
					>
						{row.original.invoice_number}
					</Typography>
				)
			},
			{
				id: 'supplier',
				accessorKey: 'supplier',
				accessorFn: (row) => row.supplier,
				header: 'Supplier',
			},
			{
				id: 'total_amount',
				accessorFn: (row) => Number(row.total_amount ?? 0),
				header: 'Total (GHS)',
				size: 120,
				Cell: ({ row }) => (
					<Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
						{formatCurrency(row.original.total_amount)}
					</Typography>
				)
			},
			{ 
				id: 'number_of_items', 
				accessorFn: (row) => row.number_of_items, 
				header: 'Items',
			},
			{
				id: 'payment_status',
				accessorFn: (row) => Number((row as any).payment_status ?? 0),
				header: 'Payment',
				size: 120,
				Cell: ({ row }) => (
					<PurchasePaymentStatusChip status={(row.original as any).payment_status} />
				)
			},
			{
				id: 'attendant',
				accessorFn: (row) => {
					const full =
						(row.attendant && String(row.attendant).trim()) ||
						(row.receiver_name && String(row.receiver_name).trim()) ||
						`${row.receiver_first_name ?? ''} ${row.receiver_last_name ?? ''}`.trim();
					return full || '—';
				},
				header: 'Attendant',
				Cell: ({ cell }) => (
					<Typography variant="body2">{String(cell.getValue() ?? '—')}</Typography>
				)
			},
		],
		[]
	);

	return (
		<Paper
			className="flex flex-col flex-auto shadow-1 rounded-t-lg overflow-hidden rounded-b-none w-full h-full"
			elevation={0}
		>
			<DataTable
				initialState={{
					density: 'compact',
					showColumnFilters: false,
					showGlobalFilter: true,
					columnPinning: {
						left: ['mrt-row-expand', 'mrt-row-select'],
						right: ['mrt-row-actions']
					},
					pagination: {
						pageIndex: 0,
						pageSize: 20
					}
				}}
				enableRowSelection={false}
				data={purchases || []}
				columns={columns}
				enableRowActions={false}
				// renderRowActionMenuItems={({ closeMenu, row, table }) => [
				// 	<MenuItem
				// 		key={0}
				// 		onClick={() => {
				// 			removeOrders([row.original.id]);
				// 			closeMenu();
				// 			table.resetRowSelection();
				// 		}}
				// 	>
				// 		<ListItemIcon>
				// 			<FuseSvgIcon>heroicons-outline:trash</FuseSvgIcon>
				// 		</ListItemIcon>
				// 		Delete
				// 	</MenuItem>
				// ]}
				// renderTopToolbarCustomActions={({ table }) => {
				// 	const { rowSelection } = table.getState();

				// 	if (Object.keys(rowSelection).length === 0) {
				// 		return null;
				// 	}

				// 	return (
				// 		<Button
				// 			variant="contained"
				// 			size="small"
				// 			onClick={() => {
				// 				const selectedRows = table.getSelectedRowModel().rows;
				// 				removeOrders(selectedRows.map((row) => row.original.id));
				// 				table.resetRowSelection();
				// 			}}
				// 			className="flex shrink min-w-9 ltr:mr-2 rtl:ml-2"
				// 			color="secondary"
				// 		>
				// 			<FuseSvgIcon size={16}>heroicons-outline:trash</FuseSvgIcon>
				// 			<span className="hidden sm:flex mx-2">Delete selected items</span>
				// 		</Button>
				// 	);
				// }}
			/>
		</Paper>
	);
}

export default PurchasesTable;
