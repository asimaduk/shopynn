'use client';

import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useSnackbar } from 'notistack';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import { useGetWarehousesQuery } from 'src/app/(control-panel)/setups/stores/WarehouseApi';
import { useCreateStockCorrectionMutation, useGetProductsForCorrectionQuery } from './CorrectStockApi';

function errorMessage(error: unknown): string {
	if (error && typeof error === 'object' && 'data' in error) {
		const data = (error as { data?: unknown }).data;
		if (typeof data === 'string' && data.trim()) return data;
		if (data && typeof data === 'object') {
			const payload = data as { message?: unknown; error?: unknown };
			if (typeof payload.message === 'string' && payload.message.trim()) return payload.message;
			if (typeof payload.error === 'string' && payload.error.trim()) return payload.error;
		}
	}
	return 'Could not correct stock.';
}

export default function CorrectStock() {
	const searchParams = useSearchParams();
	const { enqueueSnackbar } = useSnackbar();
	const { data: warehouses = [] } = useGetWarehousesQuery();
	const [warehouseId, setWarehouseId] = useState(searchParams.get('warehouse') || '');
	const [productId, setProductId] = useState(searchParams.get('product') || '');
	const [counted, setCounted] = useState('');
	const [reason, setReason] = useState('');
	const { data: products = [], isFetching, refetch } = useGetProductsForCorrectionQuery(
		{ warehouse_id: warehouseId },
		{ skip: !warehouseId }
	);
	const [createCorrection, { isLoading: saving }] = useCreateStockCorrectionMutation();

	useEffect(() => {
		if (warehouseId || warehouses.length === 0) return;
		setWarehouseId(warehouses[0].id);
	}, [warehouseId, warehouses]);

	const selected = useMemo(() => products.find((product) => product.id === productId) ?? null, [products, productId]);
	const countedNumber = counted === '' ? null : Number(counted);
	const variance =
		selected && countedNumber !== null && Number.isFinite(countedNumber) ? countedNumber - selected.currentStock : null;

	const save = async () => {
		if (!warehouseId || !selected) {
			enqueueSnackbar('Choose a store and a product.', { variant: 'warning' });
			return;
		}
		if (countedNumber === null || !Number.isFinite(countedNumber) || countedNumber < 0) {
			enqueueSnackbar('Enter the quantity you counted.', { variant: 'warning' });
			return;
		}
		if (reason.trim().length < 3) {
			enqueueSnackbar('Add a short reason for this correction.', { variant: 'warning' });
			return;
		}
		try {
			const result = await createCorrection({
				warehouse_id: warehouseId,
				product_id: selected.id,
				counted_quantity: countedNumber,
				reason: reason.trim()
			}).unwrap();
			enqueueSnackbar(
				`${result.product_name} is now ${result.counted_quantity}. Was ${result.system_quantity}.`,
				{ variant: 'success' }
			);
			setCounted('');
			setReason('');
			void refetch();
		} catch (error) {
			enqueueSnackbar(errorMessage(error), { variant: 'error' });
		}
	};

	return (
		<div className="flex w-full flex-col gap-4 p-4 md:p-6">
			<div>
				<PageBreadcrumb className="mb-1" />
				<Typography className="text-2xl font-extrabold tracking-tight">Correct stock</Typography>
				<Typography variant="body2" color="text.secondary" className="mt-1">
					Set one product to the quantity you counted. Use a stock count when you are checking the whole shop.
				</Typography>
			</div>

			<Paper className="flex max-w-2xl flex-col gap-3 rounded-xl p-4 shadow-sm">
				<TextField
					select
					label="Store"
					size="small"
					value={warehouseId}
					onChange={(event) => {
						setWarehouseId(event.target.value);
						setProductId('');
						setCounted('');
					}}
				>
					{warehouses.map((warehouse) => (
						<MenuItem key={warehouse.id} value={warehouse.id}>
							{warehouse.name}
						</MenuItem>
					))}
				</TextField>

				<Autocomplete
					options={products}
					loading={isFetching}
					value={selected}
					onChange={(_event, product) => {
						setProductId(product?.id || '');
						setCounted('');
					}}
					getOptionLabel={(product) => product.name}
					isOptionEqualToValue={(option, value) => option.id === value.id}
					renderOption={(props, product) => (
						<li {...props} key={product.id}>
							<div>
								<Typography variant="body2">{product.name}</Typography>
								<Typography variant="caption" color="text.secondary">
									{product.sku || 'No SKU'} · System {product.currentStock}
								</Typography>
							</div>
						</li>
					)}
					renderInput={(params) => <TextField {...params} label="Product" size="small" placeholder="Search name or SKU" />}
				/>

				{selected ? (
					<Typography variant="body2" color="text.secondary">
						System stock: {selected.currentStock}
						{variance !== null && Number.isFinite(variance)
							? ` · Difference ${variance > 0 ? `+${variance}` : variance}`
							: ''}
					</Typography>
				) : null}

				<TextField
					label="Counted quantity"
					size="small"
					value={counted}
					onChange={(event) => setCounted(event.target.value.replace(/[^\d.]/g, ''))}
					inputProps={{ inputMode: 'decimal' }}
					disabled={!selected || saving}
				/>
				<TextField
					label="Reason"
					size="small"
					value={reason}
					onChange={(event) => setReason(event.target.value)}
					placeholder="Damaged, miscount, found extra…"
					disabled={!selected || saving}
				/>
				<div className="flex justify-end">
					<Button variant="contained" onClick={() => void save()} disabled={saving || !selected} sx={{ textTransform: 'none', fontWeight: 700 }}>
						{saving ? 'Saving…' : 'Save correction'}
					</Button>
				</div>
			</Paper>
		</div>
	);
}
