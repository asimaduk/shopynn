'use client';

import { type ReactNode, useEffect, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Switch from '@mui/material/Switch';
import FormControlLabel from '@mui/material/FormControlLabel';
import Alert from '@mui/material/Alert';
import Table from '@mui/material/Table';
import Link from '@mui/material/Link';
import TableHead from '@mui/material/TableHead';
import TableBody from '@mui/material/TableBody';
import TableRow from '@mui/material/TableRow';
import TableCell from '@mui/material/TableCell';
import { alpha } from '@mui/material/styles';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import toast from 'react-hot-toast';
import {
	useGetTenantDirectoryDetailQuery,
	useSendAdminTenantEmailOtpMutation,
	useSendAdminTenantPhoneOtpMutation,
	useUpdateAdminCompanyInfoMutation,
	useUpdateTenantVasAccessMutation,
	useVerifyAdminTenantEmailOtpMutation,
	useVerifyAdminTenantPhoneOtpMutation,
	type TenantDirectoryDetail,
	type VasServiceOption,
	type VasTenantAccess
} from './TenantsDirectoryApi';
import { formatDate, formatDateShort } from '../merchants/merchantFormatters';
import { formatGhsCurrency } from '../dashboards/analytics/daily-sales/formatGhsCurrency';
import AdminTenantSettlementsPanel from './AdminTenantSettlementsPanel';
import { useGetPlatformVasAccessQuery } from '../billing/SubscriptionApi';

type TenantDirectoryDetailDialogProps = {
	open: boolean;
	onClose: () => void;
	tenantId: string | null;
};

type SubscriptionStatusColor = 'success' | 'error' | 'warning' | 'default' | 'info';

function statusColor(status: string | null | undefined): SubscriptionStatusColor {
	const value = String(status || '').trim().toLowerCase();
	if (value === 'active' || value === 'success' || value === 'paid') return 'success';
	if (value === 'expired' || value === 'cancelled' || value === 'canceled' || value === 'failed') return 'error';
	if (value === 'past_due' || value === 'pending' || value === 'trial' || value === 'trialing') return 'warning';
	return 'default';
}

function statusLabel(status: string | null | undefined) {
	const value = String(status || '').trim();
	if (!value) return 'No plan';
	return value.charAt(0).toUpperCase() + value.slice(1);
}

function initials(name: string) {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return 'S';
	return parts
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase() || '')
		.join('');
}

function Fact({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
	return (
		<Box className="flex items-start gap-2.5">
			<Box
				className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg"
				sx={(theme) => ({ bgcolor: alpha(theme.palette.text.primary, 0.06) })}
			>
				<FuseSvgIcon size={16} color="action">
					{icon}
				</FuseSvgIcon>
			</Box>
			<Box className="min-w-0">
				<Typography variant="caption" color="text.secondary" className="block">
					{label}
				</Typography>
				<Typography variant="body2" fontWeight={600} className="break-words">
					{children}
				</Typography>
			</Box>
		</Box>
	);
}

function emailKey(value: string) {
	return value.trim().toLowerCase();
}

function phoneKey(value: string) {
	let digits = value.replace(/\D/g, '');
	if (digits.startsWith('0') && digits.length === 10) digits = `233${digits.slice(1)}`;
	if (digits.length === 9) digits = `233${digits}`;
	return digits;
}

function mutationMessage(err: unknown, fallback: string) {
	const message = (err as { data?: { message?: string } })?.data?.message;
	return message || fallback;
}

function StatTile({ label, value }: { label: string; value: number }) {
	return (
		<Box className="rounded-xl border border-divider px-3 py-2.5">
			<Typography variant="caption" color="text.secondary">
				{label}
			</Typography>
			<Typography variant="h6" fontWeight={700} lineHeight={1.25}>
				{value}
			</Typography>
		</Box>
	);
}

export default function TenantDirectoryDetailDialog({
	open,
	onClose,
	tenantId
}: TenantDirectoryDetailDialogProps) {
	const { data, isFetching, isError, refetch } = useGetTenantDirectoryDetailQuery(tenantId!, {
		skip: !open || !tenantId
	});
	const { data: platformVas } = useGetPlatformVasAccessQuery(undefined, { skip: !open });
	const platformVasEnabled = platformVas?.enabled !== false;
	const [updateCompanyInfo, { isLoading: saving }] = useUpdateAdminCompanyInfoMutation();
	const [updateTenantVasAccess, { isLoading: savingVas }] = useUpdateTenantVasAccessMutation();
	const [sendEmailOtp, { isLoading: sendingEmailOtp }] = useSendAdminTenantEmailOtpMutation();
	const [verifyEmailOtp, { isLoading: verifyingEmailOtp }] = useVerifyAdminTenantEmailOtpMutation();
	const [sendPhoneOtp, { isLoading: sendingPhoneOtp }] = useSendAdminTenantPhoneOtpMutation();
	const [verifyPhoneOtp, { isLoading: verifyingPhoneOtp }] = useVerifyAdminTenantPhoneOtpMutation();

	const [editing, setEditing] = useState(false);
	const [vasEnabled, setVasEnabled] = useState(false);
	const [vasServices, setVasServices] = useState<Record<string, boolean>>({});
	const [name, setName] = useState('');
	const [organization, setOrganization] = useState('');
	const [phone, setPhone] = useState('');
	const [email, setEmail] = useState('');
	const [address, setAddress] = useState('');
	const [website, setWebsite] = useState('');
	const [emailCode, setEmailCode] = useState('');
	const [phoneCode, setPhoneCode] = useState('');
	const [emailToken, setEmailToken] = useState('');
	const [phoneToken, setPhoneToken] = useState('');
	const [emailCodeSent, setEmailCodeSent] = useState(false);
	const [phoneCodeSent, setPhoneCodeSent] = useState(false);

	const tenant = data?.tenant as TenantDirectoryDetail['tenant'] | undefined;
	const subscription = data?.subscription ?? null;
	const payments = data?.recentPayments ?? [];
	const serving = data?.serving_merchant;
	const vasOptions: VasServiceOption[] = data?.vas_service_options ?? [];

	useEffect(() => {
		if (!open) {
			setEditing(false);
			return;
		}
		if (!tenant) return;
		setName(String(tenant.name ?? ''));
		setOrganization(String(tenant.organization ?? ''));
		setPhone(String(tenant.phone ?? ''));
		setEmail(String(tenant.email ?? ''));
		setAddress(String(tenant.address ?? ''));
		setWebsite(String(tenant.website ?? ''));
		setEmailCode('');
		setPhoneCode('');
		setEmailToken('');
		setPhoneToken('');
		setEmailCodeSent(false);
		setPhoneCodeSent(false);
		const vas = (tenant.settings?.vas || {}) as Partial<VasTenantAccess>;
		setVasEnabled(Boolean(vas.enabled));
		const nextServices: Record<string, boolean> = {};
		const options = data?.vas_service_options ?? [];
		for (const opt of options) {
			nextServices[opt.code] = vas.services?.[opt.code] !== false;
		}
		setVasServices(nextServices);
	}, [open, tenant, data?.vas_service_options]);

	const resetForm = () => {
		if (!tenant) return;
		setName(String(tenant.name ?? ''));
		setOrganization(String(tenant.organization ?? ''));
		setPhone(String(tenant.phone ?? ''));
		setEmail(String(tenant.email ?? ''));
		setAddress(String(tenant.address ?? ''));
		setWebsite(String(tenant.website ?? ''));
		setEmailCode('');
		setPhoneCode('');
		setEmailToken('');
		setPhoneToken('');
		setEmailCodeSent(false);
		setPhoneCodeSent(false);
		setEditing(false);
	};

	const requestEmailCode = async () => {
		if (!tenantId) return;
		try {
			await sendEmailOtp({ tenantId, email: email.trim() }).unwrap();
			setEmailCodeSent(true);
			setEmailToken('');
			setEmailCode('');
			toast.success('Code sent to the new email.');
		} catch (err: unknown) {
			toast.error(mutationMessage(err, 'Could not send the email code.'));
		}
	};

	const confirmEmailCode = async () => {
		if (!tenantId) return;
		try {
			const result = await verifyEmailOtp({ tenantId, email: email.trim(), otp: emailCode }).unwrap();
			setEmailToken(result.verification_token);
			toast.success('Email verified.');
		} catch (err: unknown) {
			toast.error(mutationMessage(err, 'Could not verify the email code.'));
		}
	};

	const requestPhoneCode = async () => {
		if (!tenantId) return;
		try {
			await sendPhoneOtp({ tenantId, phone: phone.trim() }).unwrap();
			setPhoneCodeSent(true);
			setPhoneToken('');
			setPhoneCode('');
			toast.success('Code sent to the new phone number.');
		} catch (err: unknown) {
			toast.error(mutationMessage(err, 'Could not send the phone code.'));
		}
	};

	const confirmPhoneCode = async () => {
		if (!tenantId) return;
		try {
			const result = await verifyPhoneOtp({ tenantId, phone: phone.trim(), otp: phoneCode }).unwrap();
			setPhoneToken(result.verification_token);
			toast.success('Phone number verified.');
		} catch (err: unknown) {
			toast.error(mutationMessage(err, 'Could not verify the phone code.'));
		}
	};

	const handleSaveVasAccess = async () => {
		if (!tenantId) return;
		try {
			await updateTenantVasAccess({
				tenantId,
				enabled: vasEnabled,
				services: vasServices
			}).unwrap();
			toast.success(
				vasEnabled
					? 'Quick Vend enabled for this shop.'
					: 'Quick Vend disabled for this shop.'
			);
			refetch();
		} catch (err: unknown) {
			toast.error(mutationMessage(err, 'Could not update VAS access.'));
		}
	};

	const handleSaveCompanyInfo = async () => {
		if (!tenantId) return;
		const trimmedName = name.trim();
		if (!trimmedName) {
			toast.error('Company name is required.');
			return;
		}
		const emailChanged = emailKey(email) !== emailKey(String(tenant?.email ?? ''));
		const phoneChanged = phoneKey(phone) !== phoneKey(String(tenant?.phone ?? ''));
		if (emailChanged && !emailToken) {
			toast.error('Verify the new email with the code we send before saving.');
			return;
		}
		if (phoneChanged && !phoneToken) {
			toast.error('Verify the new phone number with the code we send before saving.');
			return;
		}
		try {
			await updateCompanyInfo({
				tenantId,
				name: trimmedName,
				organization: organization.trim() || trimmedName,
				phone: phone.trim() || undefined,
				email: email.trim() || undefined,
				address: address.trim() || undefined,
				website: website.trim() || undefined,
				email_verification_token: emailChanged ? emailToken : undefined,
				phone_verification_token: phoneChanged ? phoneToken : undefined
			}).unwrap();
			toast.success('Company info updated');
			setEditing(false);
			refetch();
		} catch (err: unknown) {
			const message =
				(err as { data?: { message?: string } })?.data?.message || 'Could not update company info.';
			toast.error(message);
		}
	};

	const shopName = String(tenant?.name ?? 'Shop');
	const location = [tenant?.city, tenant?.state, tenant?.country].filter(Boolean).join(', ');
	const websiteText = String(tenant?.website ?? '').trim();
	const websiteHref = websiteText
		? websiteText.startsWith('http')
			? websiteText
			: `https://${websiteText}`
		: '';
	const servingName = [serving?.first_name, serving?.last_name].filter(Boolean).join(' ').trim();

	return (
		<Dialog
			open={open}
			onClose={onClose}
			maxWidth="md"
			fullWidth
			scroll="paper"
			PaperProps={{ sx: { borderRadius: 3 } }}
		>
			{isFetching && !tenant ? (
				<div className="flex min-h-[220px] items-center justify-center py-8">
					<FuseLoading />
				</div>
			) : isError || !tenant ? (
				<Box className="flex items-center justify-between gap-3 px-5 py-4">
					<Typography color="text.secondary">Could not load this shop.</Typography>
					<IconButton aria-label="Close" onClick={onClose}>
						<FuseSvgIcon>heroicons-outline:x-mark</FuseSvgIcon>
					</IconButton>
				</Box>
			) : (
				<>
					<Box className="flex items-start gap-3 border-b border-divider px-5 pb-4 pt-5">
						<Box
							className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-base font-bold"
							sx={(theme) => ({
								bgcolor: alpha(theme.palette.primary.main, 0.12),
								color: theme.palette.primary.main
							})}
						>
							{initials(shopName)}
						</Box>
						<Box className="min-w-0 flex-1">
							<Typography variant="h6" fontWeight={700} className="truncate leading-tight">
								{shopName}
							</Typography>
							<Typography variant="body2" color="text.secondary" className="truncate">
								{String(tenant.organization || tenant.industry_name || 'Shop')}
							</Typography>
							<Box className="mt-2 flex flex-wrap items-center gap-1.5">
								<Chip
									size="small"
									color={statusColor(subscription?.status)}
									label={statusLabel(subscription?.status)}
								/>
								{subscription?.name ? (
									<Chip size="small" variant="outlined" label={subscription.name} />
								) : null}
								<Typography variant="caption" color="text.secondary">
									Joined {formatDateShort(tenant.created_at)}
								</Typography>
							</Box>
						</Box>
						<Box className="flex shrink-0 items-center gap-1">
							{!editing ? (
								<Button
									size="small"
									variant="outlined"
									onClick={() => setEditing(true)}
									startIcon={<FuseSvgIcon size={16}>heroicons-outline:pencil-square</FuseSvgIcon>}
									sx={{ textTransform: 'none', fontWeight: 600 }}
								>
									Edit
								</Button>
							) : null}
							<IconButton aria-label="Close" onClick={onClose}>
								<FuseSvgIcon>heroicons-outline:x-mark</FuseSvgIcon>
							</IconButton>
						</Box>
					</Box>

					<DialogContent className="flex flex-col gap-5 px-5 py-5">
						<Box className="grid grid-cols-3 gap-2">
							<StatTile label="Users" value={Number(tenant.user_count ?? 0)} />
							<StatTile label="Warehouses" value={Number(tenant.warehouse_count ?? 0)} />
							<StatTile label="Merchant users" value={Number(tenant.merchant_count ?? 0)} />
						</Box>

						{editing ? (
							<Box className="rounded-xl border border-divider p-4">
								<Typography variant="subtitle2" fontWeight={700} className="mb-1">
									Company info
								</Typography>
								<Typography variant="body2" color="text.secondary" className="mb-3">
									Saving any change asks you to confirm it&apos;s you. A new phone or email also needs a
									code sent to that contact.
								</Typography>
								<Box className="grid grid-cols-1 gap-3 sm:grid-cols-2">
									<TextField
										label="Company name"
										value={name}
										onChange={(e) => setName(e.target.value)}
										required
										fullWidth
										size="small"
									/>
									<TextField
										label="Organization"
										value={organization}
										onChange={(e) => setOrganization(e.target.value)}
										fullWidth
										size="small"
									/>
									<Box>
										<TextField
											label="Phone"
											value={phone}
											onChange={(e) => {
												setPhone(e.target.value);
												setPhoneToken('');
												setPhoneCode('');
												setPhoneCodeSent(false);
											}}
											fullWidth
											size="small"
										/>
										{phoneKey(phone) !== phoneKey(String(tenant.phone ?? '')) ? (
											<Box className="mt-2 flex flex-wrap items-center gap-2">
												{phoneToken ? (
													<Chip size="small" color="success" label="Phone verified" />
												) : (
													<>
														<Button
															size="small"
															variant="outlined"
															disabled={sendingPhoneOtp || !phone.trim()}
															onClick={() => void requestPhoneCode()}
															sx={{ textTransform: 'none' }}
														>
															{sendingPhoneOtp ? 'Sending…' : phoneCodeSent ? 'Resend code' : 'Send code'}
														</Button>
														{phoneCodeSent ? (
															<>
																<TextField
																	size="small"
																	placeholder="6-digit code"
																	value={phoneCode}
																	onChange={(e) =>
																		setPhoneCode(e.target.value.replace(/\D/g, '').slice(0, 6))
																	}
																	sx={{ width: 140 }}
																	slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 6 } }}
																/>
																<Button
																	size="small"
																	variant="contained"
																	color="secondary"
																	disabled={verifyingPhoneOtp || phoneCode.length !== 6}
																	onClick={() => void confirmPhoneCode()}
																	sx={{ textTransform: 'none' }}
																>
																	{verifyingPhoneOtp ? 'Checking…' : 'Verify'}
																</Button>
															</>
														) : null}
													</>
												)}
											</Box>
										) : null}
									</Box>
									<Box>
										<TextField
											label="Email"
											value={email}
											onChange={(e) => {
												setEmail(e.target.value);
												setEmailToken('');
												setEmailCode('');
												setEmailCodeSent(false);
											}}
											fullWidth
											size="small"
										/>
										{emailKey(email) !== emailKey(String(tenant.email ?? '')) ? (
											<Box className="mt-2 flex flex-wrap items-center gap-2">
												{emailToken ? (
													<Chip size="small" color="success" label="Email verified" />
												) : (
													<>
														<Button
															size="small"
															variant="outlined"
															disabled={sendingEmailOtp || !email.trim()}
															onClick={() => void requestEmailCode()}
															sx={{ textTransform: 'none' }}
														>
															{sendingEmailOtp ? 'Sending…' : emailCodeSent ? 'Resend code' : 'Send code'}
														</Button>
														{emailCodeSent ? (
															<>
																<TextField
																	size="small"
																	placeholder="6-digit code"
																	value={emailCode}
																	onChange={(e) =>
																		setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))
																	}
																	sx={{ width: 140 }}
																	slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 6 } }}
																/>
																<Button
																	size="small"
																	variant="contained"
																	color="secondary"
																	disabled={verifyingEmailOtp || emailCode.length !== 6}
																	onClick={() => void confirmEmailCode()}
																	sx={{ textTransform: 'none' }}
																>
																	{verifyingEmailOtp ? 'Checking…' : 'Verify'}
																</Button>
															</>
														) : null}
													</>
												)}
											</Box>
										) : null}
									</Box>
									<TextField
										label="Website"
										value={website}
										onChange={(e) => setWebsite(e.target.value)}
										fullWidth
										size="small"
										className="sm:col-span-2"
									/>
									<TextField
										label="Address"
										value={address}
										onChange={(e) => setAddress(e.target.value)}
										fullWidth
										size="small"
										multiline
										minRows={2}
										className="sm:col-span-2"
									/>
									<Box className="flex gap-2 sm:col-span-2">
										<Button
											variant="contained"
											color="secondary"
											disabled={saving}
											onClick={handleSaveCompanyInfo}
											sx={{ textTransform: 'none', fontWeight: 600 }}
										>
											{saving ? 'Saving…' : 'Save'}
										</Button>
										<Button
											variant="outlined"
											disabled={saving}
											onClick={resetForm}
											sx={{ textTransform: 'none', fontWeight: 600 }}
										>
											Cancel
										</Button>
									</Box>
								</Box>
							</Box>
						) : (
							<Box className="grid grid-cols-1 gap-3 sm:grid-cols-2">
								<Box className="rounded-xl border border-divider p-4">
									<Typography variant="subtitle2" fontWeight={700} className="mb-3">
										Contact
									</Typography>
									<Box className="flex flex-col gap-3">
										<Fact icon="heroicons-outline:phone" label="Phone">
											{String(tenant.phone || '—')}
										</Fact>
										<Fact icon="heroicons-outline:envelope" label="Email">
											{String(tenant.email || '—')}
										</Fact>
										<Fact icon="heroicons-outline:map-pin" label="Location">
											{location || String(tenant.address || '—')}
										</Fact>
										<Fact icon="heroicons-outline:globe-alt" label="Website">
											{websiteHref ? (
												<a href={websiteHref} target="_blank" rel="noopener noreferrer">
													{websiteText}
												</a>
											) : (
												'—'
											)}
										</Fact>
									</Box>
								</Box>

								<Box className="rounded-xl border border-divider p-4">
									<Box className="mb-3 flex items-start justify-between gap-2">
										<Typography variant="subtitle2" fontWeight={700}>
											Subscription
										</Typography>
										<Chip
											size="small"
											color={statusColor(subscription?.status)}
											label={statusLabel(subscription?.status)}
										/>
									</Box>
									{!subscription ? (
										<Typography variant="body2" color="text.secondary">
											No subscription on file.
										</Typography>
									) : (
										<Box className="flex flex-col gap-3">
											<Fact icon="heroicons-outline:credit-card" label="Plan">
												{subscription.name || '—'}
											</Fact>
											<Fact icon="heroicons-outline:banknotes" label="Amount">
												{formatGhsCurrency(Number(subscription.amount ?? 0), 2, 2)}
												{subscription.billing_interval ? ` · ${subscription.billing_interval}` : ''}
											</Fact>
											<Fact icon="heroicons-outline:calendar" label="Period">
												{formatDateShort(subscription.start_at)} → {formatDateShort(subscription.end_at)}
											</Fact>
										</Box>
									)}
								</Box>
							</Box>
						)}

						{serving ? (
							<Typography variant="body2" color="text.secondary">
								Serving agent:{' '}
								<Box component="span" fontWeight={600} color="text.primary">
									{servingName || serving.email || serving.phone || 'Assigned'}
								</Box>
								{serving.email && servingName ? ` · ${serving.email}` : ''}
							</Typography>
						) : null}

						<Box className="rounded-xl border border-divider p-4">
							<Box className="mb-3 flex flex-wrap items-start justify-between gap-2">
								<Box>
									<Typography variant="subtitle2" fontWeight={700}>
										Quick Vend (VAS)
									</Typography>
									<Typography variant="caption" color="text.secondary">
										Per-shop control — master switch hides Quick Vend in the shop UI
									</Typography>
								</Box>
								<FormControlLabel
									control={
										<Switch
											checked={vasEnabled}
											onChange={(e) => setVasEnabled(e.target.checked)}
											color="secondary"
										/>
									}
									label={vasEnabled ? 'Enabled' : 'Disabled'}
								/>
							</Box>
							{!platformVasEnabled ? (
								<Alert severity="warning" className="mb-3">
									Quick Vend is off platform-wide.{' '}
									<Link href="/tenants-directory/vas-access" underline="hover">
										Turn it on
									</Link>{' '}
									before shops can use it.
								</Alert>
							) : null}
							{vasEnabled ? (
								<Box className="mb-3 grid grid-cols-1 gap-1 sm:grid-cols-2">
									{vasOptions.map((opt) => (
										<FormControlLabel
											key={opt.code}
											control={
												<Switch
													size="small"
													checked={vasServices[opt.code] !== false}
													onChange={(e) =>
														setVasServices((prev) => ({
															...prev,
															[opt.code]: e.target.checked
														}))
													}
												/>
											}
											label={
												<Typography variant="body2">
													{opt.label}
													<Typography
														component="span"
														variant="caption"
														color="text.secondary"
														className="ml-1"
													>
														· {opt.category}
													</Typography>
												</Typography>
											}
										/>
									))}
								</Box>
							) : (
								<Typography variant="body2" color="text.secondary" className="mb-3">
									Turn on the master switch to choose individual services (airtime, data, ECG,
									etc.).
								</Typography>
							)}
							<Button
								variant="contained"
								color="secondary"
								size="small"
								disabled={savingVas}
								onClick={() => void handleSaveVasAccess()}
								sx={{ textTransform: 'none', fontWeight: 600 }}
							>
								{savingVas ? 'Saving…' : 'Save VAS access'}
							</Button>
						</Box>

						<Box>
							<Typography variant="subtitle2" fontWeight={700} className="mb-2">
								Recent payments
							</Typography>
							{payments.length === 0 ? (
								<Typography variant="body2" color="text.secondary">
									No payments recorded.
								</Typography>
							) : (
								<Box className="overflow-hidden rounded-xl border border-divider">
									<Table size="small">
										<TableHead>
											<TableRow>
												<TableCell>Date</TableCell>
												<TableCell align="right">Amount</TableCell>
												<TableCell>Method</TableCell>
												<TableCell>Status</TableCell>
											</TableRow>
										</TableHead>
										<TableBody>
											{payments.map((payment) => (
												<TableRow key={payment.id}>
													<TableCell>{formatDate(payment.created_at ?? undefined)}</TableCell>
													<TableCell align="right">
														{payment.amount != null
															? formatGhsCurrency(Number(payment.amount), 2, 2)
															: '—'}
													</TableCell>
													<TableCell>{payment.payment_method_type || '—'}</TableCell>
													<TableCell>
														<Chip
															size="small"
															variant="outlined"
															color={statusColor(payment.status)}
															label={statusLabel(payment.status)}
														/>
													</TableCell>
												</TableRow>
											))}
										</TableBody>
									</Table>
								</Box>
							)}
						</Box>

						{tenantId ? <AdminTenantSettlementsPanel tenantId={tenantId} /> : null}
					</DialogContent>
				</>
			)}
		</Dialog>
	);
}
