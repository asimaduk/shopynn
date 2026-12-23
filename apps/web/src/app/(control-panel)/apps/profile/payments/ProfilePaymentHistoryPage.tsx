'use client';

import { useEffect, useMemo } from 'react';
import type { MRT_ColumnDef } from 'material-react-table';
import useNavigate from '@fuse/hooks/useNavigate';
import useUser from '@auth/useUser';
import FuseLoading from '@fuse/core/FuseLoading';
import { canManageSubscription } from '@auth/permissions';
import GlobalStyles from '@mui/material/GlobalStyles';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import NavLinkAdapter from '@fuse/core/NavLinkAdapter';
import DataTable from 'src/components/data-table/DataTable';
import { useGetSubscriptionBillingPaymentsQuery } from '../../../billing/SubscriptionApi';
import type { PaymentRecord } from '../../../billing/SubscriptionApi';
import PaymentStatusPill, { paymentStatusLabel } from 'src/components/PaymentStatusPill';

function methodLabel(m?: string) {
	if (!m) return '—';
	return String(m).toLowerCase().includes('mobile') ? 'Mobile money' : 'Card';
}

function formatAmount(row: PaymentRecord) {
	return `${row.currency || 'GHS'} ${Number(row.amount || 0).toFixed(2)}`;
}

function formatDate(value?: string) {
	if (!value) return '—';
	return new Date(value).toLocaleString('en-US', {
		month: 'short',
		day: 'numeric',
		year: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});
}

export default function ProfilePaymentHistoryPage() {
	const navigate = useNavigate();
	const { data: user, subscriptionExpired } = useUser();
	const { data: payments, isLoading } = useGetSubscriptionBillingPaymentsQuery();

	const canViewBilling = canManageSubscription(user, { allowWhenSubscriptionExpired: subscriptionExpired });
	const rows = useMemo(() => (Array.isArray(payments) ? payments : []), [payments]);

	const columns = useMemo<MRT_ColumnDef<PaymentRecord>[]>(
		() => [
			{
				accessorKey: 'created_at',
				header: 'Date',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				accessorFn: (row) => (row.created_at ? new Date(row.created_at).getTime() : 0),
				Cell: ({ row }) => formatDate(row.original.created_at)
			},
			{
				accessorKey: 'amount',
				header: 'Amount',
				accessorFn: (row) => Number(row.amount || 0),
				Cell: ({ row }) => (
					<span className="tabular-nums font-medium">{formatAmount(row.original)}</span>
				)
			},
			{
				id: 'method',
				header: 'Method',
				accessorFn: (row) => methodLabel(row.payment_method || row.payment_method_type),
				Cell: ({ row }) => methodLabel(row.original.payment_method || row.original.payment_method_type)
			},
			{
				accessorKey: 'status',
				header: 'Status',
				accessorFn: (row) => paymentStatusLabel(row.status),
				Cell: ({ row }) => <PaymentStatusPill status={row.original.status} />
			},
			{
				id: 'reference',
				header: 'Reference',
				accessorFn: (row) => row.transaction_ref || row.reference || '—',
				Cell: ({ row }) => (
					<span className="font-mono text-sm opacity-80">
						{row.original.transaction_ref || row.original.reference || '—'}
					</span>
				)
			}
		],
		[]
	);

	useEffect(() => {
		if (user != null && !canViewBilling) {
			navigate('/apps/profile');
		}
	}, [user, canViewBilling, navigate]);

	if (user == null) return <FuseLoading />;
	if (!canViewBilling) return <FuseLoading />;

	return (
		<>
			<GlobalStyles styles={() => ({ '#root': { maxHeight: '100vh' } })} />
			<div className="flex h-full w-full flex-col px-4">
				<Box className="flex shrink-0 flex-col gap-4 py-6 sm:flex-row sm:items-center sm:justify-between">
					<Box className="flex items-center gap-3">
						<Box
							className="flex shrink-0 items-center justify-center rounded-xl"
							sx={{ width: 48, height: 48, bgcolor: 'primary.main', color: 'primary.contrastText' }}
						>
							<FuseSvgIcon size={26}>heroicons-outline:clock</FuseSvgIcon>
						</Box>
						<div>
							<Typography variant="h5" fontWeight="bold">
								Billing payment history
							</Typography>
							<Typography variant="body2" color="text.secondary">
								Subscription plan payments for your business
							</Typography>
						</div>
					</Box>
					<Button
						component={NavLinkAdapter}
						to="/apps/profile"
						variant="outlined"
						size="small"
						startIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-left</FuseSvgIcon>}
					>
						Back to profile
					</Button>
				</Box>

				<Paper
					className="flex h-full w-full flex-auto flex-col overflow-hidden rounded-t-lg rounded-b-none shadow-1"
					elevation={0}
				>
					<DataTable
						data={rows}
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
			</div>
		</>
	);
}
