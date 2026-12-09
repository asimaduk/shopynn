'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
	Alert,
	Box,
	Button,
	Chip,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	IconButton,
	InputAdornment,
	MenuItem,
	Paper,
	Stack,
	Table,
	TableBody,
	TableCell,
	TableHead,
	TablePagination,
	TableRow,
	TextField,
	Tooltip,
	Typography
} from '@mui/material';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import { hasPermissionCodes } from '@auth/permissions';
import useUser from '@auth/useUser';
import { formatVasServiceLabel, getVasCategoryMeta, getVasServiceBrand } from '@/utils/vasBrands';
import {
	useGetVasCatalogQuery,
	useLazyGetVasTransactionQuery,
	useListVasTransactionsQuery,
	useRefreshVasTransactionStatusMutation,
	type VasTransaction
} from '../vas/VasApi';

const PAGE_SIZE_OPTIONS = [20, 50, 100];
const STATUS_OPTIONS = [
	{ value: '', label: 'All statuses' },
	{ value: 'SUCCESS', label: 'Success' },
	{ value: 'PENDING', label: 'Pending' },
	{ value: 'FAILED', label: 'Failed' },
	{ value: 'REFUNDED', label: 'Refunded' }
];

function money(n: number | string | undefined) {
	const v = Number(n);
	return Number.isFinite(v) ? v.toFixed(2) : '0.00';
}

function formatWhen(iso?: string | null) {
	if (!iso) return '—';
	try {
		return new Date(iso).toLocaleString('en-GB', {
			day: '2-digit',
			month: 'short',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	} catch {
		return iso;
	}
}

function statusColor(status?: string): 'success' | 'warning' | 'error' | 'default' | 'info' {
	if (status === 'SUCCESS') return 'success';
	if (status === 'PENDING') return 'warning';
	if (status === 'FAILED') return 'error';
	if (status === 'REFUNDED') return 'info';
	return 'default';
}

function formatVasDestination(tx?: VasTransaction | null) {
	const dest = String(tx?.destination || '').trim();
	const meter = String(tx?.bundle_code || '').trim();
	const code = String(tx?.service_code || '').toUpperCase();
	if (code === 'ECG' && meter) return meter;
	if (code === 'GHANA_WATER' && meter && dest && meter !== dest) return `${meter} (${dest})`;
	return dest || '—';
}

function tokenCopyValue(tx?: VasTransaction | null) {
	const raw = String(tx?.token || '').replace(/\D/g, '');
	if (raw) return raw;
	return String(tx?.token_formatted || '').replace(/\D/g, '');
}

function todayInputValue() {
	const d = new Date();
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

function clampDateInput(value: string, min?: string, max?: string) {
	if (!value) return value;
	let next = value;
	if (min && next < min) next = min;
	if (max && next > max) next = max;
	return next;
}

function BrandMark({
	brand,
	size = 28
}: {
	brand: ReturnType<typeof getVasServiceBrand>;
	size?: number;
}) {
	if (brand.logoSrc) {
		return (
			<img
				src={brand.logoSrc}
				alt={brand.short}
				width={size}
				height={size}
				className="rounded-lg object-contain"
				style={{ width: size, height: size }}
			/>
		);
	}
	return (
		<Box
			className="flex items-center justify-center rounded-lg"
			sx={{
				width: size,
				height: size,
				backgroundColor: brand.color,
				color: brand.text || '#fff'
			}}
		>
			<FuseSvgIcon size={Math.round(size * 0.5)}>{brand.icon || 'heroicons-outline:bolt'}</FuseSvgIcon>
		</Box>
	);
}

export default function VasTransactionsPage() {
	const { data: user } = useUser();
	const canView = hasPermissionCodes(user, 'vas.wallet.view');
	const canRefresh = hasPermissionCodes(user, 'vas.vend');

	const [qDraft, setQDraft] = useState('');
	const [q, setQ] = useState('');
	const [status, setStatus] = useState('');
	const [category, setCategory] = useState('');
	const [serviceCode, setServiceCode] = useState('');
	const [from, setFrom] = useState('');
	const [to, setTo] = useState('');
	const [page, setPage] = useState(0);
	const [rowsPerPage, setRowsPerPage] = useState(20);
	const [detailTx, setDetailTx] = useState<VasTransaction | null>(null);

	const { data: catalog } = useGetVasCatalogQuery(undefined, { skip: !canView });

	const queryArgs = useMemo(
		() => ({
			limit: rowsPerPage,
			offset: page * rowsPerPage,
			...(status ? { status } : {}),
			...(category ? { category } : {}),
			...(serviceCode ? { service_code: serviceCode } : {}),
			...(q ? { q } : {}),
			...(from ? { from } : {}),
			...(to ? { to } : {})
		}),
		[rowsPerPage, page, status, category, serviceCode, q, from, to]
	);

	const { data, isLoading, isFetching, refetch } = useListVasTransactionsQuery(queryArgs, {
		skip: !canView
	});
	const [fetchTxDetail] = useLazyGetVasTransactionQuery();
	const [refreshStatus, refreshState] = useRefreshVasTransactionStatusMutation();

	const items = data?.items || [];
	const total = data?.total || 0;

	const services = useMemo(() => {
		const list = catalog?.services || [];
		if (!category) return list;
		return list.filter((s) => s.category === category);
	}, [catalog, category]);

	useEffect(() => {
		setPage(0);
	}, [status, category, serviceCode, q, from, to, rowsPerPage]);

	useEffect(() => {
		if (serviceCode && !services.some((s) => s.code === serviceCode)) {
			setServiceCode('');
		}
	}, [services, serviceCode]);

	useEffect(() => {
		const t = window.setTimeout(() => setQ(qDraft.trim()), 350);
		return () => window.clearTimeout(t);
	}, [qDraft]);

	const clearFilters = () => {
		setQDraft('');
		setQ('');
		setStatus('');
		setCategory('');
		setServiceCode('');
		setFrom('');
		setTo('');
		setPage(0);
	};

	const hasActiveFilters = Boolean(q || status || category || serviceCode || from || to);

	const openDetail = async (tx: VasTransaction) => {
		setDetailTx(tx);
		try {
			const fresh = await fetchTxDetail(tx.id).unwrap();
			setDetailTx(fresh);
		} catch {
			// Keep list snapshot.
		}
	};

	const copyToken = async (tx: VasTransaction) => {
		const value = tokenCopyValue(tx);
		if (!value) {
			toast.error('No token to copy.');
			return;
		}
		try {
			await navigator.clipboard.writeText(value);
			toast.success('Token copied.');
		} catch {
			toast.error('Could not copy token.');
		}
	};

	const handleRefresh = async (id: string) => {
		try {
			const result = await refreshStatus(id).unwrap();
			const tx = result.transaction;
			setDetailTx((prev) => (prev?.id === tx.id ? tx : prev));
			void refetch();
			if (result.stillPending || tx.status === 'PENDING') {
				toast('Still pending — do not re-vend.', { icon: '⏳' });
			} else if (tx.status === 'SUCCESS') {
				toast.success('Transaction successful.');
			} else if (tx.status === 'FAILED') {
				toast.error(tx.failure_message || 'Transaction failed.');
			}
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Status check failed.');
		}
	};

	if (!canView) {
		return (
			<Box className="p-6">
				<Typography>You do not have permission to view VAS transactions.</Typography>
			</Box>
		);
	}

	if (isLoading && !data) {
		return <FuseLoading />;
	}

	return (
		<Box className="flex w-full flex-col gap-4 p-4 md:p-6">
			<Box className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
				<Box>
					<PageBreadcrumb className="mb-2" />
					<Typography variant="h5">VAS transactions</Typography>
					<Typography variant="body2" color="text.secondary">
						Search and filter all Quick Vend history
					</Typography>
				</Box>
				<Stack direction="row" spacing={1} className="shrink-0">
					<Button
						component={Link}
						href="/trading/vas-wallet"
						variant="outlined"
						size="small"
						sx={{ textTransform: 'none' }}
					>
						VAS float
					</Button>
					<Button
						variant="outlined"
						size="small"
						onClick={() => void refetch()}
						disabled={isFetching}
						startIcon={
							isFetching ? (
								<CircularProgress size={14} color="inherit" />
							) : (
								<FuseSvgIcon size={16}>heroicons-outline:arrow-path</FuseSvgIcon>
							)
						}
						sx={{ textTransform: 'none' }}
					>
						Refresh
					</Button>
				</Stack>
			</Box>

			<Paper className="p-3 md:p-4">
				<Stack
					direction={{ xs: 'column', lg: 'row' }}
					spacing={1.5}
					useFlexGap
					flexWrap="wrap"
					alignItems={{ lg: 'center' }}
				>
					<TextField
						size="small"
						placeholder="Search destination, ref, customer, token…"
						value={qDraft}
						onChange={(e) => setQDraft(e.target.value)}
						sx={{ minWidth: { xs: '100%', md: 280 }, flex: 1 }}
						InputProps={{
							startAdornment: (
								<InputAdornment position="start">
									<FuseSvgIcon size={16}>heroicons-outline:magnifying-glass</FuseSvgIcon>
								</InputAdornment>
							)
						}}
					/>
					<TextField
						select
						size="small"
						label="Status"
						value={status}
						onChange={(e) => setStatus(e.target.value)}
						sx={{ minWidth: 140 }}
					>
						{STATUS_OPTIONS.map((opt) => (
							<MenuItem key={opt.value || 'all'} value={opt.value}>
								{opt.label}
							</MenuItem>
						))}
					</TextField>
					<TextField
						select
						size="small"
						label="Category"
						value={category}
						onChange={(e) => setCategory(e.target.value)}
						sx={{ minWidth: 140 }}
					>
						<MenuItem value="">All categories</MenuItem>
						{(catalog?.categories || []).map((c) => (
							<MenuItem key={c.code} value={c.code}>
								{getVasCategoryMeta(c.code).label || c.label}
							</MenuItem>
						))}
					</TextField>
					<TextField
						select
						size="small"
						label="Service"
						value={serviceCode}
						onChange={(e) => setServiceCode(e.target.value)}
						sx={{ minWidth: 180 }}
					>
						<MenuItem value="">All services</MenuItem>
						{services.map((s) => (
							<MenuItem key={s.code} value={s.code}>
								{s.label}
							</MenuItem>
						))}
					</TextField>
					<TextField
						size="small"
						type="date"
						label="From"
						value={from}
						onChange={(e) => {
							const maxFrom = to && to < todayInputValue() ? to : todayInputValue();
							const nextFrom = clampDateInput(e.target.value, undefined, maxFrom);
							setFrom(nextFrom);
							if (to && nextFrom && to < nextFrom) setTo(nextFrom);
						}}
						inputProps={{ max: to && to < todayInputValue() ? to : todayInputValue() }}
						InputLabelProps={{ shrink: true }}
						sx={{ minWidth: 150 }}
					/>
					<TextField
						size="small"
						type="date"
						label="To"
						value={to}
						onChange={(e) => {
							const nextTo = clampDateInput(e.target.value, from || undefined, todayInputValue());
							setTo(nextTo);
							if (from && nextTo && from > nextTo) setFrom(nextTo);
						}}
						inputProps={{
							min: from || undefined,
							max: todayInputValue()
						}}
						InputLabelProps={{ shrink: true }}
						sx={{ minWidth: 150 }}
					/>
					{hasActiveFilters ? (
						<Button size="small" onClick={clearFilters} sx={{ textTransform: 'none' }}>
							Clear filters
						</Button>
					) : null}
				</Stack>
			</Paper>

			<Paper className="overflow-hidden">
				<Box className="flex items-center justify-between border-b border-divider px-3 py-2">
					<Typography variant="body2" color="text.secondary">
						{total.toLocaleString()} transaction{total === 1 ? '' : 's'}
						{isFetching ? ' · updating…' : ''}
					</Typography>
				</Box>
				<Box className="overflow-auto">
					<Table size="small" stickyHeader>
						<TableHead>
							<TableRow>
								<TableCell>Date</TableCell>
								<TableCell>Service</TableCell>
								<TableCell>Destination</TableCell>
								<TableCell>Customer</TableCell>
								<TableCell align="right">Amount</TableCell>
								<TableCell>Status</TableCell>
								<TableCell>Reference</TableCell>
								<TableCell align="right"> </TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{items.length === 0 ? (
								<TableRow>
									<TableCell colSpan={8}>
										<Box className="py-10 text-center">
											<Typography color="text.secondary">
												No transactions match these filters.
											</Typography>
										</Box>
									</TableCell>
								</TableRow>
							) : (
								items.map((tx) => {
									const brand = getVasServiceBrand(tx.service_code);
									return (
										<TableRow
											key={tx.id}
											hover
											sx={{ cursor: 'pointer' }}
											onClick={() => void openDetail(tx)}
										>
											<TableCell>{formatWhen(tx.created_at)}</TableCell>
											<TableCell>
												<Box className="flex items-center gap-2">
													<BrandMark brand={brand} size={26} />
													<Box className="min-w-0">
														<Typography variant="body2" className="font-semibold truncate">
															{formatVasServiceLabel(tx.service_code)}
														</Typography>
														<Typography variant="caption" color="text.secondary">
															{brand.short}
														</Typography>
													</Box>
												</Box>
											</TableCell>
											<TableCell>
												<Typography variant="body2" className="truncate max-w-40">
													{formatVasDestination(tx)}
												</Typography>
											</TableCell>
											<TableCell>
												<Typography variant="body2" className="truncate max-w-36">
													{tx.customer_name || '—'}
												</Typography>
											</TableCell>
											<TableCell align="right">GHS {money(tx.amount)}</TableCell>
											<TableCell>
												<Chip
													size="small"
													label={tx.status}
													color={statusColor(tx.status)}
													variant="outlined"
												/>
											</TableCell>
											<TableCell>
												<Typography
													variant="caption"
													className="font-mono truncate max-w-36 block"
												>
													{tx.client_reference}
												</Typography>
											</TableCell>
											<TableCell align="right" onClick={(e) => e.stopPropagation()}>
												<Tooltip title="Details">
													<IconButton size="small" onClick={() => void openDetail(tx)}>
														<FuseSvgIcon size={16}>
															heroicons-outline:eye
														</FuseSvgIcon>
													</IconButton>
												</Tooltip>
											</TableCell>
										</TableRow>
									);
								})
							)}
						</TableBody>
					</Table>
				</Box>
				<TablePagination
					component="div"
					count={total}
					page={page}
					onPageChange={(_e, next) => setPage(next)}
					rowsPerPage={rowsPerPage}
					onRowsPerPageChange={(e) => {
						setRowsPerPage(parseInt(e.target.value, 10));
						setPage(0);
					}}
					rowsPerPageOptions={PAGE_SIZE_OPTIONS}
				/>
			</Paper>

			<Dialog open={Boolean(detailTx)} onClose={() => setDetailTx(null)} fullWidth maxWidth="sm">
				<DialogTitle>Transaction details</DialogTitle>
				<DialogContent className="space-y-3">
					{detailTx ? (
						<>
							<Box className="flex items-center gap-3">
								<BrandMark brand={getVasServiceBrand(detailTx.service_code)} size={40} />
								<Box className="min-w-0 flex-1">
									<Typography className="font-semibold">
										{formatVasServiceLabel(detailTx.service_code)}
									</Typography>
									<Typography variant="caption" color="text.secondary">
										{getVasServiceBrand(detailTx.service_code).short}
									</Typography>
								</Box>
								<Chip
									size="small"
									label={detailTx.status}
									color={statusColor(detailTx.status)}
								/>
							</Box>
							{[
								['Destination', formatVasDestination(detailTx)],
								['Customer', detailTx.customer_name || '—'],
								...(detailTx.bundle_display || detailTx.bundle_code
									? [
											[
												'Bundle',
												detailTx.bundle_display || detailTx.bundle_code || '—'
											] as [string, string]
										]
									: []),
								['Amount', `GHS ${money(detailTx.amount)}`],
								['Commission', `GHS ${money(detailTx.commission_amount)}`],
								['Net debit', `GHS ${money(detailTx.net_debit)}`],
								['Reference', detailTx.client_reference],
								['Created', formatWhen(detailTx.created_at)],
								['Updated', formatWhen(detailTx.updated_at)],
								...(detailTx.status === 'REFUNDED'
									? ([
											['Refunded', formatWhen(detailTx.refunded_at)],
											['Refund note', detailTx.refund_note || '—']
										] as [string, string][])
									: [])
							].map(([label, value]) => (
								<Box key={label} className="flex justify-between gap-4 border-b border-divider py-1.5">
									<Typography variant="body2" color="text.secondary">
										{label}
									</Typography>
									<Typography variant="body2" className="text-right font-medium break-all">
										{value}
									</Typography>
								</Box>
							))}
							{detailTx.token_formatted ? (
								<button
									type="button"
									className="w-full rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-3 text-left"
									onClick={() => void copyToken(detailTx)}
								>
									<Typography variant="caption" color="success.dark">
										ECG token · tap to copy
									</Typography>
									<Typography className="tracking-wider font-semibold text-emerald-800">
										{detailTx.token_formatted}
									</Typography>
								</button>
							) : null}
							{detailTx.status === 'REFUNDED' ? (
								<Alert severity="info">
									This vend was refunded by Shopynn support
									{detailTx.refund_note ? `: ${detailTx.refund_note}` : '.'}
								</Alert>
							) : null}
							{detailTx.failure_message && detailTx.status !== 'REFUNDED' ? (
								<Typography variant="body2" color="error">
									{detailTx.failure_message}
								</Typography>
							) : null}
						</>
					) : null}
				</DialogContent>
				<DialogActions className="px-6 pb-4">
					<Button onClick={() => setDetailTx(null)}>Close</Button>
					{detailTx?.token_formatted ? (
						<Button onClick={() => void copyToken(detailTx)}>Copy token</Button>
					) : null}
					{detailTx?.status === 'PENDING' && canRefresh ? (
						<Button
							variant="contained"
							color="warning"
							disabled={refreshState.isLoading}
							onClick={() => void handleRefresh(detailTx.id)}
						>
							{refreshState.isLoading ? 'Checking…' : 'Refresh status'}
						</Button>
					) : null}
				</DialogActions>
			</Dialog>
		</Box>
	);
}
