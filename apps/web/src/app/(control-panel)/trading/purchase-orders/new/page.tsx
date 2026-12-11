'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import toast from 'react-hot-toast';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import { useGetSuppliersQuery } from '../../../setups/suppliers/SupplierApi';
import { useGetWarehousesQuery } from '../../../setups/stores/WarehouseApi';
import { useGetECommerceProductsWithPaginationQuery } from '../../../inventory/ECommerceApi';
import { useCreatePurchaseOrderMutation } from '../PurchaseOrdersApi';
import { purchaseOrderPath } from '@/utils/recordPaths';

type LineDraft = {
	key: string;
	product_id: string;
	product_name: string;
	qty_ordered: string;
	unit_cost: string;
};

function todayYmd(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function productDefaultCost(prod: { actual_cost?: unknown; unit_price?: unknown }): number {
	const cost = Number(prod.actual_cost);
	if (Number.isFinite(cost) && cost > 0) return cost;
	const unit = Number(prod.unit_price);
	return Number.isFinite(unit) ? unit : 0;
}

export default function NewPurchaseOrderPage() {
	const router = useRouter();
	const [createPo, { isLoading: saving }] = useCreatePurchaseOrderMutation();
	const { data: suppliers } = useGetSuppliersQuery(null, { refetchOnMountOrArgChange: true });
	const { data: warehouses } = useGetWarehousesQuery(null, { refetchOnMountOrArgChange: true });
	const { data: products } = useGetECommerceProductsWithPaginationQuery(
		{ pageType: 'pos' },
		{ refetchOnMountOrArgChange: true }
	);

	const productOptions = useMemo(
		() => (Array.isArray(products) ? products.filter((p) => p?.id) : []),
		[products]
	);

	const [supplier, setSupplier] = useState<any>(null);
	const [warehouse, setWarehouse] = useState<any>(null);
	const [expectedDate, setExpectedDate] = useState('');
	const [notes, setNotes] = useState('');
	const [status, setStatus] = useState<'draft' | 'ordered'>('ordered');
	const [lines, setLines] = useState<LineDraft[]>([]);
	const [pickedProducts, setPickedProducts] = useState<any[]>([]);
	const [pickerOpen, setPickerOpen] = useState(false);

	const availableProducts = useMemo(
		() => productOptions.filter((p) => !lines.some((l) => l.product_id === String(p.id))),
		[productOptions, lines]
	);

	const addLine = () => {
		if (!pickedProducts.length) {
			toast.error('Choose at least one product to add.');
			return;
		}
		const stamp = Date.now();
		setLines((prev) => [
			...prev,
			...pickedProducts.map((product, index) => {
				const full = productOptions.find((p) => String(p.id) === String(product.id));
				return {
					key: `${product.id}-${stamp}-${index}`,
					product_id: String(product.id),
					product_name: product.name,
					qty_ordered: '1',
					unit_cost: full ? String(productDefaultCost(full)) : '0'
				};
			})
		]);
		setPickedProducts([]);
		setPickerOpen(false);
	};

	const removeLine = (key: string) => setLines((prev) => prev.filter((l) => l.key !== key));

	const updateLine = (key: string, patch: Partial<LineDraft>) => {
		setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
	};

	const onSubmit = async () => {
		if (!warehouse?.id) {
			toast.error('Select a store.');
			return;
		}
		if (!lines.length) {
			toast.error('Add at least one line.');
			return;
		}
		if (expectedDate && expectedDate < todayYmd()) {
			toast.error('Expected date cannot be before today.');
			return;
		}
		const bodyLines = lines.map((l) => ({
			product_id: l.product_id,
			qty_ordered: Number(l.qty_ordered),
			unit_cost: Number(l.unit_cost)
		}));
		if (bodyLines.some((l) => !Number.isFinite(l.qty_ordered) || l.qty_ordered <= 0)) {
			toast.error('Each line needs quantity greater than zero.');
			return;
		}
		try {
			const po = await createPo({
				supplier_id: supplier?.id || null,
				warehouse_id: warehouse.id,
				status,
				expected_date: expectedDate || null,
				notes: notes || null,
				lines: bodyLines
			}).unwrap();
			toast.success('Purchase order created.');
			router.push(purchaseOrderPath(po.id));
		} catch (e: unknown) {
			const err = e as { data?: { message?: string } };
			toast.error(err?.data?.message || 'Could not create purchase order.');
		}
	};

	return (
		<PlanFeatureGate
			requiredPermissions="purchase_orders.create"
			requiredFeatures="purchase_orders.create"
			featureTitle="Create purchase order"
			backHref="/trading/purchase-orders"
		>
			<Box className="container flex max-w-4xl flex-col gap-4 py-6 sm:py-8">
				<PageBreadcrumb className="mb-1" />
				<Typography className="text-3xl font-extrabold tracking-tight">New purchase order</Typography>
				<Typography variant="body2" color="text.secondary">
					Plan stock before it arrives. Receive against this PO when goods come in.
				</Typography>

				<Paper variant="outlined" className="p-4 sm:p-5" sx={{ borderRadius: 3 }}>
					<Box className="grid gap-4 sm:grid-cols-2">
						<Autocomplete
							options={suppliers ?? []}
							value={supplier}
							onChange={(_e, v) => setSupplier(v)}
							getOptionLabel={(o) => o?.name ?? ''}
							isOptionEqualToValue={(a, b) => a?.id === b?.id}
							renderInput={(params) => <TextField {...params} label="Supplier (optional)" />}
						/>
						<Autocomplete
							options={warehouses ?? []}
							value={warehouse}
							onChange={(_e, v) => setWarehouse(v)}
							getOptionLabel={(o) => o?.name ?? ''}
							isOptionEqualToValue={(a, b) => a?.id === b?.id}
							renderInput={(params) => <TextField {...params} required label="Store" />}
						/>
						<TextField
							label="Expected date"
							type="date"
							value={expectedDate}
							onChange={(e) => {
								const next = e.target.value;
								if (next && next < todayYmd()) {
									toast.error('Expected date cannot be before today.');
									return;
								}
								setExpectedDate(next);
							}}
							InputLabelProps={{ shrink: true }}
							inputProps={{ min: todayYmd() }}
						/>
						<TextField
							select
							label="Status"
							value={status}
							onChange={(e) => setStatus(e.target.value as 'draft' | 'ordered')}
							SelectProps={{ native: true }}
						>
							<option value="ordered">Ordered</option>
							<option value="draft">Draft</option>
						</TextField>
						<TextField
							className="sm:col-span-2"
							label="Notes"
							value={notes}
							onChange={(e) => setNotes(e.target.value)}
							multiline
							minRows={2}
						/>
					</Box>
				</Paper>

				<Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
					<Box className="flex flex-col gap-2 border-b border-gray-200 p-4 sm:flex-row sm:items-end">
						<Autocomplete
							multiple
							disableCloseOnSelect
							limitTags={3}
							open={pickerOpen}
							onOpen={() => setPickerOpen(true)}
							onClose={() => setPickerOpen(false)}
							className="min-w-0 flex-1"
							options={availableProducts}
							value={pickedProducts}
							onChange={(_e, v) => setPickedProducts(v)}
							getOptionLabel={(o) => `${o.name}${o.sku ? ` (${o.sku})` : ''}`}
							isOptionEqualToValue={(a, b) => String(a?.id) === String(b?.id)}
							renderOption={(props, option, { selected }) => {
								const { key, ...optionProps } = props;
								return (
									<li key={key} {...optionProps}>
										<Checkbox size="small" checked={selected} sx={{ mr: 1, p: 0.5 }} />
										{`${option.name}${option.sku ? ` (${option.sku})` : ''}`}
									</li>
								);
							}}
							renderInput={(params) => (
								<TextField {...params} label="Add products" placeholder="Select products" />
							)}
						/>
						<Button
							variant="outlined"
							color="inherit"
							onClick={addLine}
							className="w-full shrink-0 sm:w-auto"
							sx={{
								boxSizing: 'border-box',
								height: '51.6875px',
								minHeight: '51.6875px',
								borderRadius: '4px',
								px: 2.5,
								borderColor: 'rgba(0, 0, 0, 0.23)',
								'&:hover': {
									borderColor: 'rgba(0, 0, 0, 0.87)',
									backgroundColor: 'transparent'
								}
							}}
							startIcon={<FuseSvgIcon size={18}>heroicons-outline:plus</FuseSvgIcon>}
						>
							{pickedProducts.length > 1 ? 'Add lines' : 'Add line'}
						</Button>
					</Box>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Product</TableCell>
								<TableCell width={120}>Qty</TableCell>
								<TableCell width={140}>Unit cost</TableCell>
								<TableCell width={48} />
							</TableRow>
						</TableHead>
						<TableBody>
							{lines.length === 0 ? (
								<TableRow>
									<TableCell colSpan={4}>
										<Typography variant="body2" color="text.secondary" className="py-4 text-center">
											No lines yet.
										</Typography>
									</TableCell>
								</TableRow>
							) : (
								lines.map((line) => (
									<TableRow key={line.key}>
										<TableCell>{line.product_name}</TableCell>
										<TableCell>
											<TextField
												size="small"
												type="number"
												inputProps={{ min: 0.001, step: 'any' }}
												value={line.qty_ordered}
												onChange={(e) => updateLine(line.key, { qty_ordered: e.target.value })}
											/>
										</TableCell>
										<TableCell>
											<TextField
												size="small"
												type="number"
												inputProps={{ min: 0, step: '0.01' }}
												value={line.unit_cost}
												onChange={(e) => updateLine(line.key, { unit_cost: e.target.value })}
											/>
										</TableCell>
										<TableCell>
											<IconButton size="small" onClick={() => removeLine(line.key)} aria-label="Remove">
												<FuseSvgIcon size={18}>heroicons-outline:trash</FuseSvgIcon>
											</IconButton>
										</TableCell>
									</TableRow>
								))
							)}
						</TableBody>
					</Table>
				</Paper>

				<Box className="flex justify-end gap-2">
					<Button variant="outlined" color="inherit" onClick={() => router.push('/trading/purchase-orders')}>
						Cancel
					</Button>
					<Button variant="contained" disabled={saving} onClick={onSubmit}>
						{saving ? 'Saving…' : 'Create purchase order'}
					</Button>
				</Box>
			</Box>
		</PlanFeatureGate>
	);
}