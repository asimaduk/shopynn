'use client';

import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import CircularProgress from '@mui/material/CircularProgress';
import LinearProgress from '@mui/material/LinearProgress';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Collapse from '@mui/material/Collapse';
import { alpha, useTheme } from '@mui/material/styles';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useSnackbar } from 'notistack';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import { useThemeMediaQuery } from '@fuse/hooks';
import { useGetWarehousesQuery } from 'src/app/(control-panel)/setups/stores/WarehouseApi';
import NewStockCountHeader from './NewStockCountHeader';
import {
	useCreateStockCountMutation,
	useGetProductsForStockCountQuery,
	type StockCountProductLine
} from '../StockCountApi';

type ActualCountState = Record<string, string>;
type CountFilter = 'all' | 'uncounted' | 'counted' | 'variance';

function uniqueProducts(products: StockCountProductLine[]): StockCountProductLine[] {
	const seen = new Set<string>();
	const unique: StockCountProductLine[] = [];
	for (const product of products) {
		if (!product.id || seen.has(product.id)) continue;
		seen.add(product.id);
		unique.push(product);
	}
	return unique.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

function parsedCount(raw: string | undefined): number | null {
	if (raw == null || raw === '') return null;
	if (!/^\d+$/.test(raw)) return null;
	return Number(raw);
}

function matchesSearch(product: StockCountProductLine, query: string): boolean {
	if (!query) return true;
	return product.name.toLowerCase().includes(query) || product.sku.toLowerCase().includes(query);
}

function saveErrorMessage(error: unknown): string {
	if (error && typeof error === 'object' && 'data' in error) {
		const data = (error as { data?: unknown }).data;
		if (typeof data === 'string' && data.trim()) return data;
		if (data && typeof data === 'object' && 'message' in data) {
			const message = (data as { message?: unknown }).message;
			if (typeof message === 'string' && message.trim()) return message;
		}
	}
	return 'Could not save stock count.';
}

function varianceColor(
	variance: number,
	theme: { palette: { success: { main: string }; error: { main: string }; text: { secondary: string } } }
) {
	if (variance > 0) return theme.palette.success.main;
	if (variance < 0) return theme.palette.error.main;
	return theme.palette.text.secondary;
}

export default function NewStockCount() {
	const theme = useTheme();
	const router = useRouter();
	const { enqueueSnackbar } = useSnackbar();
	const isNarrow = useThemeMediaQuery((mediaTheme) => mediaTheme.breakpoints.down('md'));
	const { data: warehouses = [], isLoading: warehousesLoading } = useGetWarehousesQuery();
	const [warehouseId, setWarehouseId] = useState('');
	const [pendingWarehouseId, setPendingWarehouseId] = useState<string | null>(null);
	const [reference, setReference] = useState('');
	const [notes, setNotes] = useState('');
	const [detailsOpen, setDetailsOpen] = useState(false);
	const [search, setSearch] = useState('');
	const [filter, setFilter] = useState<CountFilter>('all');
	const [actualCounts, setActualCounts] = useState<ActualCountState>({});
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [leaveOpen, setLeaveOpen] = useState(false);
	const countInputs = useRef<Record<string, HTMLInputElement | null>>({});
	const searchInput = useRef<HTMLInputElement | null>(null);
	const focusedWarehouse = useRef('');

	const {
		data: productsRaw = [],
		isLoading: productsLoading,
		isFetching: productsFetching,
		error: productsError
	} = useGetProductsForStockCountQuery({ warehouse_id: warehouseId }, { skip: !warehouseId });

	const [createStockCount, { isLoading: saving }] = useCreateStockCountMutation();
	const products = useMemo(() => uniqueProducts(productsRaw), [productsRaw]);

	useEffect(() => {
		if (warehouseId || warehouses.length === 0) return;
		setWarehouseId(warehouses[0].id);
	}, [warehouseId, warehouses]);

	useEffect(() => {
		setActualCounts({});
		setSearch('');
		setFilter('all');
		setReference('');
		setNotes('');
		setDetailsOpen(false);
	}, [warehouseId]);

	const countedLines = useMemo(() => {
		return products
			.map((product) => {
				const actual = parsedCount(actualCounts[product.id]);
				if (actual === null) return null;
				return { product, actualCount: actual, variance: actual - product.currentStock };
			})
			.filter((line): line is { product: StockCountProductLine; actualCount: number; variance: number } => line !== null);
	}, [products, actualCounts]);

	const varianceCount = countedLines.filter((line) => line.variance !== 0).length;
	const countedTotal = countedLines.length;
	const remainingTotal = Math.max(0, products.length - countedTotal);
	const progress = products.length === 0 ? 0 : Math.round((countedTotal / products.length) * 100);
	const query = search.trim().toLowerCase();

	const searchMatches = useMemo(
		() => products.filter((product) => matchesSearch(product, query)),
		[products, query]
	);

	const visibleProducts = useMemo(() => {
		return searchMatches.filter((product) => {
			const actual = parsedCount(actualCounts[product.id]);
			if (filter === 'uncounted') return actual === null;
			if (filter === 'counted') return actual !== null;
			if (filter === 'variance') return actual !== null && actual !== product.currentStock;
			return true;
		});
	}, [searchMatches, filter, actualCounts]);

	const hiddenByFilter = Math.max(0, searchMatches.length - visibleProducts.length);
	const productsBusy = productsLoading || productsFetching;
	const warehouseName = warehouses.find((warehouse) => warehouse.id === warehouseId)?.name;
	const hasUnsavedCounts = countedTotal > 0 || reference.trim() !== '' || notes.trim() !== '';

	useEffect(() => {
		if (!warehouseId || productsBusy || products.length === 0) return;
		if (focusedWarehouse.current === warehouseId) return;
		focusedWarehouse.current = warehouseId;
		searchInput.current?.focus();
	}, [warehouseId, productsBusy, products.length]);

	const handleActualChange = (productId: string, value: string) => {
		const digits = value.replace(/\D/g, '');
		setActualCounts((prev) => ({ ...prev, [productId]: digits }));
	};

	const focusCount = (productId: string) => {
		countInputs.current[productId]?.focus();
		countInputs.current[productId]?.select();
	};

	const handleCountKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
		if (event.key !== 'Enter' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
		event.preventDefault();
		const nextIndex = event.key === 'ArrowUp' ? index - 1 : index + 1;
		const next = visibleProducts[nextIndex];
		if (next) focusCount(next.id);
	};

	const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		const exactSku = query
			? searchMatches.find((product) => product.sku.toLowerCase() === query)
			: undefined;
		const target = exactSku ?? visibleProducts[0] ?? searchMatches[0];
		if (!target) return;
		if (filter !== 'all' && !visibleProducts.some((product) => product.id === target.id)) {
			setFilter('all');
		}
		window.setTimeout(() => focusCount(target.id), 0);
	};

	const requestWarehouseChange = (nextId: string) => {
		if (nextId === warehouseId) return;
		if (countedTotal > 0) {
			setPendingWarehouseId(nextId);
			return;
		}
		setWarehouseId(nextId);
	};

	const requestLeave = () => {
		if (hasUnsavedCounts) {
			setLeaveOpen(true);
			return;
		}
		router.push('/inventory/stock-count');
	};

	const requestSave = () => {
		if (!warehouseId) return;
		if (countedLines.length === 0) {
			enqueueSnackbar('Enter at least one actual count before saving.', { variant: 'warning' });
			return;
		}
		setConfirmOpen(true);
	};

	const handleSave = async () => {
		if (!warehouseId || countedLines.length === 0) return;
		try {
			await createStockCount({
				warehouse_id: warehouseId,
				reference_number: reference.trim() || undefined,
				notes: notes.trim() || undefined,
				status: 'Completed',
				items: countedLines.map(({ product, actualCount }) => ({
					product_id: product.id,
					inventory_id: product.inventoryId,
					expected_quantity: product.currentStock,
					counted_quantity: actualCount
				}))
			}).unwrap();
			setConfirmOpen(false);
			enqueueSnackbar('Stock count saved.', { variant: 'success' });
			router.push('/inventory/stock-count');
		} catch (error) {
			enqueueSnackbar(saveErrorMessage(error), { variant: 'error' });
		}
	};

	const emptyState = (
		<>
			{!warehouseId ? (
				<div className="p-8 text-center">
					<Typography color="text.secondary">Select a warehouse to load products for counting.</Typography>
				</div>
			) : null}
			{warehouseId && productsBusy && visibleProducts.length === 0 ? (
				<div className="flex items-center justify-center gap-2 p-8">
					<CircularProgress size={18} />
					<Typography color="text.secondary">Loading products…</Typography>
				</div>
			) : null}
			{warehouseId && !productsBusy && !productsError && visibleProducts.length === 0 ? (
				<div className="flex flex-col items-center gap-2 p-8 text-center">
					<Typography color="text.secondary">
						{hiddenByFilter > 0
							? `${hiddenByFilter} product${hiddenByFilter === 1 ? '' : 's'} ${hiddenByFilter === 1 ? 'matches' : 'match'} this search, but the current filter hides ${hiddenByFilter === 1 ? 'it' : 'them'}.`
							: search.trim() || filter !== 'all'
								? 'No products match this search or filter.'
								: 'No products returned for this warehouse.'}
					</Typography>
					{hiddenByFilter > 0 ? (
						<Button size="small" onClick={() => setFilter('all')} sx={{ textTransform: 'none' }}>
							Show all matches
						</Button>
					) : null}
				</div>
			) : null}
		</>
	);

	const filters: { id: CountFilter; label: string; count: number }[] = [
		{ id: 'all', label: 'All', count: products.length },
		{ id: 'uncounted', label: 'Uncounted', count: remainingTotal },
		{ id: 'counted', label: 'Counted', count: countedTotal },
		{ id: 'variance', label: 'Variance', count: varianceCount }
	];

	const renderCountControls = (product: StockCountProductLine, index: number, raw: string) => (
		<div className="flex items-center justify-end gap-1">
			<Button
				size="small"
				disabled={!warehouseId || productsBusy || saving}
				onClick={() => {
					handleActualChange(product.id, String(product.currentStock));
					focusCount(product.id);
				}}
				title="Use system stock"
				aria-label={`Use system stock for ${product.name}`}
				sx={{ minWidth: 0, px: 1, textTransform: 'none' }}
			>
				Same
			</Button>
			<TextField
				size="small"
				placeholder="Count"
				value={raw}
				onChange={(e) => handleActualChange(product.id, e.target.value)}
				onFocus={(e) => e.target.select()}
				onKeyDown={(e) => handleCountKeyDown(e as KeyboardEvent<HTMLInputElement>, index)}
				inputRef={(node) => {
					countInputs.current[product.id] = node;
				}}
				inputProps={{
					inputMode: 'numeric',
					pattern: '[0-9]*',
					'aria-label': `Actual count for ${product.name}`
				}}
				variant="outlined"
				sx={{ width: 88, '& .MuiInputBase-input': { py: 0.75, textAlign: 'right' } }}
				disabled={!warehouseId || productsBusy || saving}
			/>
		</div>
	);

	const renderVariance = (variance: number | null) =>
		variance !== null ? (
			<Typography className="font-semibold" sx={{ color: varianceColor(variance, theme) }}>
				{variance > 0 ? `+${variance}` : variance}
			</Typography>
		) : (
			'—'
		);

	return (
		<div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
			<NewStockCountHeader onBack={requestLeave} />
			<Paper className="mx-4 mb-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl shadow-sm">
				<div className="flex shrink-0 flex-col gap-2 border-b px-3 py-2.5" style={{ borderColor: theme.palette.divider }}>
					<div className="flex flex-col gap-2 md:flex-row md:items-center">
						<TextField
							select
							label="Warehouse"
							value={warehouseId}
							onChange={(e) => requestWarehouseChange(e.target.value)}
							variant="outlined"
							size="small"
							required
							disabled={warehousesLoading || saving}
							sx={{ minWidth: { xs: '100%', md: 200 } }}
						>
							{warehouses.map((warehouse) => (
								<MenuItem key={warehouse.id} value={warehouse.id}>
									{warehouse.name}
								</MenuItem>
							))}
						</TextField>
						<TextField
							variant="outlined"
							size="small"
							placeholder="Search name or SKU, then press Enter"
							value={search}
							onChange={(e) => setSearch(e.target.value)}
							onKeyDown={handleSearchKeyDown}
							disabled={!warehouseId || productsBusy}
							inputRef={searchInput}
							InputProps={{
								startAdornment: (
									<InputAdornment position="start">
										<FuseSvgIcon size={18}>heroicons-outline:magnifying-glass</FuseSvgIcon>
									</InputAdornment>
								),
								endAdornment: search ? (
									<InputAdornment position="end">
										<Button
											size="small"
											onClick={() => {
												setSearch('');
												searchInput.current?.focus();
											}}
											sx={{ minWidth: 0, px: 0.5, textTransform: 'none' }}
										>
											Clear
										</Button>
									</InputAdornment>
								) : null
							}}
							sx={{ flex: 1, minWidth: { xs: '100%', md: 240 } }}
						/>
						<Button
							variant={detailsOpen || reference || notes ? 'outlined' : 'text'}
							color="inherit"
							onClick={() => setDetailsOpen((open) => !open)}
							sx={{ textTransform: 'none', flexShrink: 0, alignSelf: { xs: 'flex-start', md: 'center' } }}
						>
							{detailsOpen ? 'Hide details' : 'Reference & notes'}
						</Button>
					</div>
					<Collapse in={detailsOpen}>
						<div className="flex flex-col gap-2 pt-1 md:flex-row">
							<TextField
								label="Reference (optional)"
								value={reference}
								onChange={(e) => setReference(e.target.value)}
								variant="outlined"
								size="small"
								disabled={saving}
								sx={{ minWidth: { xs: '100%', md: 220 } }}
							/>
							<TextField
								label="Notes (optional)"
								value={notes}
								onChange={(e) => setNotes(e.target.value)}
								variant="outlined"
								size="small"
								fullWidth
								disabled={saving}
							/>
						</div>
					</Collapse>
					<div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
						<div className="flex flex-wrap gap-1.5">
							{filters.map((item) => (
								<Chip
									key={item.id}
									size="small"
									label={`${item.label} ${warehouseId && !productsBusy ? item.count : ''}`.trim()}
									clickable
									color={filter === item.id ? 'primary' : 'default'}
									variant={filter === item.id ? 'filled' : 'outlined'}
									onClick={() => setFilter(item.id)}
									disabled={!warehouseId || productsBusy}
								/>
							))}
						</div>
						{warehouseId && !productsError ? (
							<Typography variant="body2" color="text.secondary" className="shrink-0">
								{productsBusy
									? 'Loading products…'
									: `${countedTotal} of ${products.length} counted${warehouseName ? ` · ${warehouseName}` : ''}${
											varianceCount > 0 ? ` · ${varianceCount} with variance` : ''
										}`}
							</Typography>
						) : null}
					</div>
					{warehouseId && !productsError ? (
						<LinearProgress
							variant={productsBusy ? 'indeterminate' : 'determinate'}
							value={progress}
							sx={{ height: 4, borderRadius: 99 }}
						/>
					) : null}
					{productsError && warehouseId ? (
						<Typography color="error" variant="body2">
							Could not load products for this warehouse. Try again or pick another warehouse.
						</Typography>
					) : null}
				</div>

				{isNarrow ? (
					<div className="min-h-0 flex-1 overflow-auto" style={{ overscrollBehavior: 'contain' }}>
							{visibleProducts.map((product, index) => {
								const raw = actualCounts[product.id] ?? '';
								const actual = parsedCount(raw);
								const variance = actual !== null ? actual - product.currentStock : null;
								return (
									<div
										key={product.id}
										className="border-b px-3 py-2.5"
										style={{
											borderColor: theme.palette.divider,
											backgroundColor:
												actual !== null
													? alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.12 : 0.04)
													: undefined
										}}
									>
										<div className="flex items-start justify-between gap-3">
											<div className="min-w-0">
												<Typography className="font-medium leading-tight">{product.name}</Typography>
												<Typography variant="caption" color="text.secondary">
													{product.sku || 'No SKU'} · System {product.currentStock}
												</Typography>
											</div>
											<div className="shrink-0 pt-0.5">{renderVariance(variance)}</div>
										</div>
										<div className="mt-2">{renderCountControls(product, index, raw)}</div>
									</div>
								);
							})}
							{emptyState}
					</div>
					) : (
						<TableContainer className="min-h-0 flex-1 overflow-auto" sx={{ overscrollBehavior: 'contain' }}>
							<Table stickyHeader size="small" sx={{ tableLayout: 'fixed' }}>
								<TableHead>
									<TableRow>
										<TableCell>Product</TableCell>
										<TableCell align="right" sx={{ width: 120 }}>
											System stock
										</TableCell>
										<TableCell align="right" sx={{ width: 200 }}>
											Actual count
										</TableCell>
										<TableCell align="right" sx={{ width: 96 }}>
											Variance
										</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{visibleProducts.map((product, index) => {
										const raw = actualCounts[product.id] ?? '';
										const actual = parsedCount(raw);
										const variance = actual !== null ? actual - product.currentStock : null;
										return (
											<TableRow
												key={product.id}
												hover
												sx={{
													bgcolor:
														actual !== null
															? alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.12 : 0.04)
															: undefined,
													'& .MuiTableCell-root': { py: 0.75 }
												}}
											>
												<TableCell>
													<Typography className="font-medium leading-tight">{product.name}</Typography>
													<Typography variant="caption" color="text.secondary">
														{product.sku || 'No SKU'}
													</Typography>
												</TableCell>
												<TableCell align="right">{product.currentStock}</TableCell>
												<TableCell align="right">{renderCountControls(product, index, raw)}</TableCell>
												<TableCell align="right">{renderVariance(variance)}</TableCell>
											</TableRow>
										);
									})}
								</TableBody>
							</Table>
							{emptyState}
						</TableContainer>
					)}

				<div
					className="flex shrink-0 flex-col gap-2 border-t px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
					style={{ borderColor: theme.palette.divider, backgroundColor: theme.palette.background.paper }}
				>
					<Typography variant="body2" color="text.secondary">
						{countedTotal === 0
							? 'Enter a count for each product you checked. Uncounted products stay unchanged.'
							: `${countedTotal} product${countedTotal === 1 ? '' : 's'} ready to save${
									remainingTotal > 0 ? ` · ${remainingTotal} left uncounted` : ''
								}`}
					</Typography>
					<div className="flex justify-end gap-2">
						<Button
							type="button"
							variant="outlined"
							color="inherit"
							disabled={saving}
							onClick={requestLeave}
							sx={{ textTransform: 'none' }}
						>
							Cancel
						</Button>
						<Button
							type="button"
							variant="contained"
							color="primary"
							disabled={!warehouseId || saving || productsBusy || countedTotal === 0}
							onClick={requestSave}
							sx={{ textTransform: 'none', fontWeight: 700 }}
						>
							{saving ? 'Saving…' : countedTotal > 0 ? `Save count (${countedTotal})` : 'Save count'}
						</Button>
					</div>
				</div>
			</Paper>

			<Dialog open={confirmOpen} onClose={() => !saving && setConfirmOpen(false)} fullWidth maxWidth="xs">
				<DialogTitle>Save this stock count?</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary">
						{countedTotal} product{countedTotal === 1 ? '' : 's'} will be saved
						{warehouseName ? ` for ${warehouseName}` : ''}. Stock is adjusted where the count differs from
						system stock.
						{remainingTotal > 0
							? ` ${remainingTotal} uncounted product${remainingTotal === 1 ? '' : 's'} will stay unchanged.`
							: ''}
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setConfirmOpen(false)} disabled={saving} sx={{ textTransform: 'none' }}>
						Keep counting
					</Button>
					<Button
						variant="contained"
						onClick={() => void handleSave()}
						disabled={saving}
						sx={{ textTransform: 'none', fontWeight: 700 }}
					>
						{saving ? 'Saving…' : 'Save count'}
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={leaveOpen} onClose={() => setLeaveOpen(false)} fullWidth maxWidth="xs">
				<DialogTitle>Leave this stock count?</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary">
						Counts entered on this page will be discarded.
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setLeaveOpen(false)} sx={{ textTransform: 'none' }}>
						Keep counting
					</Button>
					<Button
						color="error"
						variant="contained"
						onClick={() => router.push('/inventory/stock-count')}
						sx={{ textTransform: 'none', fontWeight: 700 }}
					>
						Leave
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={pendingWarehouseId !== null} onClose={() => setPendingWarehouseId(null)} fullWidth maxWidth="xs">
				<DialogTitle>Switch warehouse?</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary">
						Counts entered for {warehouseName || 'this warehouse'} will be cleared.
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setPendingWarehouseId(null)} sx={{ textTransform: 'none' }}>
						Keep counting
					</Button>
					<Button
						variant="contained"
						onClick={() => {
							if (pendingWarehouseId) setWarehouseId(pendingWarehouseId);
							setPendingWarehouseId(null);
						}}
						sx={{ textTransform: 'none', fontWeight: 700 }}
					>
						Switch warehouse
					</Button>
				</DialogActions>
			</Dialog>
		</div>
	);
}
