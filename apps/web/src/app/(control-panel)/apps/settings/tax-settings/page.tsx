'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import Paper from '@mui/material/Paper';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import toast from 'react-hot-toast';
import PermissionGate from '@auth/PermissionGate';
import useUser from '@auth/useUser';
import { hasPermissionCodes } from '@auth/permissions';
import FeatureUnavailable from '../../../parity/FeatureUnavailable';
import { useGetTaxSettingsQuery, useUpdateTaxSettingsMutation } from '../TaxSettingsApi';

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
			sx={{ borderRadius: 3, overflow: 'hidden', borderColor: 'divider' }}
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
				<FuseSvgIcon size={20} color="primary">
					{icon}
				</FuseSvgIcon>
				<Box>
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

export default function TaxSettingsPage() {
	const { data: user } = useUser();
	const canUpdate = hasPermissionCodes(user, 'receipt_settings.update');
	const { data, isLoading } = useGetTaxSettingsQuery();
	const [updateTax, { isLoading: saving }] = useUpdateTaxSettingsMutation();

	const [enabled, setEnabled] = useState(false);
	const [pricesIncludeTax, setPricesIncludeTax] = useState(true);
	const [vatRate, setVatRate] = useState('15');
	const [nhilRate, setNhilRate] = useState('2.5');
	const [getfundRate, setGetfundRate] = useState('2.5');
	const [dirty, setDirty] = useState(false);

	useEffect(() => {
		if (!data) return;
		setEnabled(Boolean(data.enabled));
		setPricesIncludeTax(data.prices_include_tax !== false);
		setVatRate(String(data.vat_rate ?? 15));
		setNhilRate(String(data.nhil_rate ?? 2.5));
		setGetfundRate(String(data.getfund_rate ?? 2.5));
		setDirty(false);
	}, [data]);

	const markDirty = () => setDirty(true);

	const onSave = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			await updateTax({
				enabled,
				prices_include_tax: pricesIncludeTax,
				vat_rate: Number(vatRate),
				nhil_rate: Number(nhilRate),
				getfund_rate: Number(getfundRate)
			}).unwrap();
			toast.success('Tax settings saved.');
			setDirty(false);
		} catch (err: unknown) {
			const message =
				(err as { data?: { message?: string } })?.data?.message || 'Could not save tax settings.';
			toast.error(message);
		}
	};

	return (
		<PermissionGate
			requiredPermissions={['settings.view', 'receipt_settings.view']}
			fallback={
				<FeatureUnavailable title="Tax settings" message="You do not have access to tax settings." />
			}
		>
			<Box component="form" onSubmit={onSave} className="flex max-w-3xl flex-col gap-6">
				<Box>
					<Typography className="text-xl font-semibold">Tax settings</Typography>
					<Typography color="text.secondary" className="mt-1">
						Ghana-style VAT, NHIL, and GETFund on POS sales. Product prices can include or exclude
						tax.
					</Typography>
				</Box>

				<SectionCard
					title="Sales tax"
					subtitle="Applies to taxable products on new sales when enabled."
					icon="heroicons-outline:receipt-percent"
				>
					<FormControlLabel
						control={
							<Switch
								checked={enabled}
								onChange={(e) => {
									setEnabled(e.target.checked);
									markDirty();
								}}
								disabled={isLoading || saving}
							/>
						}
						label="Enable tax on sales"
					/>
					<FormControlLabel
						className="mt-2 block"
						control={
							<Switch
								checked={pricesIncludeTax}
								onChange={(e) => {
									setPricesIncludeTax(e.target.checked);
									markDirty();
								}}
								disabled={isLoading || saving || !enabled}
							/>
						}
						label="Shelf prices include tax"
					/>

					<Box className="mt-4 grid gap-4 sm:grid-cols-3">
						<TextField
							label="VAT rate (%)"
							type="number"
							inputProps={{ min: 0, max: 100, step: '0.01' }}
							value={vatRate}
							disabled={isLoading || saving || !enabled}
							onChange={(e) => {
								setVatRate(e.target.value);
								markDirty();
							}}
							fullWidth
						/>
						<TextField
							label="NHIL rate (%)"
							type="number"
							inputProps={{ min: 0, max: 100, step: '0.01' }}
							value={nhilRate}
							disabled={isLoading || saving || !enabled}
							onChange={(e) => {
								setNhilRate(e.target.value);
								markDirty();
							}}
							fullWidth
						/>
						<TextField
							label="GETFund rate (%)"
							type="number"
							inputProps={{ min: 0, max: 100, step: '0.01' }}
							value={getfundRate}
							disabled={isLoading || saving || !enabled}
							onChange={(e) => {
								setGetfundRate(e.target.value);
								markDirty();
							}}
							fullWidth
						/>
					</Box>

					{enabled ? (
						<Alert severity="info" className="mt-4" sx={{ borderRadius: 2 }}>
							Mark individual products as non-taxable in Inventory when needed. Tax lines appear on
							receipts when configured.
						</Alert>
					) : null}
				</SectionCard>

				{!canUpdate ? (
					<Alert severity="warning" sx={{ borderRadius: 2 }}>
						You can view tax settings but need receipt settings permission to save changes.
					</Alert>
				) : null}

				<Box className="flex justify-end">
					<Button
						type="submit"
						variant="contained"
						disabled={isLoading || saving || !dirty || !canUpdate}
						startIcon={<FuseSvgIcon size={18}>heroicons-outline:check</FuseSvgIcon>}
					>
						{saving ? 'Saving…' : 'Save tax settings'}
					</Button>
				</Box>
			</Box>
		</PermissionGate>
	);
}