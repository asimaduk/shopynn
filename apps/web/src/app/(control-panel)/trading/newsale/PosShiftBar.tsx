'use client';

import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import toast from 'react-hot-toast';
import useUser from '@auth/useUser';
import { hasPermissionCodes } from '@auth/permissions';
import { loadInvoiceNumberingConfig } from '@/utils/invoiceNumbering';
import { formatCurrency } from '@/app/(control-panel)/reports/reportMappers';
import {
	useClosePosShiftMutation,
	useGetCurrentPosShiftQuery,
	useOpenPosShiftMutation,
	type PosShiftZReport
} from '../pos-shifts/PosShiftsApi';

type Props = {
	warehouseId: string | null | undefined;
	warehouseName?: string;
};

function ZReportSummary({ report }: { report: PosShiftZReport }) {
	return (
		<Box className="flex flex-col gap-2">
			<Typography variant="body2" color="text.secondary">
				Register {report.shift?.register_code} · {report.shift?.warehouse_name || 'Store'}
			</Typography>
			<Box className="grid grid-cols-2 gap-2">
				<Typography variant="body2">Sales</Typography>
				<Typography variant="body2" fontWeight={600} className="text-right">
					{report.sale_count} · {formatCurrency(report.sales_total)}
				</Typography>
				<Typography variant="body2">Cash sales</Typography>
				<Typography variant="body2" className="text-right">
					{formatCurrency(report.cash_sales)}
				</Typography>
				<Typography variant="body2">Opening float</Typography>
				<Typography variant="body2" className="text-right">
					{formatCurrency(report.opening_float)}
				</Typography>
				<Typography variant="body2">Cash out</Typography>
				<Typography variant="body2" className="text-right">
					{formatCurrency(report.cash_out)}
				</Typography>
				<Typography variant="body2">Expected cash</Typography>
				<Typography variant="body2" fontWeight={700} className="text-right">
					{formatCurrency(report.expected_cash)}
				</Typography>
				<Typography variant="body2">Counted cash</Typography>
				<Typography variant="body2" fontWeight={700} className="text-right">
					{formatCurrency(report.counted_cash)}
				</Typography>
				<Typography variant="body2">Variance</Typography>
				<Typography
					variant="body2"
					fontWeight={700}
					className="text-right"
					color={
						report.cash_variance != null && Math.abs(Number(report.cash_variance)) > 0.02
							? 'warning.main'
							: 'success.main'
					}
				>
					{formatCurrency(report.cash_variance)}
				</Typography>
			</Box>
			{report.payments_by_method?.length ? (
				<>
					<Divider />
					<Typography variant="caption" color="text.secondary">
						By payment method
					</Typography>
					{report.payments_by_method.map((p) => (
						<Box key={p.method} className="flex justify-between">
							<Typography variant="body2" className="capitalize">
								{p.method}
							</Typography>
							<Typography variant="body2">{formatCurrency(p.total)}</Typography>
						</Box>
					))}
				</>
			) : null}
		</Box>
	);
}

export default function PosShiftBar({ warehouseId, warehouseName }: Props) {
	const { data: user } = useUser();
	const registerCode = useMemo(() => loadInvoiceNumberingConfig().registerCode, []);
	const canView = hasPermissionCodes(user, 'pos_shifts.view');
	const canOpen = hasPermissionCodes(user, 'pos_shifts.open');
	const canClose = hasPermissionCodes(user, 'pos_shifts.close');

	const { data: currentShift, isFetching, refetch } = useGetCurrentPosShiftQuery(
		warehouseId
			? { warehouse_id: String(warehouseId), register_code: registerCode }
			: undefined,
		{ skip: !canView || !warehouseId, refetchOnMountOrArgChange: true }
	);

	const [openShiftDialog, setOpenShiftDialog] = useState(false);
	const [closeShiftDialog, setCloseShiftDialog] = useState(false);
	const [openingFloat, setOpeningFloat] = useState('0');
	const [countedCash, setCountedCash] = useState('');
	const [zReport, setZReport] = useState<PosShiftZReport | null>(null);

	const [openShift, { isLoading: opening }] = useOpenPosShiftMutation();
	const [closeShift, { isLoading: closing }] = useClosePosShiftMutation();

	if (!canView) return null;

	if (!warehouseId) {
		return (
			<Alert severity="info" className="mb-2" sx={{ borderRadius: 2 }}>
				Select a store to open or close a till shift.
			</Alert>
		);
	}

	const isOpen = currentShift?.status === 'open';

	const handleOpenShift = async () => {
		const float = Number(openingFloat);
		if (!Number.isFinite(float) || float < 0) {
			toast.error('Opening float must be zero or greater.');
			return;
		}
		try {
			await openShift({
				warehouse_id: String(warehouseId),
				register_code: registerCode,
				opening_float: float
			}).unwrap();
			toast.success('Shift opened.');
			setOpenShiftDialog(false);
			setOpeningFloat('0');
			refetch();
		} catch (e: unknown) {
			const err = e as { data?: { message?: string } };
			toast.error(err?.data?.message || 'Could not open shift.');
		}
	};

	const handleCloseShift = async () => {
		if (!currentShift?.id) return;
		const counted = Number(countedCash);
		if (!Number.isFinite(counted) || counted < 0) {
			toast.error('Enter counted cash in the drawer.');
			return;
		}
		try {
			const report = await closeShift({
				id: currentShift.id,
				closing_counted_cash: counted
			}).unwrap();
			setZReport(report);
			toast.success('Shift closed.');
			refetch();
		} catch (e: unknown) {
			const err = e as { data?: { message?: string } };
			toast.error(err?.data?.message || 'Could not close shift.');
		}
	};

	return (
		<>
			<Box
				className="mb-2 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2"
				sx={{
					border: 1,
					borderColor: 'divider',
					bgcolor: (theme) =>
						alpha(theme.palette.background.default, theme.palette.mode === 'dark' ? 0.4 : 0.6)
				}}
			>
				<FuseSvgIcon size={18} color="action">
					heroicons-outline:calculator
				</FuseSvgIcon>
				<Typography variant="body2" fontWeight={600} className="shrink-0">
					Till shift
				</Typography>
				<Chip
					size="small"
					label={
						isFetching
							? 'Checking…'
							: isOpen
								? `Open · ${registerCode}`
								: `No open shift · ${registerCode}`
					}
					color={isOpen ? 'success' : 'default'}
					variant={isOpen ? 'filled' : 'outlined'}
				/>
				{warehouseName ? (
					<Typography variant="caption" color="text.secondary" className="hidden sm:inline">
						{warehouseName}
					</Typography>
				) : null}
				<Box className="flex flex-1 flex-wrap justify-end gap-1">
					{!isOpen && canOpen ? (
						<Button size="small" variant="contained" onClick={() => setOpenShiftDialog(true)}>
							Open shift
						</Button>
					) : null}
					{isOpen && canClose ? (
						<Button
							size="small"
							variant="outlined"
							color="inherit"
							onClick={() => {
								setCountedCash('');
								setZReport(null);
								setCloseShiftDialog(true);
							}}
						>
							Close shift
						</Button>
					) : null}
				</Box>
			</Box>

			<Dialog open={openShiftDialog} onClose={() => setOpenShiftDialog(false)} maxWidth="xs" fullWidth>
				<DialogTitle>Open till shift</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary" className="mb-3">
						Record cash in the drawer before the first sale. Register code{' '}
						<strong>{registerCode}</strong> matches invoice numbering on this device.
					</Typography>
					<TextField
						autoFocus
						fullWidth
						label="Opening float (GHS)"
						type="number"
						inputProps={{ min: 0, step: '0.01' }}
						value={openingFloat}
						onChange={(e) => setOpeningFloat(e.target.value)}
					/>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setOpenShiftDialog(false)}>Cancel</Button>
					<Button variant="contained" onClick={handleOpenShift} disabled={opening}>
						{opening ? 'Opening…' : 'Open shift'}
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog
				open={closeShiftDialog}
				onClose={() => {
					if (!closing) {
						setCloseShiftDialog(false);
						setZReport(null);
					}
				}}
				maxWidth="sm"
				fullWidth
			>
				<DialogTitle>{zReport ? 'Z-report' : 'Close till shift'}</DialogTitle>
				<DialogContent>
					{zReport ? (
						<>
							<Alert severity="success" sx={{ mb: 2, borderRadius: 2 }}>
								Shift closed successfully.
							</Alert>
							<ZReportSummary report={zReport} />
						</>
					) : (
						<>
							<Typography variant="body2" color="text.secondary" className="mb-3">
								Count cash in the drawer and enter the total. Expected cash is calculated from
								opening float, cash sales, and cash out.
							</Typography>
							<TextField
								autoFocus
								fullWidth
								label="Counted cash (GHS)"
								type="number"
								inputProps={{ min: 0, step: '0.01' }}
								value={countedCash}
								onChange={(e) => setCountedCash(e.target.value)}
							/>
						</>
					)}
				</DialogContent>
				<DialogActions>
					{zReport ? (
						<Button
							variant="contained"
							onClick={() => {
								setCloseShiftDialog(false);
								setZReport(null);
							}}
						>
							Done
						</Button>
					) : (
						<>
							<Button onClick={() => setCloseShiftDialog(false)} disabled={closing}>
								Cancel
							</Button>
							<Button variant="contained" onClick={handleCloseShift} disabled={closing}>
								{closing ? 'Closing…' : 'Close & view Z-report'}
							</Button>
						</>
					)}
				</DialogActions>
			</Dialog>
		</>
	);
}