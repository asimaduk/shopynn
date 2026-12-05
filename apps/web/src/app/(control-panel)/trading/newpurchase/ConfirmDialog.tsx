'use client';

import * as React from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

function formatGhs(n: number) {
	return `GHS ${Number(n || 0)
		.toFixed(2)
		.replace(/\d(?=(\d{3})+\.)/g, '$&,')}`;
}

function costLooksLikeQuantityMistake(cost: number, baseline: number): boolean {
	if (!Number.isFinite(cost) || cost <= 0) return false;
	if (!Number.isFinite(baseline) || baseline <= 0) return false;
	return Number.isInteger(cost) && (cost >= baseline * 3 || cost >= baseline + 20);
}

function costChangedFromBaseline(cost: number, baseline: number): boolean {
	if (!Number.isFinite(cost) || !Number.isFinite(baseline) || baseline <= 0) return false;
	return Math.abs(cost - baseline) >= 0.005;
}

export type PurchaseSummaryItem = {
	id?: string | number;
	name?: string;
	order_quantity?: number;
	unit_price?: number;
	baseline_cost?: number;
};

export type PurchaseSummary = {
	supplier?: string | null;
	warehouse?: string | null;
	invoice?: string | null;
	items?: PurchaseSummaryItem[];
	subtotal?: number;
	discount?: number;
	totalItems?: number;
	total?: number;
};

export const PAYMENT_STATUS = {
	UNPAID: 0,
	PAID: 1,
	PARTIAL: 2
} as const;

export const PAYMENT_TYPE = {
	CASH: 1,
	MOMO: 2,
	BANK: 3,
	OTHER: 4
} as const;

function todayYmd(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

type ConfirmDialogProps = {
	open: boolean;
	title?: string;
	message?: string;
	handleClose: (confirmed: boolean) => void;
	leftText?: string;
	rightText?: string;
	summary?: PurchaseSummary | null;
	note: string;
	onNoteChange: (value: string) => void;
	paymentStatus: number;
	onPaymentStatusChange: (value: number) => void;
	paymentType: number;
	onPaymentTypeChange: (value: number) => void;
	amountPaid: string;
	onAmountPaidChange: (value: string) => void;
	paymentReference: string;
	onPaymentReferenceChange: (value: string) => void;
	dueDate: string;
	onDueDateChange: (value: string) => void;
	onDueDateInvalid?: (message: string) => void;
};

export default function ConfirmDialog({
	open,
	title = 'Confirm Purchase',
	message,
	handleClose,
	leftText = 'Cancel',
	rightText = 'Confirm & save',
	summary,
	note,
	onNoteChange,
	paymentStatus,
	onPaymentStatusChange,
	paymentType,
	onPaymentTypeChange,
	amountPaid,
	onAmountPaidChange,
	paymentReference,
	onPaymentReferenceChange,
	dueDate,
	onDueDateChange,
	onDueDateInvalid
}: ConfirmDialogProps) {
	const items = Array.isArray(summary?.items) ? summary.items : [];
	const orderTotal = Number(summary?.total) || 0;
	const suspiciousCostItems = items.filter((item) =>
		costLooksLikeQuantityMistake(Number(item.unit_price), Number(item.baseline_cost))
	);

	return (
		<Dialog
			open={open}
			onClose={() => handleClose(false)}
			aria-labelledby="confirm-purchase-title"
			maxWidth="sm"
			fullWidth
			scroll="paper"
		>
			<DialogTitle id="confirm-purchase-title">{title}</DialogTitle>
			<DialogContent
				dividers
				sx={{
					// Prefer dialog scroll over flex-shrinking children (that was clipping item rows).
					maxHeight: 'min(78vh, calc(100dvh - 140px))',
					display: 'block',
					'& > * + *': { mt: 1.5 }
				}}
			>
				{message ? (
					<Typography
						variant="body2"
						color="text.secondary"
					>
						{message}
					</Typography>
				) : null}

				{suspiciousCostItems.length > 0 ? (
					<Alert severity="warning">
						Check unit cost
						{suspiciousCostItems.length === 1 ? '' : 's'} — may be quantity by mistake.{' '}
						{suspiciousCostItems
							.map((item) => {
								const baseline = Number(item.baseline_cost);
								return `${item.name || 'Product'}: ${formatGhs(Number(item.unit_price))} (last ${formatGhs(baseline)})`;
							})
							.join(' · ')}
					</Alert>
				) : null}

				{summary ? (
					<>
						<div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 rounded-md border border-divider p-3">
							<div>
								<Typography variant="caption" color="text.secondary">
									Supplier
								</Typography>
								<Typography variant="body2">{summary.supplier || '—'}</Typography>
							</div>
							<div>
								<Typography variant="caption" color="text.secondary">
									Store
								</Typography>
								<Typography variant="body2">{summary.warehouse || '—'}</Typography>
							</div>
							<div>
								<Typography variant="caption" color="text.secondary">
									Invoice #
								</Typography>
								<Typography variant="body2">{summary.invoice || '—'}</Typography>
							</div>
							<div>
								<Typography variant="caption" color="text.secondary">
									Total items
								</Typography>
								<Typography variant="body2">{summary.totalItems ?? 0}</Typography>
							</div>
						</div>

						<div className="rounded-md border border-divider">
							<div className="px-3 py-2 border-b border-divider">
								<Typography variant="subtitle2" className="font-semibold">
									Items ({items.length})
								</Typography>
							</div>
							<div className="max-h-48 overflow-y-auto divide-y divide-divider">
								{items.length === 0 ? (
									<div className="px-3 py-4">
										<Typography variant="body2" color="text.secondary">
											No items
										</Typography>
									</div>
								) : (
									items.map((item, index) => {
										const qty = Number(item.order_quantity) || 0;
										const price = Number(item.unit_price) || 0;
										const baseline = Number(item.baseline_cost);
										const changed = costChangedFromBaseline(price, baseline);
										const suspicious = costLooksLikeQuantityMistake(price, baseline);
										return (
											<div
												key={String(item.id ?? index)}
												className="flex items-start justify-between gap-3 px-3 py-2.5"
											>
												<div className="min-w-0 flex-1">
													<Typography
														variant="body2"
														sx={{
															overflow: 'hidden',
															textOverflow: 'ellipsis',
															whiteSpace: 'nowrap'
														}}
													>
														{item.name || 'Untitled product'}
													</Typography>
													<Typography
														variant="caption"
														color={suspicious ? 'error' : 'text.secondary'}
														display="block"
													>
														{qty} × {formatGhs(price)}
														{changed
															? ` · was ${formatGhs(baseline)}`
															: ''}
													</Typography>
												</div>
												<Typography variant="body2" className="shrink-0 font-medium">
													{formatGhs(qty * price)}
												</Typography>
											</div>
										);
									})
								)}
							</div>
						</div>

						<div className="rounded-md border border-divider p-3 space-y-1.5">
							<div className="flex justify-between">
								<Typography variant="body2" color="text.secondary">
									Subtotal
								</Typography>
								<Typography variant="body2">{formatGhs(summary.subtotal ?? 0)}</Typography>
							</div>
							<div className="flex justify-between">
								<Typography variant="body2" color="text.secondary">
									Discount
								</Typography>
								<Typography variant="body2">{formatGhs(summary.discount ?? 0)}</Typography>
							</div>
							<Divider className="!my-2" />
							<div className="flex justify-between items-center">
								<Typography variant="subtitle1" className="font-semibold">
									Total
								</Typography>
								<Typography variant="subtitle1" className="font-semibold">
									{formatGhs(orderTotal)}
								</Typography>
							</div>
						</div>
					</>
				) : null}

				<TextField
					fullWidth
					size="small"
					multiline
					minRows={2}
					maxRows={4}
					label="Note"
					placeholder="Optional note"
					value={note}
					onChange={(ev) => {
						if (ev.target.value.length <= 200) onNoteChange(ev.target.value);
					}}
					InputLabelProps={{ shrink: true }}
				/>

				<Typography variant="subtitle2" className="font-semibold">
					Payment (optional)
				</Typography>
				<Box
					sx={{
						display: 'grid',
						gap: 1.5,
						gridTemplateColumns: {
							xs: '1fr',
							sm:
								paymentStatus === PAYMENT_STATUS.UNPAID ||
								paymentStatus === PAYMENT_STATUS.PARTIAL
									? '1fr 1fr'
									: '1fr'
						}
					}}
				>
					<TextField
						select
						fullWidth
						size="small"
						label="Payment status"
						value={paymentStatus}
						onChange={(e) => {
							const next = Number(e.target.value);
							onPaymentStatusChange(next);
							if (next === PAYMENT_STATUS.PAID && !amountPaid) {
								onAmountPaidChange(String(orderTotal.toFixed(2)));
							}
							if (next === PAYMENT_STATUS.UNPAID) {
								onAmountPaidChange('');
								onPaymentReferenceChange('');
							}
						}}
					>
						<MenuItem value={PAYMENT_STATUS.UNPAID}>Unpaid</MenuItem>
						<MenuItem value={PAYMENT_STATUS.PAID}>Paid</MenuItem>
						<MenuItem value={PAYMENT_STATUS.PARTIAL}>Partial</MenuItem>
					</TextField>
					{(paymentStatus === PAYMENT_STATUS.UNPAID ||
						paymentStatus === PAYMENT_STATUS.PARTIAL) && (
						<TextField
							fullWidth
							size="small"
							label="Due date"
							type="date"
							value={dueDate}
							onChange={(e) => {
								const next = e.target.value;
								if (next && next < todayYmd()) {
									onDueDateInvalid?.('Due date cannot be before today');
									return;
								}
								onDueDateChange(next);
							}}
							InputLabelProps={{ shrink: true }}
							inputProps={{ min: todayYmd() }}
						/>
					)}
				</Box>
				{paymentStatus !== PAYMENT_STATUS.UNPAID && (
					<StackFields>
						<TextField
							select
							fullWidth
							size="small"
							label="Method"
							value={paymentType}
							onChange={(e) => onPaymentTypeChange(Number(e.target.value))}
						>
							<MenuItem value={PAYMENT_TYPE.CASH}>Cash</MenuItem>
							<MenuItem value={PAYMENT_TYPE.MOMO}>MoMo</MenuItem>
							<MenuItem value={PAYMENT_TYPE.BANK}>Bank</MenuItem>
							<MenuItem value={PAYMENT_TYPE.OTHER}>Other</MenuItem>
						</TextField>
						<TextField
							fullWidth
							size="small"
							label="Amount paid"
							type="number"
							value={amountPaid}
							placeholder={String(orderTotal.toFixed(2))}
							onChange={(e) => {
								const val = e.target.value;
								if (val === '' || /^\d*\.?\d{0,2}$/.test(val)) {
									onAmountPaidChange(val);
								}
							}}
							InputLabelProps={{ shrink: true }}
						/>
						<TextField
							fullWidth
							size="small"
							label="Payment reference"
							value={paymentReference}
							placeholder="MoMo / transfer ref"
							onChange={(e) => {
								if (e.target.value.length <= 50) onPaymentReferenceChange(e.target.value);
							}}
							InputLabelProps={{ shrink: true }}
						/>
					</StackFields>
				)}
			</DialogContent>
			<DialogActions className="px-4 pb-3">
				<Button onClick={() => handleClose(false)}>{leftText}</Button>
				<Button
					variant="contained"
					color="secondary"
					onClick={() => handleClose(true)}
					autoFocus
				>
					{rightText}
				</Button>
			</DialogActions>
		</Dialog>
	);
}

function StackFields({ children }: { children: React.ReactNode }) {
	return (
		<Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
			{children}
		</Box>
	);
}
