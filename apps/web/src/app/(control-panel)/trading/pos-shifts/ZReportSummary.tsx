'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import { formatCurrency } from '@/app/(control-panel)/reports/reportMappers';
import type { PosShiftZReport } from './PosShiftsApi';

type Tone = 'primary' | 'success' | 'warning' | 'neutral';

function formatWhen(iso?: string | null) {
	if (!iso) return null;
	try {
		return new Date(iso).toLocaleString('en-GB', {
			day: '2-digit',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});
	} catch {
		return iso;
	}
}

function paymentIcon(method: string) {
	const key = method.toLowerCase();
	if (key.includes('cash')) return 'heroicons-outline:banknotes';
	if (key.includes('momo') || key.includes('mobile')) return 'heroicons-outline:device-phone-mobile';
	if (key.includes('card')) return 'heroicons-outline:credit-card';
	if (key.includes('credit')) return 'heroicons-outline:clipboard-document-list';
	return 'heroicons-outline:wallet';
}

function IconBadge({ icon, tone }: { icon: string; tone: Tone }) {
	return (
		<Box
			sx={(theme) => {
				const main = tone === 'neutral' ? theme.palette.text.secondary : theme.palette[tone].main;
				return {
					width: 32,
					height: 32,
					borderRadius: '8px',
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					flexShrink: 0,
					color: tone === 'neutral' ? theme.palette.text.secondary : theme.palette[tone].dark,
					backgroundColor: alpha(main, theme.palette.mode === 'dark' ? 0.24 : 0.12)
				};
			}}
		>
			<FuseSvgIcon size={18}>{icon}</FuseSvgIcon>
		</Box>
	);
}

function DetailRow({
	icon,
	tone,
	label,
	value,
	strong
}: {
	icon: string;
	tone: Tone;
	label: string;
	value: string;
	strong?: boolean;
}) {
	return (
		<Box className="flex items-center gap-3 px-3 py-2">
			<IconBadge icon={icon} tone={tone} />
			<Typography variant="body2" className="min-w-0 flex-1">
				{label}
			</Typography>
			<Typography variant="body2" fontWeight={strong ? 700 : 600} className="shrink-0 text-right">
				{value}
			</Typography>
		</Box>
	);
}

function StatCard({
	icon,
	tone,
	label,
	value
}: {
	icon: string;
	tone: Tone;
	label: string;
	value: string;
}) {
	return (
		<Box
			className="flex min-w-0 flex-col gap-2 rounded-lg p-3"
			sx={(theme) => {
				const main = tone === 'neutral' ? theme.palette.text.secondary : theme.palette[tone].main;
				return {
					border: '1px solid',
					borderColor: alpha(main, 0.28),
					backgroundColor: alpha(main, theme.palette.mode === 'dark' ? 0.16 : 0.08)
				};
			}}
		>
			<Box className="flex items-center gap-2">
				<IconBadge icon={icon} tone={tone} />
				<Typography variant="caption" color="text.secondary" className="leading-tight">
					{label}
				</Typography>
			</Box>
			<Typography variant="body1" fontWeight={700} className="truncate">
				{value}
			</Typography>
		</Box>
	);
}

export default function ZReportSummary({ report }: { report: PosShiftZReport }) {
	const open = report.shift?.status !== 'closed';
	const variance = report.cash_variance;
	const varianceOff = variance != null && Math.abs(Number(variance)) > 0.02;
	const varianceTone: Tone = variance == null ? 'neutral' : varianceOff ? 'warning' : 'success';
	const opened = formatWhen(report.shift?.opened_at);
	const closed = formatWhen(report.shift?.closed_at);
	const openedBy = String(report.shift?.opened_by_name || '').trim();
	const payments = report.payments_by_method || [];

	return (
		<Box className="flex flex-col gap-3">
			<Box className="flex flex-wrap gap-2">
				<Box
					className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5"
					sx={(theme) => ({
						border: '1px solid',
						borderColor: theme.palette.divider,
						backgroundColor: alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.06 : 0.03)
					})}
				>
					<FuseSvgIcon size={16} color="action">
						heroicons-outline:computer-desktop
					</FuseSvgIcon>
					<Typography variant="body2" fontWeight={600}>
						Register {report.shift?.register_code || '—'}
					</Typography>
				</Box>
				<Box
					className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5"
					sx={(theme) => ({
						border: '1px solid',
						borderColor: theme.palette.divider,
						backgroundColor: alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.06 : 0.03)
					})}
				>
					<FuseSvgIcon size={16} color="action">
						heroicons-outline:building-storefront
					</FuseSvgIcon>
					<Typography variant="body2" fontWeight={600}>
						{report.shift?.warehouse_name || 'Store'}
					</Typography>
				</Box>
				{(opened || openedBy) && (
					<Box
						className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5"
						sx={(theme) => ({
							border: '1px solid',
							borderColor: theme.palette.divider,
							backgroundColor: alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.06 : 0.03)
						})}
					>
						<FuseSvgIcon size={16} color="action">
							heroicons-outline:clock
						</FuseSvgIcon>
						<Typography variant="body2" color="text.secondary">
							{[openedBy, opened && `opened ${opened}`, !open && closed && `closed ${closed}`]
								.filter(Boolean)
								.join(' · ')}
						</Typography>
					</Box>
				)}
			</Box>

			<Box
				className="overflow-hidden rounded-lg"
				sx={(theme) => ({
					border: '1px solid',
					borderColor: theme.palette.divider
				})}
			>
				<DetailRow
					icon="heroicons-outline:shopping-bag"
					tone="primary"
					label="Sales"
					value={`${report.sale_count} · ${formatCurrency(report.sales_total)}`}
					strong
				/>
				<DetailRow
					icon="heroicons-outline:banknotes"
					tone="success"
					label="Cash sales"
					value={formatCurrency(report.cash_sales)}
				/>
				<DetailRow
					icon="heroicons-outline:inbox"
					tone="neutral"
					label="Opening float"
					value={formatCurrency(report.opening_float)}
				/>
				<DetailRow
					icon="heroicons-outline:arrow-up-tray"
					tone="warning"
					label="Cash out"
					value={formatCurrency(report.cash_out)}
				/>
			</Box>

			<Box className="grid grid-cols-1 gap-2 sm:grid-cols-3">
				<StatCard
					icon="heroicons-outline:calculator"
					tone="primary"
					label="Expected cash"
					value={formatCurrency(report.expected_cash)}
				/>
				<StatCard
					icon="heroicons-outline:clipboard-document-check"
					tone="neutral"
					label="Counted cash"
					value={report.counted_cash == null ? '—' : formatCurrency(report.counted_cash)}
				/>
				<StatCard
					icon={varianceOff ? 'heroicons-outline:exclamation-triangle' : 'heroicons-outline:scale'}
					tone={varianceTone}
					label="Variance"
					value={variance == null ? '—' : formatCurrency(variance)}
				/>
			</Box>

			{payments.length ? (
				<Box
					className="overflow-hidden rounded-lg"
					sx={(theme) => ({
						border: '1px solid',
						borderColor: theme.palette.divider
					})}
				>
					<Box className="flex items-center gap-2 px-3 pt-2.5 pb-1">
						<FuseSvgIcon size={16} color="action">
							heroicons-outline:queue-list
						</FuseSvgIcon>
						<Typography variant="caption" color="text.secondary" fontWeight={600}>
							Payments
						</Typography>
					</Box>
					{payments.map((p) => (
						<DetailRow
							key={p.method}
							icon={paymentIcon(p.method)}
							tone="neutral"
							label={p.method.replace(/\b\w/g, (c) => c.toUpperCase())}
							value={formatCurrency(p.total)}
						/>
					))}
				</Box>
			) : null}
		</Box>
	);
}
