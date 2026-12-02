import { useState, type ReactNode } from 'react';
import TextField from '@mui/material/TextField';
import Paper from '@mui/material/Paper';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Autocomplete from '@mui/material/Autocomplete';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Tooltip from '@mui/material/Tooltip';
import { alpha } from '@mui/material/styles';
import { Controller, useFormContext } from 'react-hook-form';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import { useCreateLocationMutation, useGetLocationsQuery, type Location } from '../../../../locations/LocationApi';
import toast from 'react-hot-toast';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import { WAREHOUSE_PRINTER_OPTIONS } from '../../../models/WarehouseModel';
import useUser from '@auth/useUser';
import { canManageCustomerSignupCodes, canManageSubscription } from '@auth/permissions';
import Link from '@fuse/core/Link';

const MARKETING_SITE_URL = (
	process.env.NEXT_PUBLIC_MARKETING_SITE_URL || 'https://shopynn.app'
).replace(/\/$/, '');

function storefrontOrderUrl(code: string) {
	const cleaned = String(code || '')
		.trim()
		.toLowerCase();
	if (!cleaned) return '';
	return `${MARKETING_SITE_URL}/s/${cleaned}`;
}

type SectionCardProps = {
	title: string;
	icon: string;
	children: ReactNode;
};

function SectionCard({ title, icon, children }: SectionCardProps) {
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
				className="flex items-center gap-2 px-4 py-3"
				sx={{
					borderBottom: '1px solid',
					borderColor: 'divider',
					bgcolor: (theme) => alpha(theme.palette.background.default, theme.palette.mode === 'dark' ? 0.5 : 0.8)
				}}
			>
				<FuseSvgIcon size={22} color="action">
					{icon}
				</FuseSvgIcon>
				<Typography variant="subtitle1" fontWeight={700}>
					{title}
				</Typography>
			</Box>
			<Box className="p-4 sm:p-6">{children}</Box>
		</Paper>
	);
}

type BasicInfoTabProps = {
	locations?: Location[];
};

const REFERENCE_CODE_MIN_LENGTH = 6;
const REFERENCE_CODE_MAX_LENGTH = 80;

function suggestReferenceCode(warehouseName: string) {
	const base = warehouseName
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48);
	let code = `${base || 'store'}-${Math.random().toString(36).slice(2, 6).toLowerCase()}`;
	while (code.length < REFERENCE_CODE_MIN_LENGTH) {
		code += Math.random().toString(36).slice(2, 3).toLowerCase();
	}
	return code.slice(0, REFERENCE_CODE_MAX_LENGTH);
}

function BasicInfoTab({ locations = [] }: BasicInfoTabProps) {
	const methods = useFormContext();
	const { control, formState, setValue, watch } = methods;
	const { errors } = formState;
	const warehouseName = watch('name');
	const [addLocationOpen, setAddLocationOpen] = useState(false);
	const [newLocationName, setNewLocationName] = useState('');
	const [createLocation, { isLoading: creatingLocation }] = useCreateLocationMutation();
	const { refetch: refetchLocations } = useGetLocationsQuery(null);
	const { data: authUser } = useUser();
	const canCustomerSignupCodes = canManageCustomerSignupCodes(authUser);
	const canUpgrade = canManageSubscription(authUser);

	const textFieldSx = {
		'& .MuiOutlinedInput-root': { borderRadius: 2 }
	};

	const locationOptions = locations.map((l) => (l.name != null ? String(l.name) : '')).filter(Boolean);

	async function handleAddLocation() {
		const name = newLocationName.trim();
		if (!name || creatingLocation) return;
		const existing = locationOptions.find((option) => option.toLowerCase() === name.toLowerCase());
		if (existing) {
			setValue('location', existing, { shouldDirty: true, shouldValidate: true });
			setAddLocationOpen(false);
			return;
		}
		try {
			const created = await createLocation({ name, manager: '', phone: '', address: '', notes: '' }).unwrap();
			if (!created?.id) {
				toast.error('Could not add location.');
				return;
			}
			await refetchLocations();
			setValue('location', name, { shouldDirty: true, shouldValidate: true });
			setAddLocationOpen(false);
			toast.success('Location added');
		} catch (err) {
			const msg =
				(err as { data?: { message?: string } })?.data?.message ||
				(err as Error)?.message ||
				'Could not add location.';
			toast.error(msg);
		}
	}

	return (
		<SectionCard title="Store details" icon="heroicons-outline:building-storefront">
			<Box
				component="div"
				sx={{
					display: 'flex',
					flexDirection: 'column',
					gap: { xs: 2.5, sm: 3 }
				}}
			>
			<Box
				component="div"
				sx={{
					display: 'grid',
					gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
					gap: { xs: 2.5, sm: 3 },
					alignItems: 'start'
				}}
			>
				<Controller
					name="name"
					control={control}
					render={({ field }) => (
						<TextField
							{...field}
							value={field.value ?? ''}
							required
							label="Store name"
							autoFocus
							id="name"
							variant="outlined"
							fullWidth
							sx={textFieldSx}
							error={!!errors.name}
							helperText={errors?.name?.message as string}
						/>
					)}
				/>

				<Controller
					name="manager"
					control={control}
					render={({ field }) => (
						<TextField
							{...field}
							value={field.value ?? ''}
							required
							label="Store manager"
							id="manager"
							variant="outlined"
							fullWidth
							sx={textFieldSx}
							error={!!errors.manager}
							helperText={errors?.manager?.message as string}
						/>
					)}
				/>

				<Controller
					name="phone"
					control={control}
					render={({ field }) => (
						<TextField
							{...field}
							value={field.value ?? ''}
							onChange={(e) => field.onChange(e.target.value.replace(/\D/g, '').slice(0, 10))}
							required
							label="Phone"
							id="phone"
							type="tel"
							variant="outlined"
							fullWidth
							sx={textFieldSx}
							error={!!errors.phone}
							helperText={(errors?.phone?.message as string) || '10 digits'}
							inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 10, autoComplete: 'tel' }}
						/>
					)}
				/>

				<Controller
					name="address"
					control={control}
					render={({ field }) => (
						<TextField
							{...field}
							value={field.value ?? ''}
							required
							label="Address"
							id="address"
							variant="outlined"
							fullWidth
							sx={textFieldSx}
							error={!!errors.address}
							helperText={errors?.address?.message as string}
						/>
					)}
				/>
			</Box>

			<Box
				component="div"
				sx={{
					display: 'grid',
					gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
					gap: { xs: 2.5, sm: 3 },
					alignItems: 'start'
				}}
			>
				<Controller
					name="location"
					control={control}
					render={({ field: { onChange, value, ref } }) => {
						const strValue = typeof value === 'string' ? value : value != null ? String(value) : '';
						return (
							<Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
								<Autocomplete
									fullWidth
									freeSolo
									options={locationOptions}
									value={strValue}
									inputValue={strValue}
									onChange={(_, newValue) => {
										onChange(newValue ?? '');
									}}
									onInputChange={(_, inputValue) => {
										onChange(inputValue);
									}}
									renderInput={(params) => (
										<TextField
											{...params}
											inputRef={ref}
											label="Location (city / town)"
											placeholder="Select or type a location name"
											variant="outlined"
											required
											error={!!errors.location}
											helperText={
												(errors?.location?.message as string) ||
												'Choose from existing locations or type a name'
											}
											sx={{
												...textFieldSx,
												'& .MuiOutlinedInput-root': {
													borderRadius: 2,
													height: 36,
													minHeight: 36,
													py: 0,
													alignItems: 'center'
												},
												'& .MuiAutocomplete-input': {
													padding: '0 4px !important'
												}
											}}
											InputLabelProps={{ shrink: true }}
										/>
									)}
								/>
								<Tooltip title="Add location">
									<IconButton
										aria-label="Add location"
										color="primary"
										onClick={() => {
											setNewLocationName('');
											setAddLocationOpen(true);
										}}
										sx={{
											mt: 0,
											height: 36,
											width: 36,
											border: '1px solid',
											borderColor: 'divider',
											borderRadius: 2
										}}
									>
										<FuseSvgIcon>heroicons-outline:plus</FuseSvgIcon>
									</IconButton>
								</Tooltip>
							</Box>
						);
					}}
				/>

				<Controller
					name="printer_type"
					control={control}
					render={({ field }) => (
						<FormControl
							fullWidth
							sx={{
								...textFieldSx,
								'& .MuiOutlinedInput-root': {
									borderRadius: 2,
									height: 36,
									minHeight: 36
								}
							}}
							error={!!errors.printer_type}
						>
							<InputLabel id="printer_type-label">Label / receipt printer</InputLabel>
							<Select
								{...field}
								labelId="printer_type-label"
								id="printer_type"
								label="Label / receipt printer"
								value={field.value ?? 'any'}
							>
								{WAREHOUSE_PRINTER_OPTIONS.map((opt) => (
									<MenuItem key={opt.value} value={opt.value}>
										{opt.label}
									</MenuItem>
								))}
							</Select>
							<Typography variant="caption" color="text.secondary" className="mt-1 px-1">
								Self-serve thermal is free. If you requested assisted go-live or printer setup,
								pay Shopynn first (never cash to an agent).
							</Typography>
						</FormControl>
					)}
				/>
			</Box>

			{canCustomerSignupCodes ? (
				<Controller
					name="reference_code"
					control={control}
					render={({ field }) => (
						<Box>
							<TextField
								{...field}
								value={field.value ?? ''}
								onChange={(e) => field.onChange(String(e.target.value).toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
								label="Customer signup code"
								id="reference_code"
								variant="outlined"
								fullWidth
								sx={textFieldSx}
								placeholder="e.g. main-store-a1b2"
								inputProps={{ style: { textTransform: 'lowercase' } }}
								error={!!errors.reference_code}
								helperText={
									(errors?.reference_code?.message as string) ||
									'Customers enter this when signing up (6–80 characters). Also used for your WhatsApp order link. Leave blank to auto-generate on create.'
								}
								InputProps={{
									endAdornment: (
										<InputAdornment position="end">
											<Tooltip title="Generate code">
												<IconButton
													size="small"
													onClick={() =>
														setValue('reference_code', suggestReferenceCode(String(warehouseName ?? '')), {
															shouldDirty: true,
															shouldValidate: true
														})
													}
													edge="end"
												>
													<FuseSvgIcon size={18}>heroicons-outline:arrow-path</FuseSvgIcon>
												</IconButton>
											</Tooltip>
											<Tooltip title="Copy code">
												<IconButton
													size="small"
													onClick={() => {
														const code = String(field.value ?? '').trim();
														if (code) navigator.clipboard?.writeText(code);
													}}
													edge="end"
												>
													<FuseSvgIcon size={18}>heroicons-outline:clipboard-document</FuseSvgIcon>
												</IconButton>
											</Tooltip>
										</InputAdornment>
									)
								}}
							/>
							{String(field.value ?? '').trim() ? (
								<Box sx={{ mt: 1.5, display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
									<Typography
										variant="caption"
										color="text.secondary"
										sx={{ width: '100%', wordBreak: 'break-all' }}
									>
										{storefrontOrderUrl(String(field.value))}
									</Typography>
									<Button
										size="small"
										variant="contained"
										color="success"
										startIcon={<FuseSvgIcon size={16}>heroicons-outline:chat-bubble-left-right</FuseSvgIcon>}
										onClick={() => {
											const url = storefrontOrderUrl(String(field.value));
											const name = String(warehouseName || 'our store').trim() || 'our store';
											const text = `Order from ${name} on Shopynn:\n${url}`;
											window.open(
												`https://wa.me/?text=${encodeURIComponent(text)}`,
												'_blank',
												'noopener,noreferrer'
											);
										}}
									>
										Share on WhatsApp
									</Button>
									<Button
										size="small"
										variant="outlined"
										startIcon={<FuseSvgIcon size={16}>heroicons-outline:link</FuseSvgIcon>}
										onClick={() => {
											const url = storefrontOrderUrl(String(field.value));
											if (url) navigator.clipboard?.writeText(url);
										}}
									>
										Copy order link
									</Button>
								</Box>
							) : null}
						</Box>
					)}
				/>
			) : (
				<Alert severity="info" variant="outlined">
					<Typography variant="subtitle2" className="font-semibold">
						Scale: Customer signup codes
					</Typography>
					<Typography variant="body2" color="text.secondary" className="mt-1">
						Per-store signup codes for customer accounts are included on the Scale plan (customer online ordering).
					</Typography>
					{canUpgrade ? (
						<Button component={Link} href="/apps/profile" variant="contained" color="primary" size="small" className="mt-3">
							View Scale plan
						</Button>
					) : (
						<Typography variant="caption" color="text.secondary" className="mt-2 block">
							Ask your account owner to upgrade to Scale.
						</Typography>
					)}
				</Alert>
			)}

			<Controller
				name="minimum_order_amount"
				control={control}
				render={({ field }) => (
					<TextField
						{...field}
						value={field.value ?? 0}
						onChange={(e) => {
							const raw = e.target.value;
							if (raw === '' || raw === '.') {
								field.onChange(0);
								return;
							}
							const n = Number(raw);
							field.onChange(Number.isFinite(n) && n >= 0 ? n : 0);
						}}
						label="Minimum order amount (GHS)"
						id="minimum_order_amount"
						type="number"
						inputProps={{ min: 0, step: 0.01 }}
						variant="outlined"
						fullWidth
						sx={textFieldSx}
						error={!!errors.minimum_order_amount}
						helperText={
							(errors?.minimum_order_amount?.message as string) ||
							'Reject customer checkout when order total is below this amount. Use 0 for no minimum.'
						}
					/>
				)}
			/>

			<Controller
				name="notes"
				control={control}
				render={({ field }) => (
					<TextField
						{...field}
						value={field.value ?? ''}
						id="notes"
						label="Notes"
						type="text"
						multiline
						minRows={4}
						variant="outlined"
						fullWidth
						sx={textFieldSx}
						placeholder="Optional description or internal remarks"
					/>
				)}
			/>
			</Box>
			<Dialog open={addLocationOpen} onClose={() => !creatingLocation && setAddLocationOpen(false)} fullWidth maxWidth="xs">
				<DialogTitle>New location</DialogTitle>
				<DialogContent>
					<TextField
						autoFocus
						margin="dense"
						label="Location name"
						fullWidth
						value={newLocationName}
						onChange={(e) => setNewLocationName(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === 'Enter') {
								e.preventDefault();
								void handleAddLocation();
							}
						}}
						placeholder="City or town"
					/>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setAddLocationOpen(false)} disabled={creatingLocation}>
						Cancel
					</Button>
					<Button
						variant="contained"
						onClick={() => void handleAddLocation()}
						disabled={!newLocationName.trim() || creatingLocation}
					>
						Add
					</Button>
				</DialogActions>
			</Dialog>
		</SectionCard>
	);
}

export default BasicInfoTab;
