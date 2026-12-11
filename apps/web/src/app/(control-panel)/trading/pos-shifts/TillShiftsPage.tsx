'use client';

import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import ListItemIcon from '@mui/material/ListItemIcon';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import { type MRT_ColumnDef } from 'material-react-table';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import DataTable from 'src/components/data-table/DataTable';
import toast from 'react-hot-toast';
import { formatCurrency } from '@/app/(control-panel)/reports/reportMappers';
import ZReportSummary from './ZReportSummary';
import {
	useLazyGetPosShiftZReportQuery,
	useListPosShiftsQuery,
	type PosShift,
	type PosShiftZReport
} from './PosShiftsApi';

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

function personName(name?: string | null) {
	const trimmed = String(name || '').trim();
	return trimmed || '—';
}

function ShiftStatusPill({ status }: { status: PosShift['status'] }) {
	const open = status === 'open';
	return (
		<Box
			component="span"
			sx={(theme) => {
				const main = open ? theme.palette.success.main : theme.palette.text.secondary;
				return {
					display: 'inline-flex',
					alignItems: 'center',
					gap: '6px',
					height: 22,
					px: 1,
					borderRadius: '999px',
					border: '1px solid',
					borderColor: alpha(main, 0.28),
					backgroundColor: alpha(main, theme.palette.mode === 'dark' ? 0.22 : 0.1),
					color: open ? theme.palette.success.dark : theme.palette.text.secondary,
					fontSize: 12,
					fontWeight: 600,
					lineHeight: 1,
					whiteSpace: 'nowrap',
					'&::before': {
						content: '""',
						width: 6,
						height: 6,
						borderRadius: '50%',
						backgroundColor: main,
						flexShrink: 0
					}
				};
			}}
		>
			{open ? 'Open' : 'Closed'}
		</Box>
	);
}

type OpenedPeriod = '' | 'today' | '7d' | 'month';

const STATUS_FILTERS: { id: '' | 'open' | 'closed'; label: string }[] = [
	{ id: '', label: 'All' },
	{ id: 'open', label: 'Open' },
	{ id: 'closed', label: 'Closed' }
];

const PERIOD_FILTERS: { id: OpenedPeriod; label: string }[] = [
	{ id: '', label: 'All time' },
	{ id: 'today', label: 'Today' },
	{ id: '7d', label: 'Last 7 days' },
	{ id: 'month', label: 'This month' }
];

function FilterChip({
	label,
	selected,
	onClick
}: {
	label: string;
	selected: boolean;
	onClick: () => void;
}) {
	return (
		<Button
			onClick={onClick}
			size="small"
			variant={selected ? 'contained' : 'outlined'}
			color={selected ? 'primary' : 'inherit'}
			sx={(theme) => ({
				borderRadius: '999px',
				minWidth: 0,
				height: 32,
				px: 1.5,
				textTransform: 'none',
				fontWeight: 600,
				fontSize: 12,
				borderColor: selected ? 'transparent' : alpha(theme.palette.text.primary, 0.23),
				color: selected ? undefined : theme.palette.text.primary,
				backgroundColor: selected ? undefined : theme.palette.background.paper,
				'&:hover': {
					borderColor: selected ? 'transparent' : alpha(theme.palette.text.primary, 0.87),
					backgroundColor: selected ? undefined : theme.palette.background.paper
				}
			})}
		>
			{label}
		</Button>
	);
}

function ymd(date: Date) {
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

function periodBounds(period: OpenedPeriod) {
	if (!period) return {};
	const now = new Date();
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	const end = ymd(today);
	if (period === 'today') return { from: end, to: end };
	if (period === '7d') {
		const start = new Date(today);
		start.setDate(start.getDate() - 6);
		return { from: ymd(start), to: end };
	}
	return { from: ymd(new Date(today.getFullYear(), today.getMonth(), 1)), to: end };
}

function moneyOrDash(value: number | string | null | undefined, show: boolean) {
	if (!show || value == null || value === '') return '—';
	return formatCurrency(value);
}

export default function TillShiftsPage() {
	const [status, setStatus] = useState<'' | 'open' | 'closed'>('');
	const [period, setPeriod] = useState<OpenedPeriod>('');
	const [search, setSearch] = useState('');
	const [q, setQ] = useState('');
	const [dialogOpen, setDialogOpen] = useState(false);
	const [activeShift, setActiveShift] = useState<PosShift | null>(null);
	const [report, setReport] = useState<PosShiftZReport | null>(null);

	useEffect(() => {
		const timer = window.setTimeout(() => setQ(search.trim()), 300);
		return () => window.clearTimeout(timer);
	}, [search]);

	const bounds = useMemo(() => periodBounds(period), [period]);
	const { data, isLoading, isError, refetch, isFetching } = useListPosShiftsQuery(
		{
			limit: 100,
			...(status ? { status } : {}),
			...(q ? { q } : {}),
			...bounds
		},
		{ refetchOnMountOrArgChange: true }
	);
	const rows = useMemo(() => (Array.isArray(data) ? data : []), [data]);
	const [loadReport, { isFetching: reportLoading }] = useLazyGetPosShiftZReportQuery();

	const openReport = async (shift: PosShift) => {
		setActiveShift(shift);
		setReport(null);
		setDialogOpen(true);
		try {
			const next = await loadReport(shift.id).unwrap();
			setReport(next);
		} catch (e: unknown) {
			const err = e as { data?: { message?: string } };
			toast.error(err?.data?.message || 'Could not load the Z-report.');
			setDialogOpen(false);
		}
	};

	const columns = useMemo<MRT_ColumnDef<PosShift>[]>(
		() => [
			{
				accessorKey: 'opened_at',
				header: 'Opened',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				Cell: ({ row }) => formatWhen(row.original.opened_at)
			},
			{
				accessorKey: 'closed_at',
				header: 'Closed',
				Cell: ({ row }) => formatWhen(row.original.closed_at)
			},
			{
				accessorKey: 'warehouse_name',
				header: 'Store',
				Cell: ({ row }) => row.original.warehouse_name || '—'
			},
			{
				accessorKey: 'register_code',
				header: 'Register',
				size: 96,
				Cell: ({ row }) => row.original.register_code || '—'
			},
			{
				accessorKey: 'opened_by_name',
				header: 'Opened by',
				Cell: ({ row }) => personName(row.original.opened_by_name)
			},
			{
				accessorKey: 'status',
				header: 'Status',
				size: 110,
				Cell: ({ row }) => <ShiftStatusPill status={row.original.status} />
			},
			{
				id: 'opening_float',
				header: 'Opening float',
				accessorFn: (row) => Number(row.opening_float) || 0,
				muiTableHeadCellProps: { align: 'right' },
				muiTableBodyCellProps: { align: 'right' },
				Cell: ({ row }) => formatCurrency(row.original.opening_float)
			},
			{
				id: 'expected_cash',
				header: 'Expected',
				accessorFn: (row) => (row.status === 'closed' ? Number(row.expected_cash) || 0 : null),
				muiTableHeadCellProps: { align: 'right' },
				muiTableBodyCellProps: { align: 'right' },
				Cell: ({ row }) => moneyOrDash(row.original.expected_cash, row.original.status === 'closed')
			},
			{
				id: 'closing_counted_cash',
				header: 'Counted',
				accessorFn: (row) => (row.status === 'closed' ? Number(row.closing_counted_cash) || 0 : null),
				muiTableHeadCellProps: { align: 'right' },
				muiTableBodyCellProps: { align: 'right' },
				Cell: ({ row }) => moneyOrDash(row.original.closing_counted_cash, row.original.status === 'closed')
			},
			{
				id: 'cash_variance',
				header: 'Variance',
				accessorFn: (row) => (row.status === 'closed' ? Number(row.cash_variance) || 0 : null),
				muiTableHeadCellProps: { align: 'right' },
				muiTableBodyCellProps: { align: 'right' },
				Cell: ({ row }) => {
					const closed = row.original.status === 'closed';
					const variance = Number(row.original.cash_variance);
					const off = closed && Number.isFinite(variance) && Math.abs(variance) > 0.02;
					return (
						<Typography
							variant="body2"
							fontWeight={700}
							color={!closed ? 'text.secondary' : off ? 'warning.main' : 'success.main'}
						>
							{moneyOrDash(row.original.cash_variance, closed)}
						</Typography>
					);
				}
			}
		],
		[]
	);

	const countLabel = isLoading ? '…' : `${rows.length} ${rows.length === 1 ? 'shift' : 'shifts'}`;

	return (
		<div className="flex h-full w-full flex-col px-4">
			<div className="flex w-full flex-col gap-3 py-6 sm:flex-row sm:items-center sm:justify-between sm:py-8">
				<div>
					<PageBreadcrumb className="mb-2" />
					<Typography className="text-4xl font-extrabold leading-none tracking-tight">Till shifts</Typography>
					<Typography variant="body1" color="text.secondary" className="mt-1 font-medium">
						{countLabel}
					</Typography>
				</div>
				<Button
					component={Link}
					to="/trading/newsale"
					variant="contained"
					color="primary"
					startIcon={<FuseSvgIcon size={18}>heroicons-outline:plus</FuseSvgIcon>}
				>
					New sale
				</Button>
			</div>

			<Box className="mb-4 flex flex-col gap-2">
				<Box className="flex items-center gap-2">
					<TextField
						size="small"
						placeholder="Store, register, or person"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						sx={{ width: { xs: '100%', sm: 320 } }}
						InputProps={{
							startAdornment: (
								<InputAdornment position="start">
									<FuseSvgIcon size={16}>heroicons-outline:magnifying-glass</FuseSvgIcon>
								</InputAdornment>
							)
						}}
					/>
					<Tooltip title="Refresh">
						<span>
							<IconButton
								aria-label="Refresh"
								onClick={() => refetch()}
								disabled={isFetching}
								sx={(theme) => ({
									width: 32,
									height: 32,
									borderRadius: '4px',
									border: '1px solid',
									borderColor: alpha(theme.palette.text.primary, 0.23),
									color: theme.palette.text.secondary,
									'&:hover': {
										borderColor: alpha(theme.palette.text.primary, 0.87),
										backgroundColor: 'transparent'
									}
								})}
							>
								<FuseSvgIcon className={isFetching ? 'animate-spin' : ''} size={18}>
									heroicons-outline:arrow-path
								</FuseSvgIcon>
							</IconButton>
						</span>
					</Tooltip>
				</Box>
				<Box className="flex flex-wrap gap-2">
					{STATUS_FILTERS.map((filter) => (
						<FilterChip
							key={filter.id || 'all'}
							label={filter.label}
							selected={status === filter.id}
							onClick={() => setStatus(filter.id)}
						/>
					))}
				</Box>
				<Box className="flex flex-wrap gap-2">
					{PERIOD_FILTERS.map((filter) => (
						<FilterChip
							key={filter.id || 'all-time'}
							label={filter.label}
							selected={period === filter.id}
							onClick={() => setPeriod(filter.id)}
						/>
					))}
				</Box>
			</Box>

			{isError ? (
				<Alert severity="error">Could not load till shifts.</Alert>
			) : (
				<Paper
					className="flex h-full min-h-0 w-full flex-auto flex-col overflow-hidden rounded-t-lg rounded-b-none shadow-1"
					elevation={0}
				>
					<DataTable
						columns={columns}
						data={rows}
						enableGlobalFilter={false}
						enableRowSelection={false}
						enableRowActions
						state={{ isLoading, showProgressBars: isFetching && !isLoading }}
						initialState={{
							density: 'compact',
							showColumnFilters: false,
							showGlobalFilter: false,
							sorting: [{ id: 'opened_at', desc: true }]
						}}
						muiTableBodyRowProps={({ row }) => ({
							onClick: (event) => {
								const target = event.target as HTMLElement;
								if (target.closest('button, a, [role="menuitem"]')) return;
								void openReport(row.original);
							},
							sx: { cursor: 'pointer' }
						})}
						renderRowActionMenuItems={({ closeMenu, row }) => [
							<MenuItem
								key="report"
								onClick={() => {
									closeMenu();
									void openReport(row.original);
								}}
							>
								<ListItemIcon>
									<FuseSvgIcon>heroicons-outline:document-text</FuseSvgIcon>
								</ListItemIcon>
								Z-report
							</MenuItem>
						]}
						localization={{
							noRecordsToDisplay:
								status || period || q
									? 'No till shifts match.'
									: 'No till shifts yet. Open one from New sale.'
						}}
					/>
				</Paper>
			)}

			<Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
				<DialogTitle>{activeShift?.status === 'open' ? 'Till so far' : 'Z-report'}</DialogTitle>
				<DialogContent>
					{activeShift?.status === 'open' ? (
						<Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
							This shift is still open. Count the drawer from New sale when you close it.
						</Alert>
					) : null}
					{reportLoading || !report ? (
						<Box className="flex justify-center py-6">
							<CircularProgress size={28} />
						</Box>
					) : (
						<ZReportSummary report={report} />
					)}
				</DialogContent>
				<DialogActions>
					{activeShift?.status === 'open' ? (
						<Button component={Link} to="/trading/newsale" color="inherit">
							New sale
						</Button>
					) : null}
					<Button variant="contained" onClick={() => setDialogOpen(false)}>
						Done
					</Button>
				</DialogActions>
			</Dialog>
		</div>
	);
}
