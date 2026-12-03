'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import TextField from '@mui/material/TextField';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FuseLoading from '@fuse/core/FuseLoading';
import {
	useGetAdminTenantSettlementSummaryQuery,
	useGetAdminTenantSettlementsQuery,
	useCreateAdminTenantSettlementMutation,
	useMarkAdminSettlementPaidMutation,
	useApproveAdminSettlementMutation,
	useRejectAdminSettlementMutation
} from './TenantsDirectoryApi';
import { formatGhsCurrency } from '../dashboards/analytics/daily-sales/formatGhsCurrency';
import { formatDate } from '../merchants/merchantFormatters';
import {
	formatPayoutSnapshot,
	settlementStatusColor,
	settlementStatusLabel
} from '../trading/order-settlements/settlementUtils';

type AdminTenantSettlementsPanelProps = {
	tenantId: string;
};

export default function AdminTenantSettlementsPanel({ tenantId }: AdminTenantSettlementsPanelProps) {
	const [amount, setAmount] = useState('');
	const [note, setNote] = useState('');
	const [payoutRefById, setPayoutRefById] = useState<Record<string, string>>({});
	const [rejectReasonById, setRejectReasonById] = useState<Record<string, string>>({});
	const [formError, setFormError] = useState('');

	const { data: summary, isFetching: summaryLoading, refetch: refetchSummary } = useGetAdminTenantSettlementSummaryQuery(tenantId);
	const { data: rows = [], isFetching: rowsLoading, refetch: refetchRows } = useGetAdminTenantSettlementsQuery(tenantId);
	const [createSettlement, { isLoading: creating }] = useCreateAdminTenantSettlementMutation();
	const [markPaid, { isLoading: markingPaid }] = useMarkAdminSettlementPaidMutation();
	const [approve, { isLoading: approving }] = useApproveAdminSettlementMutation();
	const [reject, { isLoading: rejecting }] = useRejectAdminSettlementMutation();

	const available = Math.max(0, Number(summary?.available_balance ?? 0));
	const digitalCollected = Number(summary?.digital_collected ?? 0);
	const settledPaid = Number(summary?.settled_paid ?? 0);
	const overpaidBy = Math.max(0, settledPaid - digitalCollected);

	const refresh = () => {
		refetchSummary();
		refetchRows();
	};

	const onCreate = async () => {
		setFormError('');
		const parsed = Number(amount);
		if (!Number.isFinite(parsed) || parsed <= 0) {
			setFormError('Enter a payout amount greater than zero.');
			return;
		}
		if (available <= 0) {
			setFormError('No available balance to pay out.');
			return;
		}
		if (parsed > available + 0.001) {
			setFormError(`Amount exceeds available balance (GHS ${available.toFixed(2)}).`);
			return;
		}
		try {
			await createSettlement({ tenantId, amount: parsed, note: note.trim() || undefined }).unwrap();
			setAmount('');
			setNote('');
			refresh();
		} catch (err: any) {
			setFormError(err?.data?.message || err?.message || 'Could not create settlement.');
		}
	};

	const onApprove = async (id: string) => {
		try {
			await approve(id).unwrap();
			refresh();
		} catch (_) {
			/* ignore */
		}
	};

	const onReject = async (id: string) => {
		try {
			await reject({ id, reason: rejectReasonById[id]?.trim() || undefined }).unwrap();
			refresh();
		} catch (_) {
			/* ignore */
		}
	};

	const onMarkPaid = async (id: string) => {
		try {
			await markPaid({
				id,
				payout_reference: payoutRefById[id]?.trim() || undefined
			}).unwrap();
			refresh();
		} catch (_) {
			/* ignore */
		}
	};

	if (summaryLoading && rowsLoading && !summary) {
		return (
			<Box className="flex min-h-[80px] items-center justify-center py-4">
				<FuseLoading />
			</Box>
		);
	}

	const parsedAmount = Number(amount);
	const amountExceeds =
		Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount > available + 0.001;
	const canCreate =
		Number.isFinite(parsedAmount) &&
		parsedAmount > 0 &&
		available > 0 &&
		!amountExceeds &&
		!creating;

	return (
		<Box>
			<Typography variant="subtitle2" fontWeight={700} className="mb-2">
				Order settlements
			</Typography>
			<Box className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
				<Box className="rounded-xl border border-divider px-3 py-2.5">
					<Typography variant="caption" color="text.secondary">
						Digital collected
					</Typography>
					<Typography fontWeight={700}>{formatGhsCurrency(digitalCollected, 2, 2)}</Typography>
				</Box>
				<Box className="rounded-xl border border-divider px-3 py-2.5">
					<Typography variant="caption" color="text.secondary">
						Paid out
					</Typography>
					<Typography fontWeight={700} color="success.main">
						{formatGhsCurrency(settledPaid, 2, 2)}
					</Typography>
				</Box>
				<Box className="rounded-xl border border-divider px-3 py-2.5">
					<Typography variant="caption" color="text.secondary">
						Pending
					</Typography>
					<Typography fontWeight={700} color="warning.main">
						{formatGhsCurrency(summary?.pending_settlements ?? 0, 2, 2)}
					</Typography>
				</Box>
				<Box className="rounded-xl border border-divider px-3 py-2.5">
					<Typography variant="caption" color="text.secondary">
						Available
					</Typography>
					<Typography fontWeight={700} color="primary.main">
						{formatGhsCurrency(available, 2, 2)}
					</Typography>
				</Box>
			</Box>

			{overpaidBy > 0.01 ? (
				<Typography variant="body2" color="error" className="mb-2">
					Paid out exceeds digital collected by {formatGhsCurrency(overpaidBy, 2, 2)}. Further manual
					payouts are blocked until new collections arrive.
				</Typography>
			) : null}

			<Box className="mb-3 rounded-lg border border-divider p-3">
				<Box className="flex flex-wrap items-center gap-2">
					<TextField
						size="small"
						label="Manual payout (GHS)"
						type="number"
						value={amount}
						onChange={(e) => {
							setFormError('');
							setAmount(e.target.value);
						}}
						error={Boolean(formError) || amountExceeds}
						inputProps={{ min: 0, max: available, step: '0.01' }}
						sx={{ minWidth: 180 }}
					/>
					<TextField
						size="small"
						label="Note (optional)"
						value={note}
						onChange={(e) => setNote(e.target.value)}
						sx={{ flex: 1, minWidth: 160 }}
					/>
					<Button variant="contained" onClick={onCreate} disabled={!canCreate}>
						Create settlement
					</Button>
				</Box>
				<Typography
					variant="caption"
					color={formError || amountExceeds ? 'error' : 'text.secondary'}
					className="mt-1.5 block"
				>
					{formError ||
						(amountExceeds
							? `Max available: GHS ${available.toFixed(2)}`
							: available > 0
								? `Available: GHS ${available.toFixed(2)}`
								: 'No available balance')}
				</Typography>
			</Box>

			{rows.length === 0 ? (
				<Typography variant="body2" color="text.secondary">
					No settlements for this tenant.
				</Typography>
			) : (
				<Box className="space-y-2">
					{rows.map((row: any) => {
						const status = String(row.status || '').toLowerCase();
						const isRequested = status === 'requested';
						const isPending = status === 'pending';
						const isPaid = status === 'paid';
						return (
							<Box key={row.id} className="rounded-lg border border-divider p-2">
								<Box className="flex flex-wrap items-start justify-between gap-2">
									<Box>
										<Typography fontWeight={600}>{formatGhsCurrency(Number(row.amount || 0), 2, 2)}</Typography>
										<Typography variant="caption" color="text.secondary">
											{formatDate(row.created_at ?? undefined)}
											{row.source === 'merchant' ? ' · Merchant request' : ' · Admin'}
										</Typography>
										{row.payout_snapshot ? (
											<Typography variant="caption" display="block" color="text.secondary">
												Pay to: {formatPayoutSnapshot(row.payout_snapshot)}
											</Typography>
										) : null}
										{row.rejection_reason ? (
											<Typography variant="caption" display="block" color="error.main">
												Rejected: {row.rejection_reason}
											</Typography>
										) : null}
									</Box>
									<Chip size="small" label={settlementStatusLabel(status)} color={settlementStatusColor(status)} variant={isPaid ? 'filled' : 'outlined'} />
								</Box>
								{isRequested ? (
									<Box className="mt-2 flex flex-wrap items-center gap-2">
										<TextField
											size="small"
											placeholder="Rejection reason"
											value={rejectReasonById[row.id] ?? ''}
											onChange={(e) => setRejectReasonById((prev) => ({ ...prev, [row.id]: e.target.value }))}
											sx={{ flex: 1, minWidth: 160 }}
										/>
										<Button size="small" variant="contained" onClick={() => onApprove(row.id)} disabled={approving}>
											Approve
										</Button>
										<Button size="small" color="error" variant="outlined" onClick={() => onReject(row.id)} disabled={rejecting}>
											Reject
										</Button>
									</Box>
								) : null}
								{isPending ? (
									<Box className="mt-2 flex flex-wrap items-center gap-2">
										<TextField
											size="small"
											placeholder="Payout ref"
											value={payoutRefById[row.id] ?? ''}
											onChange={(e) => setPayoutRefById((prev) => ({ ...prev, [row.id]: e.target.value }))}
											sx={{ width: 160 }}
										/>
										<Button size="small" variant="outlined" onClick={() => onMarkPaid(row.id)} disabled={markingPaid}>
											Mark paid
										</Button>
									</Box>
								) : null}
							</Box>
						);
					})}
				</Box>
			)}
		</Box>
	);
}
