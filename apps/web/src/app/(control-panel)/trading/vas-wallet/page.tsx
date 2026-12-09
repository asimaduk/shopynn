'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
	Alert,
	Box,
	Button,
	Chip,
	Paper,
	Stack,
	Table,
	TableBody,
	TableCell,
	TableHead,
	TablePagination,
	TableRow,
	TextField,
	Typography
} from '@mui/material';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import { hasPermissionCodes } from '@auth/permissions';
import useUser from '@auth/useUser';
import { formatVasLedgerType, formatVasServiceLabel } from '@/utils/vasBrands';
import {
	useCreateVasCommissionWithdrawalMutation,
	useCreateVasDepositRequestMutation,
	useGetVasCommissionSummaryQuery,
	useGetVasWalletQuery,
	useListVasCommissionEarningsQuery,
	useListVasCommissionWithdrawalsQuery,
	useListVasDepositRequestsQuery,
	useListVasLedgerQuery,
	useListVasTransactionsQuery,
	useTransferVasCommissionToFloatMutation
} from '../vas/VasApi';

const PAGE_SIZE_OPTIONS = [10, 25, 50];
const DEFAULT_ROWS = 10;

const FLOAT = { accent: '#0F766E', soft: '#CCFBF1', ink: '#115E59' };
const COMMISSION = { accent: '#B45309', soft: '#FEF3C7', ink: '#92400E' };
const DEPOSIT = { accent: '#1D4ED8', soft: '#DBEAFE', ink: '#1E40AF' };
const LEDGER = { accent: '#475569', soft: '#F1F5F9', ink: '#334155' };

function money(n: number | string | undefined) {
	const v = Number(n);
	return Number.isFinite(v) ? v.toFixed(2) : '0.00';
}

const STATUS_PILL: Record<string, { label: string; color: string; soft: string }> = {
	SUCCESS: { label: 'Success', color: '#047857', soft: '#D1FAE5' },
	APPROVED: { label: 'Approved', color: '#047857', soft: '#D1FAE5' },
	PAID: { label: 'Paid', color: '#047857', soft: '#D1FAE5' },
	PENDING: { label: 'Pending', color: '#B45309', soft: '#FEF3C7' },
	FAILED: { label: 'Failed', color: '#B91C1C', soft: '#FEE2E2' },
	REJECTED: { label: 'Rejected', color: '#B91C1C', soft: '#FEE2E2' },
	REFUNDED: { label: 'Refunded', color: '#1D4ED8', soft: '#DBEAFE' }
};

function StatusPill({ status }: { status?: string | null }) {
	const key = String(status || '').trim().toUpperCase();
	const tone = STATUS_PILL[key] || {
		label: key
			? key
					.split(/[_-]+/)
					.map((p) => p.charAt(0) + p.slice(1).toLowerCase())
					.join(' ')
			: 'Unknown',
		color: '#475569',
		soft: '#F1F5F9'
	};
	return (
		<span
			className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide"
			style={{ backgroundColor: tone.soft, color: tone.color }}
		>
			<span
				className="h-1.5 w-1.5 shrink-0 rounded-sm"
				style={{ backgroundColor: tone.color }}
				aria-hidden
			/>
			{tone.label}
		</span>
	);
}

function SectionIcon({
	icon,
	soft,
	accent
}: {
	icon: string;
	soft: string;
	accent: string;
}) {
	return (
		<Box
			className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
			sx={{ backgroundColor: soft, color: accent }}
		>
			<FuseSvgIcon size={18}>{icon}</FuseSvgIcon>
		</Box>
	);
}

function SectionHeader({
	icon,
	soft,
	accent,
	title,
	subtitle,
	action
}: {
	icon: string;
	soft: string;
	accent: string;
	title: string;
	subtitle?: string;
	action?: ReactNode;
}) {
	return (
		<Box className="mb-3 flex items-start justify-between gap-3">
			<Box className="flex min-w-0 items-start gap-2.5">
				<SectionIcon icon={icon} soft={soft} accent={accent} />
				<Box className="min-w-0">
					<Typography variant="subtitle1" className="font-bold leading-tight">
						{title}
					</Typography>
					{subtitle ? (
						<Typography variant="body2" color="text.secondary" className="mt-0.5">
							{subtitle}
						</Typography>
					) : null}
				</Box>
			</Box>
			{action}
		</Box>
	);
}

function EmptyState({ icon, label }: { icon: string; label: string }) {
	return (
		<Box className="flex flex-col items-center justify-center gap-2 py-8 text-center">
			<Box
				className="flex h-11 w-11 items-center justify-center rounded-2xl"
				sx={{ backgroundColor: 'action.hover', color: 'text.secondary' }}
			>
				<FuseSvgIcon size={22}>{icon}</FuseSvgIcon>
			</Box>
			<Typography variant="body2" color="text.secondary">
				{label}
			</Typography>
		</Box>
	);
}

export default function VasWalletPage() {
	const { data: user } = useUser();
	const canView = hasPermissionCodes(user, 'vas.wallet.view');
	const canDeposit = hasPermissionCodes(user, 'vas.wallet.deposit');
	const canToFloat = hasPermissionCodes(user, 'vas.commission.to_float');
	const canWithdraw = hasPermissionCodes(user, 'vas.commission.withdraw');

	const [earningsPage, setEarningsPage] = useState(0);
	const [earningsRows, setEarningsRows] = useState(DEFAULT_ROWS);
	const [withdrawalsPage, setWithdrawalsPage] = useState(0);
	const [withdrawalsRows, setWithdrawalsRows] = useState(DEFAULT_ROWS);
	const [depositsPage, setDepositsPage] = useState(0);
	const [depositsRows, setDepositsRows] = useState(DEFAULT_ROWS);
	const [ledgerPage, setLedgerPage] = useState(0);
	const [ledgerRows, setLedgerRows] = useState(DEFAULT_ROWS);

	const { data: wallet } = useGetVasWalletQuery(undefined, { skip: !canView });
	const { data: commissionSummary } = useGetVasCommissionSummaryQuery(undefined, { skip: !canView });
	const { data: earningsResult } = useListVasCommissionEarningsQuery(
		{ limit: earningsRows, offset: earningsPage * earningsRows },
		{ skip: !canView }
	);
	const earnings = earningsResult?.items || [];
	const earningsTotal = earningsResult?.total || 0;

	const { data: withdrawalsResult } = useListVasCommissionWithdrawalsQuery(
		{ limit: withdrawalsRows, offset: withdrawalsPage * withdrawalsRows },
		{ skip: !canView }
	);
	const commissionWithdrawals = withdrawalsResult?.items || [];
	const withdrawalsTotal = withdrawalsResult?.total || 0;

	const { data: ledgerResult } = useListVasLedgerQuery(
		{ limit: ledgerRows, offset: ledgerPage * ledgerRows },
		{ skip: !canView }
	);
	const ledger = ledgerResult?.items || [];
	const ledgerTotal = ledgerResult?.total || 0;

	const { data: depositsResult } = useListVasDepositRequestsQuery(
		{ limit: depositsRows, offset: depositsPage * depositsRows },
		{ skip: !canView }
	);
	const deposits = depositsResult?.items || [];
	const depositsTotal = depositsResult?.total || 0;

	const { data: txPage } = useListVasTransactionsQuery({ limit: 10 }, { skip: !canView });
	const txs = txPage?.items || [];
	const [createDeposit, depositState] = useCreateVasDepositRequestMutation();
	const [toFloat, toFloatState] = useTransferVasCommissionToFloatMutation();
	const [requestWithdraw, withdrawState] = useCreateVasCommissionWithdrawalMutation();

	const [amount, setAmount] = useState('');
	const [note, setNote] = useState('');
	const [commissionAmount, setCommissionAmount] = useState('');
	const [commissionNote, setCommissionNote] = useState('');
	const [payoutHint, setPayoutHint] = useState('');

	if (!canView) {
		return (
			<Box className="p-6">
				<Typography>You do not have permission to view the VAS wallet.</Typography>
			</Box>
		);
	}

	const availableCommission =
		commissionSummary?.available ?? Number(wallet?.commission_balance) ?? 0;

	const submitDeposit = async () => {
		const amt = Number(amount);
		if (!(amt > 0)) {
			toast.error('Enter a valid amount.');
			return;
		}
		try {
			await createDeposit({ amount: amt, note: note || undefined }).unwrap();
			toast.success('Deposit request submitted.');
			setAmount('');
			setNote('');
			setDepositsPage(0);
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Request failed.');
		}
	};

	const parseCommissionAmount = () => {
		const amt = Number(commissionAmount);
		if (!(amt > 0)) {
			toast.error('Enter an amount greater than zero.');
			return null;
		}
		if (amt - availableCommission > 0.001) {
			toast.error(`Max available commission is GHS ${money(availableCommission)}.`);
			return null;
		}
		return amt;
	};

	const submitToFloat = async () => {
		const amt = parseCommissionAmount();
		if (amt == null) return;
		const idempotency_key =
			typeof crypto !== 'undefined' && crypto.randomUUID
				? crypto.randomUUID()
				: `tofloat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
		try {
			const result = await toFloat({
				amount: amt,
				note: commissionNote || undefined,
				idempotency_key
			}).unwrap();
			toast.success(
				result.replayed
					? `Already applied: GHS ${money(result.transferred)} on float.`
					: `GHS ${money(result.transferred ?? amt)} added to float.`
			);
			setCommissionAmount('');
			setCommissionNote('');
			setLedgerPage(0);
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Transfer failed.');
		}
	};

	const submitWithdraw = async () => {
		const amt = parseCommissionAmount();
		if (amt == null) return;
		try {
			await requestWithdraw({
				amount: amt,
				note: commissionNote || undefined,
				payout_hint: payoutHint || undefined
			}).unwrap();
			toast.success('Withdrawal requested. Shopynn will pay out after review.');
			setCommissionAmount('');
			setCommissionNote('');
			setPayoutHint('');
			setWithdrawalsPage(0);
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Request failed.');
		}
	};

	return (
		<Box className="flex w-full flex-col gap-5 p-3 pb-10 md:p-5 md:pb-12">
			<Box className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
				<Box>
					<PageBreadcrumb className="mb-1" />
					<Typography
						component="h1"
						variant="h4"
						className="font-extrabold tracking-tight"
						sx={{ letterSpacing: '-0.02em' }}
					>
						VAS float & commissions
					</Typography>
					<Typography variant="body2" color="text.secondary" className="mt-0.5 max-w-xl">
						Top up float for Quick Vend, track commission earnings, and move or withdraw them.
					</Typography>
				</Box>
				<Box className="flex flex-wrap gap-1.5">
					<Button
						component={Link}
						href="/trading/quick-vend"
						size="small"
						variant="outlined"
						startIcon={<FuseSvgIcon size={16}>heroicons-outline:bolt</FuseSvgIcon>}
						sx={{ textTransform: 'none', borderRadius: 2, fontWeight: 600 }}
					>
						Quick Vend
					</Button>
					<Button
						component={Link}
						href="/trading/vas-transactions"
						size="small"
						variant="outlined"
						startIcon={<FuseSvgIcon size={16}>heroicons-outline:queue-list</FuseSvgIcon>}
						sx={{ textTransform: 'none', borderRadius: 2, fontWeight: 600 }}
					>
						Transactions
					</Button>
				</Box>
			</Box>

			{/* Balances */}
			<Box className="grid grid-cols-1 gap-3 lg:grid-cols-2">
				<Paper
					elevation={0}
					className="overflow-hidden rounded-2xl border"
					sx={{ borderColor: `${FLOAT.accent}33` }}
				>
					<Box sx={{ height: 4, backgroundColor: FLOAT.accent }} />
					<Box
						className="p-4 md:p-5"
						sx={{
							background: `linear-gradient(145deg, ${FLOAT.soft} 0%, var(--mui-palette-background-paper) 68%)`
						}}
					>
						<Box className="flex items-start justify-between gap-3">
							<Box>
								<Typography
									variant="caption"
									className="font-semibold uppercase tracking-wider"
									sx={{ color: FLOAT.ink }}
								>
									Available float
								</Typography>
								<Typography
									variant="h3"
									className="mt-1 font-extrabold leading-none tracking-tight"
									sx={{ letterSpacing: '-0.03em', color: FLOAT.ink }}
								>
									GHS {money(wallet?.balance)}
								</Typography>
								<Typography variant="body2" color="text.secondary" className="mt-2">
									Debited when you confirm a vend
								</Typography>
							</Box>
							<Box
								className="flex h-12 w-12 items-center justify-center rounded-2xl"
								sx={{ backgroundColor: FLOAT.accent, color: '#fff' }}
							>
								<FuseSvgIcon size={24}>heroicons-outline:wallet</FuseSvgIcon>
							</Box>
						</Box>
					</Box>
				</Paper>

				<Paper
					elevation={0}
					className="overflow-hidden rounded-2xl border"
					sx={{ borderColor: `${COMMISSION.accent}33` }}
				>
					<Box sx={{ height: 4, backgroundColor: COMMISSION.accent }} />
					<Box
						className="p-4 md:p-5"
						sx={{
							background: `linear-gradient(145deg, ${COMMISSION.soft} 0%, var(--mui-palette-background-paper) 68%)`
						}}
					>
						<Box className="flex items-start justify-between gap-3">
							<Box>
								<Typography
									variant="caption"
									className="font-semibold uppercase tracking-wider"
									sx={{ color: COMMISSION.ink }}
								>
									Available commission
								</Typography>
								<Typography
									variant="h3"
									className="mt-1 font-extrabold leading-none tracking-tight"
									sx={{ letterSpacing: '-0.03em', color: COMMISSION.ink }}
								>
									GHS {money(availableCommission)}
								</Typography>
								<Box className="mt-2 flex flex-wrap gap-1.5">
									<Chip
										size="small"
										label={`Earned ${money(commissionSummary?.lifetime_earned)}`}
										sx={{ backgroundColor: COMMISSION.soft, color: COMMISSION.ink, fontWeight: 600 }}
									/>
									<Chip
										size="small"
										variant="outlined"
										label={`Withdrawn ${money(commissionSummary?.withdrawn_total)}`}
										sx={{ borderColor: `${COMMISSION.accent}55`, color: COMMISSION.ink }}
									/>
									<Chip
										size="small"
										variant="outlined"
										label={`To float ${money(commissionSummary?.to_float_total)}`}
										sx={{ borderColor: `${COMMISSION.accent}55`, color: COMMISSION.ink }}
									/>
								</Box>
							</Box>
							<Box
								className="flex h-12 w-12 items-center justify-center rounded-2xl"
								sx={{ backgroundColor: COMMISSION.accent, color: '#fff' }}
							>
								<FuseSvgIcon size={24}>heroicons-outline:banknotes</FuseSvgIcon>
							</Box>
						</Box>
					</Box>
				</Paper>
			</Box>

			{/* Use commission */}
			{(canToFloat || canWithdraw) && (
				<Paper elevation={0} className="rounded-2xl border border-divider p-4 md:p-5">
					<SectionHeader
						icon="heroicons-outline:arrows-right-left"
						soft={COMMISSION.soft}
						accent={COMMISSION.accent}
						title="Use commission"
						subtitle="Move earnings into float (6-digit code to your phone SMS, or email if SMS isn’t available) or request a MoMo/bank payout. Daily to-float cap applies."
					/>
					<Stack direction={{ xs: 'column', md: 'row' }} spacing={2} className="mb-3" alignItems={{ md: 'flex-start' }}>
						<TextField
							label="Amount (GHS)"
							type="number"
							value={commissionAmount}
							onChange={(e) => {
								const raw = e.target.value;
								if (raw === '') {
									setCommissionAmount('');
									return;
								}
								const n = Number(raw);
								if (!Number.isFinite(n) || n < 0) return;
								const capped =
									availableCommission > 0 ? Math.min(n, availableCommission) : n;
								setCommissionAmount(String(capped));
							}}
							size="small"
							sx={{
								width: { xs: '100%', md: 200 },
								minWidth: { md: 200 },
								flexShrink: 0
							}}
							inputProps={{
								min: 0,
								max: availableCommission > 0 ? availableCommission : undefined,
								step: '0.01'
							}}
							helperText={
								availableCommission > 0
									? `Up to GHS ${money(availableCommission)}`
									: 'No commission available to move'
							}
							error={
								Boolean(commissionAmount) &&
								(Number(commissionAmount) <= 0 ||
									Number(commissionAmount) - availableCommission > 0.001)
							}
							disabled={availableCommission <= 0}
						/>
						<TextField
							label="Note"
							value={commissionNote}
							onChange={(e) => setCommissionNote(e.target.value)}
							size="small"
							fullWidth
						/>
						{canWithdraw ? (
							<TextField
								label="Payout hint (MoMo / bank)"
								value={payoutHint}
								onChange={(e) => setPayoutHint(e.target.value)}
								size="small"
								fullWidth
							/>
						) : null}
					</Stack>
					<Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
						{canToFloat ? (
							<Button
								variant="contained"
								disabled={toFloatState.isLoading || availableCommission <= 0}
								onClick={() => void submitToFloat()}
								startIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-down-tray</FuseSvgIcon>}
								sx={{
									textTransform: 'none',
									fontWeight: 700,
									borderRadius: 2,
									backgroundColor: FLOAT.accent,
									color: '#fff',
									'&:hover': {
										backgroundColor: FLOAT.accent,
										color: '#fff',
										filter: 'brightness(0.92)'
									},
									'&.Mui-disabled': { color: 'rgba(255,255,255,0.7)' }
								}}
							>
								{toFloatState.isLoading ? 'Moving…' : 'Add to float'}
							</Button>
						) : null}
						{canWithdraw ? (
							<Button
								variant="outlined"
								disabled={withdrawState.isLoading || availableCommission <= 0}
								onClick={() => void submitWithdraw()}
								startIcon={<FuseSvgIcon size={16}>heroicons-outline:paper-airplane</FuseSvgIcon>}
								sx={{
									textTransform: 'none',
									fontWeight: 700,
									borderRadius: 2,
									borderColor: COMMISSION.accent,
									color: COMMISSION.accent,
									'&:hover': {
										borderColor: COMMISSION.accent,
										backgroundColor: COMMISSION.soft
									}
								}}
							>
								{withdrawState.isLoading ? 'Submitting…' : 'Request withdrawal'}
							</Button>
						) : null}
						<Button
							size="small"
							disabled={availableCommission <= 0}
							onClick={() => setCommissionAmount(money(availableCommission))}
							sx={{ textTransform: 'none', fontWeight: 600 }}
						>
							Use available
						</Button>
					</Stack>
				</Paper>
			)}

			{/* Earnings */}
			<Paper elevation={0} className="overflow-hidden rounded-2xl border border-divider p-4 md:p-5">
				<SectionHeader
					icon="heroicons-outline:chart-bar"
					soft={COMMISSION.soft}
					accent={COMMISSION.accent}
					title="Commission earnings"
					subtitle="Successful vends that earned commission"
				/>
				{earnings.length === 0 ? (
					<EmptyState
						icon="heroicons-outline:chart-bar"
						label="No commission earnings yet. Successful vends appear here."
					/>
				) : (
					<>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Date</TableCell>
									<TableCell>Service</TableCell>
									<TableCell>Destination</TableCell>
									<TableCell align="right">Vend</TableCell>
									<TableCell align="right">Commission</TableCell>
									<TableCell>Status</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{earnings.map((tx) => (
									<TableRow key={tx.id} hover>
										<TableCell>
											{tx.created_at ? new Date(tx.created_at).toLocaleString() : '—'}
										</TableCell>
										<TableCell>
											<Typography variant="body2" className="font-semibold">
												{formatVasServiceLabel(tx.service_code)}
											</Typography>
										</TableCell>
										<TableCell>{tx.destination}</TableCell>
										<TableCell align="right">GHS {money(tx.amount)}</TableCell>
										<TableCell align="right">
											<Typography
												variant="body2"
												className="font-bold"
												sx={{ color: COMMISSION.accent }}
											>
												GHS {money(tx.commission_amount)}
											</Typography>
										</TableCell>
										<TableCell>
											<StatusPill status={tx.status} />
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
						<TablePagination
							component="div"
							count={earningsTotal}
							page={earningsPage}
							onPageChange={(_e, next) => setEarningsPage(next)}
							rowsPerPage={earningsRows}
							onRowsPerPageChange={(e) => {
								setEarningsRows(parseInt(e.target.value, 10));
								setEarningsPage(0);
							}}
							rowsPerPageOptions={PAGE_SIZE_OPTIONS}
						/>
					</>
				)}
			</Paper>

			{/* Withdrawals */}
			<Paper elevation={0} className="overflow-hidden rounded-2xl border border-divider p-4 md:p-5">
				<SectionHeader
					icon="heroicons-outline:paper-airplane"
					soft={COMMISSION.soft}
					accent={COMMISSION.accent}
					title="Commission withdrawals"
					subtitle="Payout requests waiting on Shopynn ops"
				/>
				{commissionWithdrawals.length === 0 && withdrawalsTotal === 0 ? (
					<EmptyState
						icon="heroicons-outline:paper-airplane"
						label="No withdrawal requests yet."
					/>
				) : (
					<>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Date</TableCell>
									<TableCell>Amount</TableCell>
									<TableCell>Status</TableCell>
									<TableCell>Note</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{commissionWithdrawals.map((w) => (
									<TableRow key={w.id} hover>
										<TableCell>
											{w.created_at ? new Date(w.created_at).toLocaleString() : '—'}
										</TableCell>
										<TableCell className="font-semibold">GHS {money(w.amount)}</TableCell>
										<TableCell>
											<StatusPill status={w.status} />
										</TableCell>
										<TableCell>{w.note || w.payout_hint || w.review_note || '—'}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
						<TablePagination
							component="div"
							count={withdrawalsTotal}
							page={withdrawalsPage}
							onPageChange={(_e, next) => setWithdrawalsPage(next)}
							rowsPerPage={withdrawalsRows}
							onRowsPerPageChange={(e) => {
								setWithdrawalsRows(parseInt(e.target.value, 10));
								setWithdrawalsPage(0);
							}}
							rowsPerPageOptions={PAGE_SIZE_OPTIONS}
						/>
					</>
				)}
			</Paper>

			{/* Deposit request form */}
			{canDeposit ? (
				<Paper elevation={0} className="rounded-2xl border border-divider p-4 md:p-5">
					<SectionHeader
						icon="heroicons-outline:plus-circle"
						soft={DEPOSIT.soft}
						accent={DEPOSIT.accent}
						title="Request float top-up"
						subtitle="Submit a MoMo/bank reference for Shopynn to credit your float"
					/>
					<Stack
						direction={{ xs: 'column', sm: 'row' }}
						spacing={2}
						alignItems={{ xs: 'stretch', sm: 'flex-end' }}
					>
						<TextField
							label="Amount (GHS)"
							type="number"
							value={amount}
							onChange={(e) => setAmount(e.target.value)}
							size="small"
							sx={{ width: { sm: 160 }, flexShrink: 0 }}
							inputProps={{ min: 0, step: '0.01' }}
						/>
						<TextField
							label="Note / payment reference"
							value={note}
							onChange={(e) => setNote(e.target.value)}
							size="small"
							fullWidth
						/>
						<Button
							variant="contained"
							disabled={depositState.isLoading}
							onClick={() => void submitDeposit()}
							startIcon={<FuseSvgIcon size={16}>heroicons-outline:plus</FuseSvgIcon>}
							sx={{
								textTransform: 'none',
								fontWeight: 700,
								borderRadius: 2,
								height: 40,
								px: 2.5,
								flexShrink: 0,
								alignSelf: { xs: 'stretch', sm: 'flex-end' },
								backgroundColor: DEPOSIT.accent,
								color: '#fff',
								'&:hover': {
									backgroundColor: DEPOSIT.accent,
									color: '#fff',
									filter: 'brightness(0.92)'
								},
								'&.Mui-disabled': { color: 'rgba(255,255,255,0.7)' }
							}}
						>
							{depositState.isLoading ? 'Submitting…' : 'Submit'}
						</Button>
					</Stack>
				</Paper>
			) : null}

			{/* Deposit list */}
			<Paper elevation={0} className="overflow-hidden rounded-2xl border border-divider p-4 md:p-5">
				<SectionHeader
					icon="heroicons-outline:inbox-arrow-down"
					soft={DEPOSIT.soft}
					accent={DEPOSIT.accent}
					title="Deposit requests"
					subtitle="Float top-up history"
				/>
				{deposits.length === 0 && depositsTotal === 0 ? (
					<EmptyState icon="heroicons-outline:inbox" label="No deposit requests yet." />
				) : (
					<>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Date</TableCell>
									<TableCell>Amount</TableCell>
									<TableCell>Status</TableCell>
									<TableCell>Note</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{deposits.map((d) => (
									<TableRow key={d.id} hover>
										<TableCell>
											{d.created_at ? new Date(d.created_at).toLocaleString() : '—'}
										</TableCell>
										<TableCell className="font-semibold">GHS {money(d.amount)}</TableCell>
										<TableCell>
											<StatusPill status={d.status} />
										</TableCell>
										<TableCell>{d.note || d.payment_reference || '—'}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
						<TablePagination
							component="div"
							count={depositsTotal}
							page={depositsPage}
							onPageChange={(_e, next) => setDepositsPage(next)}
							rowsPerPage={depositsRows}
							onRowsPerPageChange={(e) => {
								setDepositsRows(parseInt(e.target.value, 10));
								setDepositsPage(0);
							}}
							rowsPerPageOptions={PAGE_SIZE_OPTIONS}
						/>
					</>
				)}
			</Paper>

			{/* Ledger */}
			<Paper elevation={0} className="overflow-hidden rounded-2xl border border-divider p-4 md:p-5">
				<SectionHeader
					icon="heroicons-outline:clipboard-document-list"
					soft={LEDGER.soft}
					accent={LEDGER.accent}
					title="Ledger"
					subtitle="Float and commission movements"
				/>
				{ledger.length === 0 && ledgerTotal === 0 ? (
					<EmptyState
						icon="heroicons-outline:clipboard-document-list"
						label="No ledger entries yet."
					/>
				) : (
					<>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Date</TableCell>
									<TableCell>Type</TableCell>
									<TableCell align="right">Amount</TableCell>
									<TableCell align="right">Balance after</TableCell>
									<TableCell>Note</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{ledger.map((e) => {
									const amt = Number(e.amount);
									const positive = amt >= 0;
									return (
										<TableRow key={e.id} hover>
											<TableCell>
												{e.created_at ? new Date(e.created_at).toLocaleString() : '—'}
											</TableCell>
											<TableCell>
												<Chip
													size="small"
													label={formatVasLedgerType(e.entry_type)}
													variant="outlined"
													sx={{ fontWeight: 600 }}
												/>
											</TableCell>
											<TableCell align="right">
												<Typography
													variant="body2"
													className="font-bold"
													sx={{ color: positive ? FLOAT.accent : 'error.main' }}
												>
													{positive ? '+' : ''}
													{money(e.amount)}
												</Typography>
											</TableCell>
											<TableCell align="right">{money(e.balance_after)}</TableCell>
											<TableCell>{e.note || '—'}</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</Table>
						<TablePagination
							component="div"
							count={ledgerTotal}
							page={ledgerPage}
							onPageChange={(_e, next) => setLedgerPage(next)}
							rowsPerPage={ledgerRows}
							onRowsPerPageChange={(e) => {
								setLedgerRows(parseInt(e.target.value, 10));
								setLedgerPage(0);
							}}
							rowsPerPageOptions={PAGE_SIZE_OPTIONS}
						/>
					</>
				)}
			</Paper>

			{/* Recent tx */}
			<Paper elevation={0} className="overflow-hidden rounded-2xl border border-divider p-4 md:p-5">
				<SectionHeader
					icon="heroicons-outline:bolt"
					soft="#ECFDF5"
					accent="#059669"
					title="Recent transactions"
					subtitle="Latest Quick Vend activity"
					action={
						<Button
							component={Link}
							href="/trading/vas-transactions"
							size="small"
							endIcon={<FuseSvgIcon size={14}>heroicons-outline:arrow-right</FuseSvgIcon>}
							sx={{ textTransform: 'none', fontWeight: 600 }}
						>
							See all
						</Button>
					}
				/>
				<Alert
					severity="info"
					icon={<FuseSvgIcon size={18}>heroicons-outline:information-circle</FuseSvgIcon>}
					className="mb-3"
					sx={{ borderRadius: 2 }}
				>
					Refunds on successful vends are handled by Shopynn support. Contact us for edge cases — you’ll
					see status REFUNDED when completed.
				</Alert>
				{txs.length === 0 ? (
					<EmptyState icon="heroicons-outline:bolt" label="No recent transactions." />
				) : (
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Date</TableCell>
								<TableCell>Service</TableCell>
								<TableCell>Destination</TableCell>
								<TableCell align="right">Amount</TableCell>
								<TableCell>Status</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{txs.map((tx) => (
								<TableRow key={tx.id} hover>
									<TableCell>
										{tx.created_at ? new Date(tx.created_at).toLocaleString() : '—'}
									</TableCell>
									<TableCell className="font-semibold">
										{formatVasServiceLabel(tx.service_code)}
									</TableCell>
									<TableCell>{tx.destination}</TableCell>
									<TableCell align="right">GHS {money(tx.amount)}</TableCell>
									<TableCell>
										<StatusPill status={tx.status} />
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
