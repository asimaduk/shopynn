'use client';

import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
	Alert,
	Box,
	Button,
	Paper,
	Stack,
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableRow,
	TextField,
	Typography
} from '@mui/material';
import FuseLoading from '@fuse/core/FuseLoading';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import { hasPermissionCodes } from '@auth/permissions';
import useUser from '@auth/useUser';
import {
	useAdminRefundVasTransactionMutation,
	useListAdminVasCommissionWithdrawalsQuery,
	usePayAdminVasCommissionWithdrawalMutation,
	useRejectAdminVasCommissionWithdrawalMutation
} from '../../trading/vas/VasApi';

function money(n: number | string | undefined) {
	const v = Number(n);
	return Number.isFinite(v) ? v.toFixed(2) : '0.00';
}

function VasOpsPageContent() {
	const { data: user } = useUser();
	const canCredit = hasPermissionCodes(user, 'vas.wallet.credit');
	const { data: withdrawalsPage, isLoading, refetch } = useListAdminVasCommissionWithdrawalsQuery(
		{ status: 'PENDING', limit: 100 },
		{ skip: !canCredit }
	);
	const withdrawals = withdrawalsPage?.items || [];
	const [pay, payState] = usePayAdminVasCommissionWithdrawalMutation();
	const [reject, rejectState] = useRejectAdminVasCommissionWithdrawalMutation();
	const [refund, refundState] = useAdminRefundVasTransactionMutation();

	const [refundId, setRefundId] = useState('');
	const [refundNote, setRefundNote] = useState('');

	const pending = useMemo(() => withdrawals.filter((w) => w.status === 'PENDING'), [withdrawals]);

	if (!canCredit) {
		return (
			<Box className="p-6">
				<Typography>You do not have permission to manage VAS wallet ops.</Typography>
			</Box>
		);
	}

	const markPaid = async (id: string) => {
		try {
			await pay({ id }).unwrap();
			toast.success('Marked paid.');
			refetch();
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Failed.');
		}
	};

	const markRejected = async (id: string) => {
		try {
			await reject({ id, note: 'Rejected by ops' }).unwrap();
			toast.success('Rejected — commission restored.');
			refetch();
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Failed.');
		}
	};

	const submitRefund = async () => {
		const id = refundId.trim();
		if (!id) {
			toast.error('Enter a transaction id.');
			return;
		}
		if (!refundNote.trim()) {
			toast.error('Add a refund note for the shop.');
			return;
		}
		try {
			const result = await refund({ id, note: refundNote.trim() }).unwrap();
			toast.success(
				`Refunded. Float +${money(result.float_credited)}; clawback ${money(result.commission_clawed)}` +
					(result.commission_shortfall > 0
						? ` (shortfall ${money(result.commission_shortfall)})`
						: '')
			);
			setRefundId('');
			setRefundNote('');
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Refund failed.');
		}
	};

	return (
		<Box className="flex h-full w-full flex-auto flex-col gap-4 px-4 pb-8 pt-6 sm:px-6 sm:pt-8">
			<PageBreadcrumb className="mb-1" />
			<Box>
				<Typography component="h1" className="text-3xl font-extrabold tracking-tight">
					VAS ops
				</Typography>
				<Typography variant="body2" color="text.secondary" className="mt-1 max-w-2xl">
					Pay commission withdrawals and refund SUCCESS vends for edge cases. Shops cannot request refunds —
					they only see REFUNDED status after you act.
				</Typography>
			</Box>

			<Paper className="p-4">
				<Typography variant="h6" className="mb-2">
					Refund SUCCESS transaction
				</Typography>
				<Alert severity="warning" className="mb-3">
					Only use for confirmed provider/customer edge cases. Credits float by the face vend amount and claws
					back remaining commission balance.
				</Alert>
				<Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
					<TextField
						label="Transaction id"
						value={refundId}
						onChange={(e) => setRefundId(e.target.value)}
						size="small"
						fullWidth
					/>
					<TextField
						label="Note (shown to shop)"
						value={refundNote}
						onChange={(e) => setRefundNote(e.target.value)}
						size="small"
						fullWidth
					/>
					<Button
						variant="contained"
						color="warning"
						disabled={refundState.isLoading}
						onClick={() => void submitRefund()}
						sx={{ textTransform: 'none', fontWeight: 700, whiteSpace: 'nowrap' }}
					>
						{refundState.isLoading ? 'Refunding…' : 'Refund'}
					</Button>
				</Stack>
			</Paper>

			<Paper className="overflow-auto p-4">
				<Typography variant="h6" className="mb-2">
					Pending commission withdrawals
				</Typography>
				{isLoading ? (
					<FuseLoading />
				) : pending.length === 0 ? (
					<Typography variant="body2" color="text.secondary">
						No pending withdrawals.
					</Typography>
				) : (
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Date</TableCell>
								<TableCell>Tenant</TableCell>
								<TableCell>Amount</TableCell>
								<TableCell>Note / payout</TableCell>
								<TableCell align="right">Actions</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{pending.map((w) => (
								<TableRow key={w.id}>
									<TableCell>
										{w.created_at ? new Date(w.created_at).toLocaleString() : '—'}
									</TableCell>
									<TableCell className="font-mono text-xs">{w.tenant_id}</TableCell>
									<TableCell>GHS {money(w.amount)}</TableCell>
									<TableCell>{w.note || w.payout_hint || '—'}</TableCell>
									<TableCell align="right">
										<Stack direction="row" spacing={1} justifyContent="flex-end">
											<Button
												size="small"
												variant="contained"
												disabled={payState.isLoading}
												onClick={() => void markPaid(w.id)}
												sx={{ textTransform: 'none' }}
											>
												Mark paid
											</Button>
											<Button
												size="small"
												color="inherit"
												disabled={rejectState.isLoading}
												onClick={() => void markRejected(w.id)}
												sx={{ textTransform: 'none' }}
											>
												Reject
											</Button>
										</Stack>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</Paper>
		</Box>
	);
}

export default function VasOpsPage() {
	return (
		<PlanFeatureGate
			requiredFeatures={['tenants.directory.view']}
			requiredPermissions={['tenants.directory.view', 'vas.wallet.credit']}
		>
			<VasOpsPageContent />
		</PlanFeatureGate>
	);
}
