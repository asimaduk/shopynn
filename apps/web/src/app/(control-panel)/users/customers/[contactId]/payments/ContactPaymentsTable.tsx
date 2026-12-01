'use client';

import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import type { ContactPayment } from '../../ContactsApi';
import { formatGhsCurrency } from '@/app/(control-panel)/dashboards/analytics/daily-sales/formatGhsCurrency';

function formatMethod(raw?: string | null): string {
	const v = String(raw || '')
		.trim()
		.toLowerCase();
	if (!v) return 'Payment';
	if (v === 'mobile_money' || v === 'momo') return 'MoMo';
	if (v === 'store_credit') return 'Store credit';
	if (v === 'card') return 'Card';
	if (v === 'cash') return 'Cash';
	return raw || 'Payment';
}

type ContactPaymentsTableProps = {
	data: ContactPayment[];
	isLoading: boolean;
	isError?: boolean;
};

function ContactPaymentsTable({ data, isLoading, isError }: ContactPaymentsTableProps) {
	const columns = useMemo<MRT_ColumnDef<ContactPayment>[]>(
		() => [
			{
				accessorKey: 'created_at',
				header: 'Date',
				size: 180,
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				accessorFn: (row) => (row.created_at ? new Date(row.created_at).getTime() : 0),
				Cell: ({ row }) =>
					row.original.created_at
						? new Date(row.original.created_at).toLocaleString('en-US', {
								month: 'short',
								day: 'numeric',
								year: 'numeric',
								hour: '2-digit',
								minute: '2-digit'
							})
						: '—'
			},
			{
				accessorKey: 'amount',
				header: 'Amount',
				size: 130,
				accessorFn: (row) => Number(row.amount) || 0,
				Cell: ({ row }) => (
					<span className="tabular-nums font-medium">
						{formatGhsCurrency(Number(row.original.amount) || 0, 2, 2)}
					</span>
				)
			},
			{
				id: 'method',
				header: 'Method',
				size: 160,
				accessorFn: (row) => formatMethod(row.payment_method_type),
				Cell: ({ row }) => (
					<div className="flex items-center gap-1.5 min-w-0">
						<span className="truncate">{formatMethod(row.original.payment_method_type)}</span>
						{row.original.source === 'pos_sale' ? (
							<Chip
								size="small"
								label="POS"
								variant="outlined"
								sx={{
									height: 22,
									color: 'text.secondary',
									borderColor: 'divider',
									bgcolor: 'action.hover'
								}}
							/>
						) : null}
					</div>
				)
			},
			{
				accessorKey: 'status',
				header: 'Status',
				size: 120,
				accessorFn: (row) => row.status || '—'
			},
			{
				id: 'reference',
				header: 'Reference',
				accessorFn: (row) => row.transaction_ref || row.payment_number || '—',
				Cell: ({ row }) => (
					<span className="font-mono text-sm opacity-80">
						{row.original.transaction_ref || row.original.payment_number || '—'}
					</span>
				)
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
				<Typography color="error">Could not load payments.</Typography>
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
					sorting: [{ id: 'created_at', desc: true }]
				}}
				enableRowSelection={false}
				enableRowActions={false}
				globalFilterFn="contains"
			/>
		</Paper>
	);
}

export default ContactPaymentsTable;
