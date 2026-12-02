'use client';

import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import { motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import { formatGhsCurrency } from '../../dashboards/analytics/daily-sales/formatGhsCurrency';
import { useGetExpensesByCategoryQuery, type ExpenseCategoryRow } from '../ExpenseApi';
import { DATE_PRESET_OPTIONS, DatePresetId, getApiDateRange } from '../../reports/reportDateRange';

const SEGMENT_LABELS: Partial<Record<DatePresetId, string>> = {
	all_time: 'All',
	today: 'Today',
	yesterday: 'Yday',
	last_7_days: '7d',
	last_30_days: '30d',
	this_month: 'Month',
	last_month: 'Prev mo',
	custom: 'Custom'
};

function todayIso(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function ExpensesByCategory() {
	const theme = useTheme();
	const router = useRouter();
	const isXs = useMediaQuery(theme.breakpoints.down('sm'));
	const [preset, setPreset] = useState<DatePresetId>('this_month');
	const [customOpen, setCustomOpen] = useState(false);
	const [customStart, setCustomStart] = useState('');
	const [customEnd, setCustomEnd] = useState('');

	const dateArg = useMemo(() => {
		if (preset === 'custom') {
			if (!customStart || !customEnd) return undefined;
			return getApiDateRange('custom', new Date(`${customStart}T00:00`), new Date(`${customEnd}T00:00`));
		}
		return getApiDateRange(preset);
	}, [preset, customStart, customEnd]);

	const { data, isLoading, isFetching, isError } = useGetExpensesByCategoryQuery(
		dateArg?.startDate && dateArg?.endDate ? dateArg : undefined
	);

	const categories = data?.categories ?? [];
	const total = Number(data?.total ?? 0);
	const count = Number(data?.count ?? 0);
	const presetLabel = DATE_PRESET_OPTIONS.find((o) => o.id === preset)?.label ?? 'This month';
	const rangeLabel =
		preset === 'custom' && customStart && customEnd ? `${customStart} – ${customEnd}` : presetLabel;
	const maxToday = todayIso();
	const customInvalid = Boolean(customStart && customEnd && customStart > customEnd);

	const openCategory = (row: ExpenseCategoryRow) => {
		const params = new URLSearchParams();
		params.set('category', row.category);
		params.set('preset', preset);
		const start = data?.startDate || dateArg?.startDate;
		const end = data?.endDate || dateArg?.endDate;
		if (start && end) {
			params.set('startDate', start);
			params.set('endDate', end);
		}
		router.push(`/expenses?${params.toString()}`);
	};

	return (
		<div className="h-full min-h-0 w-full overflow-y-auto px-4 pb-8">
			<div className="flex w-full shrink-0 flex-col gap-3 py-6 sm:py-8">
				<motion.span initial={{ x: -20 }} animate={{ x: 0, transition: { delay: 0.2 } }}>
					<div>
						<PageBreadcrumb className="mb-2" />
						<Typography className="text-4xl font-extrabold leading-none tracking-tight">
							By category
						</Typography>
						<Typography variant="body1" color="text.secondary" className="mt-1 font-medium">
							{isLoading ? (
								'…'
							) : (
								<>
									{rangeLabel}
									<span className="mx-2 opacity-50">·</span>
									{count} {count === 1 ? 'record' : 'records'}
									<span className="mx-2 opacity-50">·</span>
									{formatGhsCurrency(total, 2, 2)}
								</>
							)}
						</Typography>
					</div>
				</motion.span>
			</div>

			<Box className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 mb-5">
				{isXs ? (
					<FormControl size="small" sx={{ minWidth: '100%', flex: 1 }}>
						<InputLabel id="expense-category-range">Date range</InputLabel>
						<Select<DatePresetId>
							labelId="expense-category-range"
							label="Date range"
							value={preset}
							onChange={(e) => {
								const next = e.target.value as DatePresetId;
								if (next === 'custom') {
									setCustomOpen(true);
									return;
								}
								setPreset(next);
							}}
						>
							{DATE_PRESET_OPTIONS.map((o) => (
								<MenuItem key={o.id} value={o.id}>
									{o.label}
								</MenuItem>
							))}
						</Select>
					</FormControl>
				) : (
					<ToggleButtonGroup
						size="small"
						exclusive
						value={preset}
						onChange={(_, next: DatePresetId | null) => {
							if (!next) return;
							if (next === 'custom') {
								setCustomOpen(true);
								return;
							}
							setPreset(next);
						}}
						sx={{
							flexWrap: 'wrap',
							'& .MuiToggleButton-root': {
								textTransform: 'none',
								px: 1.25,
								py: 0.5,
								fontSize: '0.75rem',
								fontWeight: 600,
								borderColor: theme.palette.divider
							}
						}}
					>
						{DATE_PRESET_OPTIONS.map((o) => (
							<ToggleButton key={o.id} value={o.id}>
								{SEGMENT_LABELS[o.id] ?? o.label}
							</ToggleButton>
						))}
					</ToggleButtonGroup>
				)}
			</Box>

			<Dialog open={customOpen} onClose={() => setCustomOpen(false)} maxWidth="xs" fullWidth>
				<DialogTitle className="font-semibold pb-2">Custom date range</DialogTitle>
				<DialogContent className="flex flex-col gap-4 pt-2">
					<TextField
						label="Start"
						type="date"
						value={customStart}
						onChange={(e) => setCustomStart(e.target.value)}
						slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: customEnd || maxToday } }}
						fullWidth
					/>
					<TextField
						label="End"
						type="date"
						value={customEnd}
						onChange={(e) => setCustomEnd(e.target.value)}
						slotProps={{
							inputLabel: { shrink: true },
							htmlInput: { min: customStart || undefined, max: maxToday }
						}}
						fullWidth
						error={customInvalid}
					/>
				</DialogContent>
				<DialogActions className="px-6 pb-5 gap-2">
					<Button onClick={() => setCustomOpen(false)} color="inherit">
						Cancel
					</Button>
					<Button
						variant="contained"
						disabled={!customStart || !customEnd || customInvalid}
						onClick={() => {
							setPreset('custom');
							setCustomOpen(false);
						}}
						sx={{ textTransform: 'none' }}
					>
						Apply range
					</Button>
				</DialogActions>
			</Dialog>

			{isLoading ? (
				<FuseLoading />
			) : isError ? (
				<Paper elevation={0} className="rounded-lg p-6" sx={{ border: 1, borderColor: 'divider' }}>
					<Typography color="error">Could not load expense categories.</Typography>
				</Paper>
			) : categories.length === 0 ? (
				<Paper elevation={0} className="rounded-lg p-8 text-center" sx={{ border: 1, borderColor: 'divider' }}>
					<Typography className="font-semibold">No expenses in this period</Typography>
					<Typography color="text.secondary" className="mt-1">
						Widen the date range, or add an expense with a category.
					</Typography>
				</Paper>
			) : (
				<Paper elevation={0} className="mb-8 shrink-0 rounded-lg overflow-hidden" sx={{ border: 1, borderColor: 'divider' }}>
					{categories.map((row, index) => {
						const share = total > 0 ? (Number(row.total) / total) * 100 : 0;
						return (
							<Box
								key={row.category}
								component="button"
								type="button"
								onClick={() => openCategory(row)}
								className="w-full text-left flex flex-col gap-2 px-4 py-3"
								sx={{
									border: 0,
									bgcolor: 'transparent',
									cursor: 'pointer',
									borderTop: index === 0 ? 0 : 1,
									borderColor: 'divider',
									'&:hover': {
										bgcolor:
											theme.palette.mode === 'dark'
												? alpha(theme.palette.common.white, 0.06)
												: alpha(theme.palette.common.black, 0.04)
									}
								}}
							>
								<Box className="flex items-center gap-3">
									<Box className="min-w-0 flex-1">
										<Typography className="font-semibold leading-snug truncate">{row.category}</Typography>
										<Typography variant="body2" color="text.secondary">
											{row.count} {row.count === 1 ? 'record' : 'records'}
											<span className="mx-1.5 opacity-50">·</span>
											{share.toFixed(0)}%
										</Typography>
									</Box>
									<Typography className="font-semibold shrink-0">
										{formatGhsCurrency(row.total, 2, 2)}
									</Typography>
									<FuseSvgIcon className="text-secondary shrink-0 opacity-60" size={18}>
										heroicons-outline:chevron-right
									</FuseSvgIcon>
								</Box>
								<LinearProgress
									variant="determinate"
									value={Math.min(100, share)}
									sx={{
										height: 6,
										borderRadius: 99,
										bgcolor: alpha(theme.palette.secondary.main, 0.12),
										'& .MuiLinearProgress-bar': { borderRadius: 99 }
									}}
								/>
							</Box>
						);
					})}
					{isFetching ? <LinearProgress /> : null}
				</Paper>
			)}
		</div>
	);
}

export default ExpensesByCategory;
