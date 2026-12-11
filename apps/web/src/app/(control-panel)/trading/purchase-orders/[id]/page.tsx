'use client';

import { useEffect } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import toast from 'react-hot-toast';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import useUser from '@auth/useUser';
import { hasPermissionCodes } from '@auth/permissions';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import { formatCurrency } from '@/app/(control-panel)/reports/reportMappers';
import { formatQty } from '@/utils/formatQty';
import {
	useCancelPurchaseOrderMutation,
	useGetPurchaseOrderQuery
} from '../PurchaseOrdersApi';
import { PurchaseOrderStatusChip } from '../poStatusChip';
import { purchaseOrderPath, purchaseReceiptPath } from '@/utils/recordPaths';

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

	const onCancel = async () => {
		if (!po?.id || !window.confirm('Cancel this purchase order?')) return;
		try {
			await cancelPo(po.id).unwrap();
			toast.success('Purchase order cancelled.');
		} catch (e: unknown) {
			const err = e as { data?: { message?: string } };
			toast.error(err?.data?.message || 'Could not cancel.');
		}
	};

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
					<Button component={Link} to="/trading/purchase-orders" className="mt-4" variant="outlined">
						Back to list
					</Button>
				</Box>
			) : (
				<Box className="container flex max-w-4xl flex-col gap-4 py-6 sm:py-8">
					<PageBreadcrumb
						className="mb-1"
						currentTitle={`PO-${String(po.id).slice(0, 8).toUpperCase()}`}
					/>
					<Box className="flex flex-wrap items-start justify-between gap-3">
						<div>
							<Typography className="text-3xl font-extrabold tracking-tight">
								Purchase order
							</Typography>
							<Typography variant="body2" color="text.secondary" className="mt-1 font-mono">
								PO-{String(po.id).slice(0, 8).toUpperCase()}
							</Typography>
						</div>
						<PurchaseOrderStatusChip status={po.status} />
					</Box>

					<Paper variant="outlined" className="p-4 sm:p-5" sx={{ borderRadius: 3 }}>
						<Box className="grid gap-2 sm:grid-cols-2">
							<Typography variant="body2">
								<strong>Supplier:</strong> {po.supplier_name || '—'}
							</Typography>
							<Typography variant="body2">
								<strong>Store:</strong> {po.warehouse_name || '—'}
							</Typography>
							<Typography variant="body2">
								<strong>Created:</strong> {new Date(po.created_at).toLocaleString()}
							</Typography>
							<Typography variant="body2">
								<strong>Expected:</strong>{' '}
								{po.expected_date ? new Date(po.expected_date).toLocaleDateString() : '—'}
							</Typography>
							{po.purchase_id ? (
								<Typography variant="body2" className="sm:col-span-2">
									<strong>Linked purchase:</strong>{' '}
									<Link to={purchaseReceiptPath(undefined, po.purchase_id)} className="text-primary underline">
										View receipt
									</Link>
								</Typography>
							) : null}
							{po.notes ? (
								<Typography variant="body2" className="sm:col-span-2">
									<strong>Notes:</strong> {po.notes}
								</Typography>
							) : null}
						</Box>
					</Paper>

					<Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Product</TableCell>
									<TableCell>SKU</TableCell>
									<TableCell align="right">Ordered</TableCell>
									<TableCell align="right">Received</TableCell>
									<TableCell align="right">Unit cost</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{(po.lines || []).map((line) => (
									<TableRow key={line.id}>
										<TableCell>{line.product_name || line.product_id}</TableCell>
										<TableCell>{line.sku || '—'}</TableCell>
										<TableCell align="right">{formatQty(line.qty_ordered)}</TableCell>
										<TableCell align="right">{formatQty(line.qty_received)}</TableCell>
										<TableCell align="right">{formatCurrency(line.unit_cost)}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</Paper>

					<Box className="flex flex-wrap justify-end gap-2">
						<Button component={Link} to="/trading/purchase-orders" variant="outlined" color="inherit">
							Back
						</Button>
						{canEdit &&
						po.status !== 'cancelled' &&
						po.status !== 'received' &&
						!po.lines?.some((l) => Number(l.qty_received) > 0) ? (
							<Button color="error" variant="outlined" disabled={cancelling} onClick={onCancel}>
								Cancel PO
							</Button>
						) : null}
						{canReceive && po.status !== 'cancelled' && po.status !== 'received' ? (
							<Button
								component={Link}
								to={purchaseOrderPath(po.id, '/receive')}
								variant="contained"
								startIcon={<FuseSvgIcon size={18}>heroicons-outline:inbox-arrow-down</FuseSvgIcon>}
							>
								Receive stock
							</Button>
						) : null}
					</Box>
				</Box>
			)}
		</PlanFeatureGate>
	);
}