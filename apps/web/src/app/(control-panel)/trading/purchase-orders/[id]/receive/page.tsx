'use client';

import { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import FuseLoading from '@fuse/core/FuseLoading';
import toast from 'react-hot-toast';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import Link from '@fuse/core/Link';
import {
	useGetPurchaseOrderQuery,
	useReceivePurchaseOrderMutation,
	type PurchaseOrderLine
} from '../../PurchaseOrdersApi';

function remainingQty(line: PurchaseOrderLine): number {
	return Math.max(0, Number(line.qty_ordered) - Number(line.qty_received));
}

export default function ReceivePurchaseOrderPage() {
	const { id } = useParams<{ id: string }>();
	const router = useRouter();
	const { data: po, isLoading, isError } = useGetPurchaseOrderQuery(String(id), {
		skip: !id,
		refetchOnMountOrArgChange: true
	});
	const [receivePo, { isLoading: receiving }] = useReceivePurchaseOrderMutation();

	const lines = po?.lines || [];
	const receivable = useMemo(
		() => lines.filter((l) => remainingQty(l) > 0),
		[lines]
	);

	const [qtyByLine, setQtyByLine] = useState<Record<string, string>>({});

	const setQty = (lineId: string, value: string) => {
		setQtyByLine((prev) => ({ ...prev, [lineId]: value }));
	};

	const fillRemaining = (line: PurchaseOrderLine) => {
		setQty(line.id, String(remainingQty(line)));
	};

	const onSubmit = async () => {
		if (!po?.id) return;
		const payloadLines = receivable
			.map((line) => ({
				line_id: line.id,
				product_id: line.product_id,
				qty: Number(qtyByLine[line.id])
			}))
			.filter((l) => Number.isFinite(l.qty) && l.qty > 0);
		if (!payloadLines.length) {
			toast.error('Enter quantity to receive on at least one line.');
			return;
		}
		try {
			const result = await receivePo({ id: po.id, lines: payloadLines }).unwrap();
			toast.success('Stock received.');
			if (result.purchase_id) {
				router.push(`/trading/purchases/${result.purchase_id}`);
			} else {
				router.push(`/trading/purchase-orders/${po.id}`);
			}
		} catch (e: unknown) {
			const err = e as { data?: { message?: string } };
			toast.error(err?.data?.message || 'Could not receive stock.');
		}
	};

	return (
		<PlanFeatureGate
			requiredPermissions="purchase_orders.receive"
			requiredFeatures="purchase_orders.receive"
			featureTitle="Receive purchase order"
			backHref={`/trading/purchase-orders/${id}`}
		>
			{isLoading ? (
				<FuseLoading />
			) : isError || !po ? (
				<Box className="container py-12 text-center">
					<Typography color="text.secondary">Purchase order not found.</Typography>
				</Box>
			) : (
				<Box className="container flex max-w-4xl flex-col gap-4 py-6 sm:py-8">
					<PageBreadcrumb className="mb-1" />
					<Typography className="text-3xl font-extrabold tracking-tight">Receive stock</Typography>
					<Typography variant="body2" color="text.secondary">
						{po.supplier_name || 'Supplier'} → {po.warehouse_name || 'Store'}
					</Typography>

					{receivable.length === 0 ? (
						<Alert severity="info" sx={{ borderRadius: 2 }}>
							All lines are fully received.{' '}
							<Link to={`/trading/purchase-orders/${po.id}`}>Back to PO</Link>
						</Alert>
					) : (
						<Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Product</TableCell>
										<TableCell align="right">Remaining</TableCell>
										<TableCell width={160}>Receive now</TableCell>
										<TableCell width={100} />
									</TableRow>
								</TableHead>
								<TableBody>
									{receivable.map((line) => {
										const rem = remainingQty(line);
										return (
											<TableRow key={line.id}>
												<TableCell>{line.product_name || line.product_id}</TableCell>
												<TableCell align="right">{rem}</TableCell>
												<TableCell>
													<TextField
														size="small"
														type="number"
														placeholder="0"
														inputProps={{ min: 0, max: rem, step: 'any' }}
														value={qtyByLine[line.id] ?? ''}
														onChange={(e) => setQty(line.id, e.target.value)}
													/>
												</TableCell>
												<TableCell>
													<Button size="small" onClick={() => fillRemaining(line)}>
														All
													</Button>
												</TableCell>
											</TableRow>
										);
									})}
								</TableBody>
							</Table>
						</Paper>
					)}

					<Box className="flex justify-end gap-2">
						<Button
							component={Link}
							to={`/trading/purchase-orders/${po.id}`}
							variant="outlined"
							color="inherit"
						>
							Cancel
						</Button>
						<Button
							variant="contained"
							disabled={receiving || receivable.length === 0}
							onClick={onSubmit}
						>
							{receiving ? 'Receiving…' : 'Confirm receive'}
						</Button>
					</Box>
				</Box>
			)}
		</PlanFeatureGate>
	);
}