'use client';

import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import ListItemIcon from '@mui/material/ListItemIcon';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import useNavigate from '@fuse/hooks/useNavigate';
import type { ContactSale } from '../../ContactsApi';
import { formatGhsCurrency } from '@/app/(control-panel)/dashboards/analytics/daily-sales/formatGhsCurrency';

type ContactSalesTableProps = {
	data: ContactSale[];
	isLoading: boolean;
	isError?: boolean;
};

function ContactSalesTable({ data, isLoading, isError }: ContactSalesTableProps) {
	const navigate = useNavigate();

	const columns = useMemo<MRT_ColumnDef<ContactSale>[]>(
		() => [
			{
				id: 'date',
				header: 'Date',
				size: 140,
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				accessorFn: (row) => {
					const when = row.sale_date || row.created_at;
					return when ? new Date(when).getTime() : 0;
				},
				Cell: ({ row }) => {
					const when = row.original.sale_date || row.original.created_at;
					return when
						? new Date(when).toLocaleDateString('en-US', {
								month: 'short',
								day: 'numeric',
								year: 'numeric'
							})
						: '—';
				}
			},
			{
				accessorKey: 'invoice_number',
				header: 'Invoice',
				size: 140,
				accessorFn: (row) => row.invoice_number || row.id,
				Cell: ({ row }) => (
					<Link
						to={`/trading/sales/${row.original.id}`}
						className="font-medium"
						sx={{ textDecoration: 'underline' }}
					>
						#{row.original.invoice_number || row.original.id.slice(0, 8)}
					</Link>
				)
			},
			{
				id: 'items',
				header: 'Items',
				size: 90,
				accessorFn: (row) => Number(row.number_of_items) || 0
			},
			{
				accessorKey: 'total_amount',
				header: 'Amount',
				size: 130,
				accessorFn: (row) => Number(row.total_amount) || 0,
				Cell: ({ row }) => (
					<span className="tabular-nums font-medium">
						{formatGhsCurrency(Number(row.original.total_amount) || 0, 2, 2)}
					</span>
				)
			},
			{
				accessorKey: 'current_status',
				header: 'Status',
				size: 120,
				accessorFn: (row) => row.current_status || '—'
			},
			{
				id: 'attendant',
				header: 'Attendant',
				accessorFn: (row) =>
					`${row.attendant_first_name || ''} ${row.attendant_last_name || ''}`.trim() || '—',
				Cell: ({ row }) => {
					const name =
						`${row.original.attendant_first_name || ''} ${row.original.attendant_last_name || ''}`.trim();
					return name || '—';
				}
			}
		],
		[]
	);

	if (isError) {
		return (
			<Paper
				className="flex flex-col flex-auto shadow-1 rounded-t-lg overflow-hidden rounded-b-none w-full h-full items-center justify-center p-10"
				elevation={0}
			>
				<Typography color="error">Could not load sales.</Typography>
			</Paper>
		);
	}

	return (
		<Paper
			className="flex flex-col flex-auto shadow-1 rounded-t-lg overflow-hidden rounded-b-none w-full h-full"
			elevation={0}
		>
			<DataTable
				data={data}
				columns={columns}
				state={{ isLoading }}
				initialState={{
					density: 'compact',
					showColumnFilters: false,
					showGlobalFilter: true,
					sorting: [{ id: 'date', desc: true }]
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
		</Paper>
	);
}

export default ContactSalesTable;
