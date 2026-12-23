'use client';

import { useEffect, useMemo } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableFooter from '@mui/material/TableFooter';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import toast from 'react-hot-toast';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import useUser from '@auth/useUser';
import { hasPermissionCodes } from '@auth/permissions';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import { formatCurrency } from '@/app/(control-panel)/reports/reportMappers';
import { appConfirm } from '@/utils/appConfirm';
import { formatQty } from '@/utils/formatQty';
import {
	useCancelPurchaseOrderMutation,
	useGetPurchaseOrderQuery,
	type PurchaseOrder,
	type PurchaseOrderLine
} from '../PurchaseOrdersApi';
import { PurchaseOrderStatusChip } from '../poStatusChip';
import { purchaseOrderCode, purchaseOrderPath, purchaseReceiptPath } from '@/utils/recordPaths';

const actionButtonSx = {
	textTransform: 'none',
	fontWeight: 700,
	borderRadius: 2,
	px: 1.5,
	minHeight: 38,
	boxShadow: 'none',
	'& .MuiButton-startIcon': { mr: 0.75 }
} as const;

function n(value: number | string | null | undefined): number {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : 0;
}

function remainingQty(line: PurchaseOrderLine): number {
	return Math.max(0, n(line.qty_ordered) - n(line.qty_received));
}

function formatDay(value?: string | null): string {
	if (!value) return '—';
	const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
	const date = match
		? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
		: new Date(value);
	if (Number.isNaN(date.getTime())) return String(value);
	return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateTime(value?: string | null): string {
	if (!value) return '—';
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return String(value);
	return date.toLocaleString(undefined, {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});
}

function isExpectedOverdue(po: PurchaseOrder): boolean {
	if (!po.expected_date) return false;
	if (po.status === 'received' || po.status === 'cancelled' || po.status === 'draft') return false;
	const match = String(po.expected_date).match(/^(\d{4})-(\d{2})-(\d{2})/);
	if (!match) return false;
	const expected = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	return expected < today;
}

function statusCaption(status: PurchaseOrder['status']): string {
	switch (status) {
		case 'draft':
			return 'Saved as a draft. Receive stock once the order is placed.';
		case 'ordered':
			return 'Waiting for delivery. Receive stock when the items arrive.';
		case 'partial':
			return 'Some items have arrived. Receive the remaining quantity.';
		case 'received':
			return 'Every ordered line has been received into stock.';
		case 'cancelled':
			return 'This purchase order was cancelled and cannot be received.';
		default:
			return '';
	}
}

export default function PurchaseOrderDetailPage() {
	const { id } = useParams<{ id: string }>();
	const pathname = usePathname();
	const router = useRouter();
	const { data: user } = useUser();
	const { data: po, isLoading, isError } = useGetPurchaseOrderQuery(String(id), {
		skip: !id,
		refetchOnMountOrArgChange: true
	});
	const [cancelPo, { isLoading: cancelling }] = useCancelPurchaseOrderMutation();

	const canReceive = hasPermissionCodes(user, 'purchase_orders.receive');
	const canEdit = hasPermissionCodes(user, 'purchase_orders.create');

	useEffect(() => {
		if (!po?.id) return;
		const canonical = purchaseOrderPath(po.id);
		if (decodeURIComponent(pathname) !== decodeURIComponent(canonical)) {
			router.replace(canonical);
		}
	}, [po?.id, pathname, router]);

	const lines = po?.lines || [];
	const totals = useMemo(
		() =>
			lines.reduce(
				(acc, line) => {
					const ordered = n(line.qty_ordered);
					const received = n(line.qty_received);
					const cost = n(line.unit_cost);
					acc.orderedQty += ordered;
					acc.receivedQty += received;
					acc.remainingQty += Math.max(0, ordered - received);
					acc.orderValue += ordered * cost;
					acc.receivedValue += received * cost;
					return acc;
				},
				{ orderedQty: 0, receivedQty: 0, remainingQty: 0, orderValue: 0, receivedValue: 0 }
			),
		[lines]
	);
	const progress = totals.orderedQty > 0 ? Math.min(100, (totals.receivedQty / totals.orderedQty) * 100) : 0;
	const anyReceived = lines.some((line) => n(line.qty_received) > 0);
	const canCancelThisPo =
		Boolean(po) &&
		canEdit &&
		po.status !== 'cancelled' &&
		po.status !== 'received' &&
		!anyReceived;
	const canReceiveThisPo = Boolean(po) && canReceive && po.status !== 'cancelled' && po.status !== 'received';
	const openForReceive = po?.status === 'draft' || po?.status === 'ordered' || po?.status === 'partial';
	const overdue = po ? isExpectedOverdue(po) : false;
	const poCode = po ? purchaseOrderCode(po.id) : '';

	const onCancel = async () => {
		if (!po?.id) return;
		const ok = await appConfirm({
			title: 'Cancel this purchase order?',
			message: 'Stock cannot be received against a cancelled purchase order.',
			confirmLabel: 'Cancel PO',
			cancelLabel: 'Keep order',
			destructive: true
		});
		if (!ok) return;
		try {
			await cancelPo(po.id).unwrap();
			toast.success('Purchase order cancelled.');
		} catch (e: unknown) {
			const err = e as { data?: { message?: string } };
			toast.error(err?.data?.message || 'Could not cancel.');
		}
	};

	const summaryItems = po
		? [
				{
					label: 'Supplier',
					value: po.supplier_name || '—',
					href: po.supplier_id ? `/setups/suppliers/${po.supplier_id}/view` : undefined,
					icon: 'heroicons-outline:building-storefront'
				},
				{
					label: 'Store',
					value: po.warehouse_name || '—',
					icon: 'heroicons-outline:map-pin'
				},
				{
					label: 'Created',
					value: formatDateTime(po.created_at),
					icon: 'heroicons-outline:calendar-days'
				},
				{
					label: overdue ? 'Expected · overdue' : 'Expected',
					value: formatDay(po.expected_date),
					icon: 'heroicons-outline:clock',
					warn: overdue
				}
			]
		: [];

	return (
		<PlanFeatureGate
			requiredPermissions="purchase_orders.view"
			requiredFeatures="purchase_orders.view"
			featureTitle="Purchase order"
			backHref="/trading/purchase-orders"
		>
			{isLoading ? (
				<FuseLoading />
			) : isError || !po ? (
				<Box className="container py-12 text-center">
					<Typography color="text.secondary">Purchase order not found.</Typography>
					<Button
						component={Link}
						to="/trading/purchase-orders"
						className="mt-4"
						variant="outlined"
						color="inherit"
						sx={actionButtonSx}
					>
						Back to purchase orders
					</Button>
				</Box>
			) : (
				<Box className="container flex max-w-6xl flex-col gap-3 py-6 sm:py-8">
					<PageBreadcrumb className="mb-1" currentTitle={poCode} />

					<Paper
						variant="outlined"
						sx={(theme) => ({
							borderRadius: 3,
							p: { xs: 2, sm: 2.5 },
							background: `linear-gradient(110deg, ${alpha(theme.palette.primary.main, 0.08)} 0%, ${alpha(theme.palette.background.paper, 0.6)} 65%)`
						})}
					>
						<Stack
							direction={{ xs: 'column', md: 'row' }}
							justifyContent="space-between"
							alignItems={{ xs: 'flex-start', md: 'center' }}
							spacing={2}
						>
							<Box sx={{ minWidth: 0 }}>
								<Stack direction="row" spacing={1.2} alignItems="center" flexWrap="wrap" useFlexGap>
									<Typography className="text-3xl font-extrabold tracking-tight">{poCode}</Typography>
									<PurchaseOrderStatusChip status={po.status} />
								</Stack>
								<Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
									{statusCaption(po.status)}
								</Typography>
							</Box>
							<Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
								<Button
									component={Link}
									to="/trading/purchase-orders"
									variant="outlined"
									color="inherit"
									startIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-left</FuseSvgIcon>}
									sx={actionButtonSx}
								>
									Back
								</Button>
								{po.purchase_id ? (
									<Button
										component={Link}
										to={purchaseReceiptPath(undefined, po.purchase_id)}
										variant="outlined"
										color="inherit"
										startIcon={<FuseSvgIcon size={16}>heroicons-outline:receipt-percent</FuseSvgIcon>}
										sx={actionButtonSx}
									>
										View receipt
									</Button>
								) : null}
								{canCancelThisPo ? (
									<Button
										color="error"
										variant="outlined"
										disabled={cancelling}
										onClick={onCancel}
										startIcon={<FuseSvgIcon size={16}>heroicons-outline:x-circle</FuseSvgIcon>}
										sx={actionButtonSx}
									>
										{cancelling ? 'Cancelling…' : 'Cancel PO'}
									</Button>
								) : null}
								{canReceiveThisPo ? (
									<Button
										component={Link}
										to={purchaseOrderPath(po.id, '/receive')}
										variant="contained"
										startIcon={<FuseSvgIcon size={18}>heroicons-outline:inbox-arrow-down</FuseSvgIcon>}
										sx={actionButtonSx}
									>
										Receive stock
									</Button>
								) : null}
							</Stack>
						</Stack>
					</Paper>

					{overdue ? (
						<Alert severity="warning" sx={{ borderRadius: 2 }}>
							This order was expected on {formatDay(po.expected_date)} and is still open.
						</Alert>
					) : null}

					<Box
						sx={{
							display: 'grid',
							gap: 1.5,
							gridTemplateColumns: {
								xs: '1fr',
								sm: 'repeat(2, minmax(0, 1fr))',
								lg: 'repeat(4, minmax(0, 1fr))'
							}
						}}
					>
						{summaryItems.map((item) => (
							<Paper key={item.label} variant="outlined" sx={{ borderRadius: 2.5, p: 1.75 }}>
								<Stack direction="row" spacing={1.2} alignItems="center">
									<Box
										sx={(theme) => ({
											width: 32,
											height: 32,
											borderRadius: 1.5,
											display: 'grid',
											placeItems: 'center',
											bgcolor: alpha(
												item.warn ? theme.palette.warning.main : theme.palette.primary.main,
												0.12
											),
											color: item.warn ? 'warning.dark' : 'primary.main',
											flexShrink: 0
										})}
									>
										<FuseSvgIcon size={18}>{item.icon}</FuseSvgIcon>
									</Box>
									<Box sx={{ minWidth: 0 }}>
										<Typography variant="caption" color={item.warn ? 'warning.dark' : 'text.secondary'}>
											{item.label}
										</Typography>
										{item.href ? (
											<Typography
												component={Link}
												to={item.href}
												className="font-semibold truncate block"
												sx={{ color: 'primary.main' }}
											>
												{item.value}
											</Typography>
										) : (
											<Typography className="font-semibold truncate">{item.value}</Typography>
										)}
									</Box>
								</Stack>
							</Paper>
						))}
					</Box>

					<Paper variant="outlined" sx={{ borderRadius: 2.5, p: { xs: 2, sm: 2.25 } }}>
						<Stack
							direction={{ xs: 'column', sm: 'row' }}
							justifyContent="space-between"
							alignItems={{ xs: 'flex-start', sm: 'center' }}
							spacing={1}
							sx={{ mb: 1.5 }}
						>
							<Box>
								<Typography className="font-semibold">Receive progress</Typography>
								<Typography variant="body2" color="text.secondary">
									{formatQty(totals.receivedQty)} of {formatQty(totals.orderedQty)} units received
									{totals.remainingQty > 0 ? ` · ${formatQty(totals.remainingQty)} remaining` : ''}
								</Typography>
							</Box>
							<Stack direction="row" spacing={3}>
								<Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
									<Typography variant="caption" color="text.secondary">
										Order total
									</Typography>
									<Typography className="font-extrabold tracking-tight">
										{formatCurrency(totals.orderValue)}
									</Typography>
								</Box>
								<Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
									<Typography variant="caption" color="text.secondary">
										Received value
									</Typography>
									<Typography className="font-semibold">{formatCurrency(totals.receivedValue)}</Typography>
								</Box>
							</Stack>
						</Stack>
						<LinearProgress
							variant="determinate"
							value={progress}
							color={po.status === 'received' ? 'success' : po.status === 'partial' ? 'warning' : 'primary'}
							sx={{
								height: 8,
								borderRadius: 99,
								bgcolor: (theme) => alpha(theme.palette.text.primary, 0.08),
								'& .MuiLinearProgress-bar': { borderRadius: 99 }
							}}
						/>
					</Paper>

					<Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
						<Box
							sx={{
								px: { xs: 2, sm: 2.5 },
								py: 1.75,
								borderBottom: '1px solid',
								borderColor: 'divider'
							}}
						>
							<Typography className="font-semibold">
								Lines
								<Typography component="span" variant="body2" color="text.secondary" sx={{ ml: 1 }}>
									{lines.length} {lines.length === 1 ? 'item' : 'items'}
								</Typography>
							</Typography>
						</Box>
						{lines.length === 0 ? (
							<Typography color="text.secondary" align="center" sx={{ py: 4 }}>
								No lines on this purchase order.
							</Typography>
						) : (
							<>
								<Box sx={{ display: { xs: 'block', md: 'none' }, px: 2, py: 1 }}>
									<Stack divider={<Box sx={{ borderBottom: '1px solid', borderColor: 'divider' }} />}>
										{lines.map((line) => {
											const remaining = remainingQty(line);
											return (
												<Box key={line.id} sx={{ py: 1.5 }}>
													<Typography className="font-semibold">
														{line.product_name || line.product_id}
													</Typography>
													<Typography variant="caption" color="text.secondary">
														{line.sku || 'No SKU'}
													</Typography>
													<Box
														sx={{
															display: 'grid',
															gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
															gap: 1,
															mt: 1.25
														}}
													>
														<Box>
															<Typography variant="caption" color="text.secondary">
																Ordered
															</Typography>
															<Typography className="font-medium">{formatQty(line.qty_ordered)}</Typography>
														</Box>
														<Box>
															<Typography variant="caption" color="text.secondary">
																Received
															</Typography>
															<Typography className="font-medium">{formatQty(line.qty_received)}</Typography>
														</Box>
														<Box>
															<Typography variant="caption" color="text.secondary">
																Remaining
															</Typography>
															<Typography
																className="font-medium"
																sx={{
																	fontWeight: openForReceive && remaining > 0 ? 700 : 500,
																	color: openForReceive && remaining > 0 ? 'warning.dark' : 'text.primary'
																}}
															>
																{formatQty(remaining)}
															</Typography>
														</Box>
													</Box>
													<Stack direction="row" justifyContent="space-between" sx={{ mt: 1.25 }}>
														<Typography variant="body2" color="text.secondary">
															{formatCurrency(line.unit_cost)} each
														</Typography>
														<Typography className="font-semibold">
															{formatCurrency(n(line.qty_ordered) * n(line.unit_cost))}
														</Typography>
													</Stack>
												</Box>
											);
										})}
									</Stack>
									<Stack
										direction="row"
										justifyContent="space-between"
										alignItems="center"
										sx={{
											mt: 0.5,
											pt: 1.5,
											pb: 1,
											borderTop: '1px solid',
											borderColor: 'divider'
										}}
									>
										<Box>
											<Typography className="font-semibold">Total</Typography>
											<Typography variant="caption" color="text.secondary">
												{formatQty(totals.orderedQty)} ordered · {formatQty(totals.remainingQty)} remaining
											</Typography>
										</Box>
										<Typography className="font-extrabold">{formatCurrency(totals.orderValue)}</Typography>
									</Stack>
								</Box>

								<Box sx={{ display: { xs: 'none', md: 'block' }, overflowX: 'auto' }}>
									<Table size="small">
										<TableHead>
											<TableRow
												sx={{
													'& th': {
														fontWeight: 700,
														color: 'text.secondary',
														fontSize: 12,
														letterSpacing: '0.04em',
														textTransform: 'uppercase',
														bgcolor: (theme) => alpha(theme.palette.text.primary, 0.03),
														whiteSpace: 'nowrap'
													}
												}}
											>
												<TableCell sx={{ pl: 2.5 }}>Product</TableCell>
												<TableCell>SKU</TableCell>
												<TableCell align="right">Ordered</TableCell>
												<TableCell align="right">Received</TableCell>
												<TableCell align="right">Remaining</TableCell>
												<TableCell align="right">Unit cost</TableCell>
												<TableCell align="right" sx={{ pr: 2.5 }}>
													Line total
												</TableCell>
											</TableRow>
										</TableHead>
										<TableBody>
											{lines.map((line) => {
												const remaining = remainingQty(line);
												return (
													<TableRow key={line.id} hover>
														<TableCell sx={{ pl: 2.5 }}>
															<Typography className="font-medium">
																{line.product_name || line.product_id}
															</Typography>
														</TableCell>
														<TableCell>{line.sku || '—'}</TableCell>
														<TableCell align="right">{formatQty(line.qty_ordered)}</TableCell>
														<TableCell align="right">{formatQty(line.qty_received)}</TableCell>
														<TableCell
															align="right"
															sx={{
																fontWeight: openForReceive && remaining > 0 ? 700 : 400,
																color:
																	openForReceive && remaining > 0 ? 'warning.dark' : 'text.secondary'
															}}
														>
															{formatQty(remaining)}
														</TableCell>
														<TableCell align="right">{formatCurrency(line.unit_cost)}</TableCell>
														<TableCell align="right" sx={{ pr: 2.5, fontWeight: 600, whiteSpace: 'nowrap' }}>
															{formatCurrency(n(line.qty_ordered) * n(line.unit_cost))}
														</TableCell>
													</TableRow>
												);
											})}
										</TableBody>
										<TableFooter>
											<TableRow
												sx={{
													'& td': {
														fontWeight: 700,
														borderBottom: 0,
														bgcolor: (theme) => alpha(theme.palette.text.primary, 0.03)
													}
												}}
											>
												<TableCell sx={{ pl: 2.5 }}>Total</TableCell>
												<TableCell />
												<TableCell align="right">{formatQty(totals.orderedQty)}</TableCell>
												<TableCell align="right">{formatQty(totals.receivedQty)}</TableCell>
												<TableCell align="right">{formatQty(totals.remainingQty)}</TableCell>
												<TableCell />
												<TableCell align="right" sx={{ pr: 2.5, whiteSpace: 'nowrap' }}>
													{formatCurrency(totals.orderValue)}
												</TableCell>
											</TableRow>
										</TableFooter>
									</Table>
								</Box>
							</>
						)}
					</Paper>

					{po.notes ? (
						<Paper variant="outlined" sx={{ borderRadius: 2.5, p: { xs: 2, sm: 2.25 } }}>
							<Typography variant="caption" color="text.secondary">
								Notes
							</Typography>
							<Typography sx={{ mt: 0.5, whiteSpace: 'pre-wrap' }}>{po.notes}</Typography>
						</Paper>
					) : null}

					{po.updated_at && po.updated_at !== po.created_at ? (
						<Typography variant="caption" color="text.secondary">
							Last updated {formatDateTime(po.updated_at)}
						</Typography>
					) : null}
				</Box>
			)}
		</PlanFeatureGate>
	);
}
