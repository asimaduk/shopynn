'use client';

import { useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PermissionGate from '@auth/PermissionGate';
import FeatureUnavailable from '../../../parity/FeatureUnavailable';
import { useLazyGetDataBackupQuery, useLazyRunDataExportQuery } from '../../../parity/ParityApi';

type ExportRow = {
	name?: string;
	sku?: string;
	unit?: string;
	unit_price?: string | number;
	alt_price?: string | number;
	actual_cost?: string | number;
	inventory?: string | number;
	reorder_quantity?: string | number;
};

const COLUMNS: { key: keyof ExportRow; label: string }[] = [
	{ key: 'name', label: 'Name' },
	{ key: 'sku', label: 'SKU' },
	{ key: 'unit', label: 'Unit' },
	{ key: 'unit_price', label: 'Unit price' },
	{ key: 'alt_price', label: 'Alt price' },
	{ key: 'actual_cost', label: 'Cost' },
	{ key: 'inventory', label: 'Stock' },
	{ key: 'reorder_quantity', label: 'Reorder qty' }
];

const INCLUDED = [
	'Product name & SKU',
	'Unit & prices (unit, alt, cost)',
	'Stock on hand',
	'Reorder levels'
];

function csvEscape(value: unknown): string {
	const s = value == null ? '' : String(value);
	if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
	return s;
}

/** Strip pg-style trailing zeros (18.000 → 18) while keeping real fractions. */
function csvQty(value: unknown): string {
	if (value == null || value === '') return '';
	const n = Number(value);
	if (!Number.isFinite(n)) return String(value);
	return String(parseFloat(n.toFixed(3)));
}

function csvMoney(value: unknown): string {
	if (value == null || value === '') return '';
	const n = Number(value);
	if (!Number.isFinite(n)) return String(value);
	return n.toFixed(2);
}

function productsToCsv(rows: ExportRow[]): string {
	const lines = [COLUMNS.map((c) => c.label).join(',')];
	for (const row of rows) {
		lines.push(
			COLUMNS.map((c) => {
				const raw = row[c.key];
				if (c.key === 'reorder_quantity' || c.key === 'inventory') return csvEscape(csvQty(raw));
				if (c.key === 'unit_price' || c.key === 'alt_price' || c.key === 'actual_cost') {
					return csvEscape(csvMoney(raw));
				}
				return csvEscape(raw);
			}).join(',')
		);
	}
	return lines.join('\n');
}

function unwrapProductRows(payload: unknown): ExportRow[] {
	if (Array.isArray(payload)) return payload as ExportRow[];
	if (payload && typeof payload === 'object') {
		const obj = payload as Record<string, unknown>;
		if (Array.isArray(obj.data)) return obj.data as ExportRow[];
		if (Array.isArray(obj.products)) return obj.products as ExportRow[];
		if (obj.data && typeof obj.data === 'object' && Array.isArray((obj.data as { items?: unknown }).items)) {
			return (obj.data as { items: ExportRow[] }).items;
		}
	}
	return [];
}

function downloadBlob(filename: string, blob: Blob) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	a.click();
	window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function crc32(bytes: Uint8Array): number {
	let crc = 0xffffffff;
	for (let i = 0; i < bytes.length; i += 1) {
		crc ^= bytes[i];
		for (let bit = 0; bit < 8; bit += 1) {
			crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
		}
	}
	return (crc ^ 0xffffffff) >>> 0;
}

/** One zip, stored (uncompressed). Browsers keep only the first of several downloads from a single click. */
function zipStored(files: { name: string; text: string }[]): Blob {
	const enc = new TextEncoder();
	const now = new Date();
	const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
	const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
	const parts: Uint8Array[] = [];
	const centrals: Uint8Array[] = [];
	let offset = 0;

	for (const file of files) {
		const nameBytes = enc.encode(file.name);
		const data = enc.encode(file.text);
		const crc = crc32(data);
		const local = new Uint8Array(30 + nameBytes.length);
		const view = new DataView(local.buffer);
		view.setUint32(0, 0x04034b50, true);
		view.setUint16(4, 20, true);
		view.setUint16(8, 0, true);
		view.setUint16(10, time, true);
		view.setUint16(12, date, true);
		view.setUint32(14, crc, true);
		view.setUint32(18, data.length, true);
		view.setUint32(22, data.length, true);
		view.setUint16(26, nameBytes.length, true);
		local.set(nameBytes, 30);

		const central = new Uint8Array(46 + nameBytes.length);
		const centralView = new DataView(central.buffer);
		centralView.setUint32(0, 0x02014b50, true);
		centralView.setUint16(4, 20, true);
		centralView.setUint16(6, 20, true);
		centralView.setUint16(10, 0, true);
		centralView.setUint16(12, time, true);
		centralView.setUint16(14, date, true);
		centralView.setUint32(16, crc, true);
		centralView.setUint32(20, data.length, true);
		centralView.setUint32(24, data.length, true);
		centralView.setUint16(28, nameBytes.length, true);
		centralView.setUint32(42, offset, true);
		central.set(nameBytes, 46);

		parts.push(local, data);
		centrals.push(central);
		offset += local.length + data.length;
	}

	const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
	const end = new Uint8Array(22);
	const endView = new DataView(end.buffer);
	endView.setUint32(0, 0x06054b50, true);
	endView.setUint16(8, files.length, true);
	endView.setUint16(10, files.length, true);
	endView.setUint32(12, centralSize, true);
	endView.setUint32(16, offset, true);

	return new Blob([...parts, ...centrals, end], { type: 'application/zip' });
}

function backupLabel(filename: string): string {
	return filename.replace(/_\d{4}-\d{2}-\d{2}\.json$/i, '').replace(/\.json$/i, '') || filename;
}

function downloadCsv(filename: string, csv: string) {
	downloadBlob(filename, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
}

type SectionCardProps = {
	title: string;
	subtitle?: string;
	icon: string;
	children: ReactNode;
};

function SectionCard({ title, subtitle, icon, children }: SectionCardProps) {
	return (
		<Paper
			elevation={0}
			variant="outlined"
			sx={{
				borderRadius: 3,
				overflow: 'hidden',
				borderColor: 'divider'
			}}
		>
			<Box
				className="flex items-start gap-2.5 px-4 py-3 sm:px-5"
				sx={{
					borderBottom: '1px solid',
					borderColor: 'divider',
					bgcolor: (theme) =>
						alpha(theme.palette.background.default, theme.palette.mode === 'dark' ? 0.5 : 0.85)
				}}
			>
				<Box
					className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
					sx={{ bgcolor: (theme) => alpha(theme.palette.primary.main, 0.1) }}
				>
					<FuseSvgIcon size={20} color="primary">
						{icon}
					</FuseSvgIcon>
				</Box>
				<Box className="min-w-0">
					<Typography variant="subtitle1" fontWeight={700}>
						{title}
					</Typography>
					{subtitle ? (
						<Typography variant="body2" color="text.secondary" className="mt-0.5">
							{subtitle}
						</Typography>
					) : null}
				</Box>
			</Box>
			<Box className="p-4 sm:p-5">{children}</Box>
		</Paper>
	);
}

export default function DataExportPage() {
	const [fetchExport, { isFetching }] = useLazyRunDataExportQuery();
	const [fetchBackup, { isFetching: backupFetching }] = useLazyGetDataBackupQuery();
	const [lastCount, setLastCount] = useState<number | null>(null);
	const [backupFileCount, setBackupFileCount] = useState<number | null>(null);
	const [status, setStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
	const [backupStatus, setBackupStatus] = useState<{
		type: 'success' | 'error' | 'info';
		text: string;
	} | null>(null);

	const handleFullBackup = async () => {
		setBackupStatus(null);
		try {
			const result = await fetchBackup().unwrap();
			const files = Array.isArray(result?.files) ? result.files : [];
			if (!files.length) {
				setBackupStatus({ type: 'info', text: 'No backup files were returned.' });
				return;
			}
			const stamp = new Date().toISOString().slice(0, 10);
			const packed = files.map((file, index) => ({
				name: file.filename || `backup-${index + 1}.json`,
				text: file.content ?? ''
			}));
			downloadBlob(`shopynn-backup-${stamp}.zip`, zipStored(packed));
			const labels = packed.map((file) => backupLabel(file.name));
			setBackupFileCount(packed.length);
			setBackupStatus({
				type: 'success',
				text: `Downloaded shopynn-backup-${stamp}.zip with ${packed.length} file${packed.length === 1 ? '' : 's'}: ${labels.join(', ')}.`
			});
		} catch (e: unknown) {
			const err = e as { data?: { message?: string }; message?: string };
			setBackupStatus({
				type: 'error',
				text:
					err?.data?.message ||
					err?.message ||
					'Could not download backup. Check permissions and connection.'
			});
		}
	};

	const handleExport = async () => {
		setStatus(null);
		try {
			const result = await fetchExport().unwrap();
			const rows = unwrapProductRows(result);
			if (!rows.length) {
				setLastCount(0);
				setStatus({
					type: 'info',
					text: 'No products to export yet. Add products in Inventory first.'
				});
				return;
			}
			const stamp = new Date().toISOString().slice(0, 10);
			downloadCsv(`shopynn-products-${stamp}.csv`, productsToCsv(rows));
			setLastCount(rows.length);
			setStatus({
				type: 'success',
				text: `Downloaded CSV with ${rows.length} product${rows.length === 1 ? '' : 's'}.`
			});
		} catch (e: unknown) {
			const err = e as { data?: { message?: string }; message?: string };
			setStatus({
				type: 'error',
				text: err?.data?.message || err?.message || 'Could not export products. Check your connection and permissions.'
			});
		}
	};

	return (
		<PermissionGate
			featureFlag="dataExportBackup"
			requiredPermissions={['data_export.view', 'data_export.run']}
			fallback={
				<FeatureUnavailable
					title="Export products"
					message="Feature is disabled or you do not have access."
				/>
			}
		>
			<Box className="flex flex-col gap-4">
				<Typography variant="body2" color="text.secondary" className="max-w-2xl">
					Download your live product catalog as a spreadsheet you can open in Excel or Google Sheets.
				</Typography>

				<SectionCard
					title="Product catalog CSV"
					subtitle="Exports every product for this business — name, SKU, unit, prices, cost, stock, and reorder levels."
					icon="heroicons-outline:table-cells"
				>
					<Box className="flex flex-wrap gap-1.5 mb-4">
						{INCLUDED.map((label) => (
							<Chip
								key={label}
								size="small"
								label={label}
								variant="outlined"
								sx={{ borderRadius: 2 }}
							/>
						))}
					</Box>

					<Box className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<Box>
							{lastCount != null ? (
								<Typography variant="body2" color="text.secondary">
									Last export: <strong>{lastCount}</strong> product{lastCount === 1 ? '' : 's'}
								</Typography>
							) : (
								<Typography variant="body2" color="text.secondary">
									File downloads to your computer when ready.
								</Typography>
							)}
						</Box>
						<Button
							variant="contained"
							color="primary"
							size="large"
							disabled={isFetching}
							onClick={handleExport}
							startIcon={
								<FuseSvgIcon size={20}>
									{isFetching ? 'heroicons-outline:arrow-path' : 'heroicons-outline:arrow-down-tray'}
								</FuseSvgIcon>
							}
							sx={{ minWidth: 160, borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
						>
							{isFetching ? 'Preparing…' : 'Export CSV'}
						</Button>
					</Box>

					{status ? (
						<Alert severity={status.type} className="mt-4" sx={{ borderRadius: 2 }}>
							{status.text}
						</Alert>
					) : null}
				</SectionCard>

				<SectionCard
					title="Full data backup"
					subtitle="JSON exports for products, customers, suppliers, stock levels, and a manifest — for your records or migration planning."
					icon="heroicons-outline:archive-box-arrow-down"
				>
					<Typography variant="body2" color="text.secondary" className="mb-4">
						Downloads one zip: products, customers, suppliers, stock levels, and a manifest. Import /
						restore back into Shopynn is not supported yet.
					</Typography>
					<Box className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<Box>
							{backupFileCount != null ? (
								<Typography variant="body2" color="text.secondary">
									Last backup: <strong>{backupFileCount}</strong> file
									{backupFileCount === 1 ? '' : 's'}
								</Typography>
							) : (
								<Typography variant="body2" color="text.secondary">
									Requires data export permission on your plan.
								</Typography>
							)}
						</Box>
						<Button
							variant="contained"
							color="secondary"
							size="large"
							disabled={backupFetching}
							onClick={handleFullBackup}
							startIcon={
								<FuseSvgIcon size={20}>
									{backupFetching
										? 'heroicons-outline:arrow-path'
										: 'heroicons-outline:archive-box-arrow-down'}
								</FuseSvgIcon>
							}
							sx={{ minWidth: 200, borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
						>
							{backupFetching ? 'Preparing…' : 'Download full backup'}
						</Button>
					</Box>
					{backupStatus ? (
						<Alert severity={backupStatus.type} className="mt-4" sx={{ borderRadius: 2 }}>
							{backupStatus.text}
						</Alert>
					) : null}
				</SectionCard>

				<Paper
					elevation={0}
					variant="outlined"
					className="flex items-start gap-2.5 p-3.5"
					sx={{ borderRadius: 2.5, borderColor: 'divider', bgcolor: 'background.default' }}
				>
					<FuseSvgIcon size={18} color="disabled" className="mt-0.5 shrink-0">
						heroicons-outline:information-circle
					</FuseSvgIcon>
					<Typography variant="body2" color="text.secondary">
						CSV export is products only. Full backup adds people and stock snapshots. Restoring a backup into
						Shopynn is not supported.
					</Typography>
				</Paper>
			</Box>
		</PermissionGate>
	);
}
