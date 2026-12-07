'use client';

import { useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { motion } from 'motion/react';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import { useGetStockCountQuery } from '../StockCountApi';

function formatQty(value: number) {
	if (!Number.isFinite(value)) return '—';
	return Number.isInteger(value) ? String(value) : String(parseFloat(value.toFixed(3)));
}

function formatWhen(raw?: string) {
	if (!raw) return '—';
	const d = new Date(raw);
	if (Number.isNaN(d.getTime())) return String(raw);
	return d.toLocaleString('en-GH', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});
}

function SummaryRow({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
	return (
		<Box className="flex items-start justify-between gap-4 py-2">
			<Typography
				variant="body2"
				color="text.secondary"
			>
				{label}
			</Typography>
			<Typography
				variant="body2"
				className="text-right font-medium"
				sx={valueColor ? { color: valueColor } : undefined}
			>
				{value}
			</Typography>
		</Box>
	);
}

export default function StockCountDetails() {
	const theme = useTheme();
	const router = useRouter();
	const params = useParams<{ id: string }>();
	const id = String(params?.id || '');

	const { data, isLoading, isError, isFetching, refetch } = useGetStockCountQuery(id, {
		skip: !id,
		refetchOnMountOrArgChange: true
	});

	const uniqueProducts = useMemo(() => {
		if (!data?.items?.length) return Number(data?.number_of_items ?? 0);
		return new Set(data.items.map((i) => i.product_id).filter(Boolean)).size;
	}, [data]);

	const varianceLines = useMemo(
		() => (data?.items || []).filter((i) => Number(i.variance) !== 0).length,
		[data]
	);

	const conductedBy = [data?.creator_first_name, data?.creator_last_name].filter(Boolean).join(' ').trim() || '—';
	const statusLabel = String(data?.status || 'Completed');
	const netVariance = Number(data?.variance ?? 0);

	if (isLoading) {
		return (
			<Box className="flex h-full w-full items-center justify-center">
				<CircularProgress />
			</Box>
		);
	}

	if (isError || !data?.id) {
		return (
			<Box className="flex h-full w-full flex-col items-center justify-center gap-4 px-4">
				<Typography
					variant="h6"
					color="text.secondary"
				>
					Stock count not found
				</Typography>
				<Button
					variant="outlined"
					onClick={() => router.push('/inventory/stock-count')}
				>
					Back to stock counts
				</Button>
			</Box>
		);
	}

	return (
		<Box className="flex h-full w-full flex-col px-4 pb-8">
			<div className="flex grow-0 flex-col justify-between gap-4 py-6 sm:flex-row sm:items-start sm:py-8">
				<motion.div
					initial={{ x: -16, opacity: 0 }}
					animate={{ x: 0, opacity: 1, transition: { delay: 0.05 } }}
					className="min-w-0 flex-1"
				>
					<PageBreadcrumb className="mb-2" />
					<Typography className="text-3xl font-semibold leading-none tracking-tight sm:text-4xl">
						Stock count details
					</Typography>
					<Typography
						className="mt-2"
						color="text.secondary"
					>
						{data.reference_number?.trim() || 'Stock count'} · {formatWhen(data.created_at)}
					</Typography>
				</motion.div>
				<div className="flex flex-shrink-0 items-center gap-2">
					<Button
						variant="outlined"
						color="inherit"
						onClick={() => router.push('/inventory/stock-count')}
						startIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-left</FuseSvgIcon>}
					>
						Back
					</Button>
					<Button
						variant="outlined"
						color="inherit"
						onClick={() => refetch()}
						disabled={isFetching}
						startIcon={
							isFetching ? (
								<CircularProgress size={16} />
							) : (
								<FuseSvgIcon size={18}>heroicons-outline:arrow-path</FuseSvgIcon>
							)
						}
					>
						Refresh
					</Button>
				</div>
			</div>

			<Paper
				className="mb-4 overflow-hidden rounded-xl"
				sx={{ bgcolor: theme.palette.success.main, color: theme.palette.success.contrastText }}
			>
				<Box className="flex items-center justify-between gap-4 px-5 py-5">
					<div>
						<Typography className="text-xl font-semibold">
							{data.reference_number?.trim() || 'Stock count'}
						</Typography>
						<Typography
							variant="body2"
							sx={{ opacity: 0.9, mt: 0.5 }}
						>
							{statusLabel.toUpperCase()}
						</Typography>
						<Typography
							variant="body2"
							sx={{ opacity: 0.85, mt: 0.25 }}
						>
							{formatWhen(data.created_at)}
						</Typography>
					</div>
					<FuseSvgIcon size={36}>heroicons-outline:clipboard-document-check</FuseSvgIcon>
				</Box>
			</Paper>

			<div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
				<Paper className="rounded-xl p-5 shadow-sm">
					<Typography className="mb-2 text-base font-semibold">Summary</Typography>
					<Divider className="mb-1" />
					<SummaryRow
						label="Store"
						value={data.warehouse_name || '—'}
					/>
					<SummaryRow
						label="Unique products"
						value={String(uniqueProducts)}
					/>
					<SummaryRow
						label="Variance lines"
						value={String(varianceLines)}
						valueColor={varianceLines > 0 ? theme.palette.warning.main : undefined}
					/>
					<SummaryRow
						label="Net variance"
						value={netVariance > 0 ? `+${formatQty(netVariance)}` : formatQty(netVariance)}
						valueColor={
							netVariance > 0
								? theme.palette.success.main
								: netVariance < 0
									? theme.palette.error.main
									: undefined
						}
					/>
					<SummaryRow
						label="Performed by"
						value={conductedBy}
					/>
					{String(data.notes || '').trim() ? (
						<Box
							className="mt-3 border-t pt-3"
							sx={{ borderColor: 'divider' }}
						>
							<Typography
								variant="body2"
								color="text.secondary"
							>
								Notes
							</Typography>
							<Typography
								variant="body2"
								className="mt-1 whitespace-pre-wrap"
							>
								{String(data.notes).trim()}
							</Typography>
						</Box>
					) : null}
				</Paper>

				<Paper className="rounded-xl p-5 shadow-sm">
					<div className="mb-3 flex items-center justify-between gap-2">
						<Typography className="text-base font-semibold">Counted items</Typography>
						<Chip
							size="small"
							label={`${data.items.length} line${data.items.length === 1 ? '' : 's'}`}
							variant="outlined"
						/>
					</div>
					{data.items.length === 0 ? (
						<Typography
							variant="body2"
							color="text.secondary"
						>
							No counted lines on this stock count.
						</Typography>
					) : (
						<ul className="m-0 list-none p-0">
							{data.items.map((item, index) => {
								const variance = Number(item.variance) || 0;
								const hasVariance = variance !== 0;
								return (
									<li
										key={item.id || `${item.product_id}-${index}`}
										className="flex items-start justify-between gap-4 py-3"
										style={{
											borderBottom:
												index === data.items.length - 1
													? 'none'
													: `1px solid ${theme.palette.divider}`
										}}
									>
										<div className="min-w-0 flex-1">
											<Typography className="font-medium">{item.product_name}</Typography>
											{item.sku ? (
												<Typography
													variant="body2"
													color="text.secondary"
													className="mt-0.5"
												>
													{item.sku}
												</Typography>
											) : null}
										</div>
										<div className="shrink-0 text-right">
											<Typography
												variant="body2"
												color="text.secondary"
											>
												System:{' '}
												<Box
													component="span"
													className="font-medium"
													sx={{ color: 'text.primary' }}
												>
													{formatQty(item.expected_quantity)}
												</Box>
											</Typography>
											<Typography
												variant="body2"
												color="text.secondary"
												className="mt-0.5"
											>
												Actual:{' '}
												<Box
													component="span"
													className="font-medium"
													sx={{ color: 'text.primary' }}
												>
													{formatQty(item.counted_quantity)}
												</Box>
											</Typography>
											{hasVariance ? (
												<Chip
													size="small"
													className="mt-1"
													label={`${variance > 0 ? '+' : ''}${formatQty(variance)}`}
													sx={{
														bgcolor: alpha(
															variance > 0
																? theme.palette.success.main
																: theme.palette.error.main,
															0.12
														),
														color:
															variance > 0
																? theme.palette.success.main
																: theme.palette.error.main,
														fontWeight: 600
													}}
												/>
											) : null}
										</div>
									</li>
								);
							})}
						</ul>
					)}
				</Paper>
			</div>
		</Box>
	);
}
