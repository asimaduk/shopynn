'use client';

import { useEffect, useRef, useState } from 'react';
import GlobalStyles from '@mui/material/GlobalStyles';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import TextField from '@mui/material/TextField';
import Button from '@mui/material/Button';
import Box from '@mui/material/Box';
import Avatar from '@mui/material/Avatar';
import Alert from '@mui/material/Alert';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import InputAdornment from '@mui/material/InputAdornment';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormControl from '@mui/material/FormControl';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Switch from '@mui/material/Switch';
import Divider from '@mui/material/Divider';
import { useRouter } from 'next/navigation';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import FuseLoading from '@fuse/core/FuseLoading';
import {
	CompanyProfile,
	useGetCompanyProfileQuery,
	useGetIndustriesForCompanyQuery,
	useUpdateCompanyProfileMutation,
	useUploadCompanyLogoMutation,
	isCompanyProfileSet
} from './CompanyProfileApi';
import CompanyProfileHeader from './CompanyProfileHeader';
import { DEFAULT_BULK_DISCOUNT } from '@/utils/bulkDiscount';
import { normalizeFeePayer, type MomoFeePayer } from '@/utils/momoFeePayer';
import { URLS } from '@/configs/settingsConfig';
import toast from 'react-hot-toast';
import useUser from '@auth/useUser';
import { hasFeatureAndPermission } from '@auth/permissions';
import { formatPhoneLocal } from '@/utils/formatContact';

const OTHER_INDUSTRY = 'other';
const SUPPORT_EMAIL = 'hello@shopynn.app';

type ProfileTab = 'business' | 'preferences';

function logoSrc(logoKey?: string | null) {
	const key = String(logoKey || '').trim();
	if (!key) return '';
	if (/^https?:\/\//i.test(key) || key.startsWith('blob:') || key.startsWith('data:')) return key;
	return `${URLS.serverUrl}/images?id=${encodeURIComponent(key)}`;
}

function DetailRow({ label, value }: { label: string; value?: React.ReactNode }) {
	return (
		<div className="py-3 border-b border-divider last:border-b-0">
			<Typography variant="caption" color="text.secondary" className="font-medium">
				{label}
			</Typography>
			<Typography
				variant="body1"
				className="mt-0.5"
				sx={{ wordBreak: 'break-word', whiteSpace: 'pre-line' }}
			>
				{value || (
					<Box component="span" sx={{ color: 'text.disabled' }}>
						Not set
					</Box>
				)}
			</Typography>
		</div>
	);
}

export default function CompanyProfilePage({ embedded = false }: { embedded?: boolean }) {
	const router = useRouter();
	const { data: user } = useUser();
	const canViewCompanyProfile = hasFeatureAndPermission(
		user,
		'company_profile.view',
		undefined,
		'company_profile.view'
	);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const { data: profile, isLoading } = useGetCompanyProfileQuery(undefined, {
		refetchOnMountOrArgChange: true,
		skip: !canViewCompanyProfile
	});
	const { data: industries = [] } = useGetIndustriesForCompanyQuery(undefined, { skip: !canViewCompanyProfile });
	const [updateProfile, { isLoading: submitting }] = useUpdateCompanyProfileMutation();
	const [uploadLogo, { isLoading: uploading }] = useUploadCompanyLogoMutation();

	const profileAlreadySet = isCompanyProfileSet(profile);
	const [editingPrefs, setEditingPrefs] = useState(false);
	const [tab, setTab] = useState<ProfileTab>('business');
	const showSetupForm = !profileAlreadySet;
	const showPrefsForm = profileAlreadySet && editingPrefs;

	const [companyName, setCompanyName] = useState('');
	const [organization, setOrganization] = useState('');
	const [address, setAddress] = useState('');
	const [phone, setPhone] = useState('');
	const [email, setEmail] = useState('');
	const [website, setWebsite] = useState('');
	const [industryId, setIndustryId] = useState('');
	const [industryOther, setIndustryOther] = useState('');
	const [bulkEnabled, setBulkEnabled] = useState<boolean>(DEFAULT_BULK_DISCOUNT.enabled);
	const [bulkThreshold, setBulkThreshold] = useState(String(DEFAULT_BULK_DISCOUNT.quantity_threshold));
	const [momoFeePayer, setMomoFeePayer] = useState<MomoFeePayer>('customer');
	const [logoKey, setLogoKey] = useState<string | null>(null);
	const [previewUrl, setPreviewUrl] = useState('');
	const [pendingFile, setPendingFile] = useState<File | null>(null);
	const [removeLogo, setRemoveLogo] = useState(false);
	const previewUrlRef = useRef('');

	const applyProfileFields = (p: CompanyProfile) => {
		setCompanyName(p.companyName || '');
		setOrganization(p.organization || p.companyName || '');
		setAddress(p.address || '');
		setPhone(p.phone || '');
		setEmail(p.email || '');
		setWebsite(p.website || '');
		setBulkEnabled(Boolean(p.bulkDiscount?.enabled));
		setBulkThreshold(String(p.bulkDiscount?.quantity_threshold || DEFAULT_BULK_DISCOUNT.quantity_threshold));
		setMomoFeePayer(normalizeFeePayer(p.momoFeePayer));
	};

	useEffect(() => {
		if (!profile) return;
		applyProfileFields(profile);

		if (!pendingFile && !previewUrlRef.current) {
			setLogoKey(profile.logo ?? null);
			setRemoveLogo(false);
			setPreviewUrl('');
		} else if (!pendingFile) {
			setLogoKey(profile.logo ?? null);
		}

		const savedId = profile.industryId ? String(profile.industryId) : '';
		const savedLabel = profile.industryLabel || '';
		if (savedId && industries.some((i) => String(i.id) === savedId)) {
			setIndustryId(savedId);
			setIndustryOther('');
		} else if (savedLabel && industries.some((i) => i.name.toLowerCase() === savedLabel.toLowerCase())) {
			const match = industries.find((i) => i.name.toLowerCase() === savedLabel.toLowerCase());
			setIndustryId(match?.id || '');
			setIndustryOther('');
		} else if (savedLabel) {
			setIndustryId(OTHER_INDUSTRY);
			setIndustryOther(savedLabel);
		} else {
			setIndustryId('');
			setIndustryOther('');
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [profile, industries]);

	useEffect(() => {
		previewUrlRef.current = previewUrl;
	}, [previewUrl]);

	useEffect(() => {
		return () => {
			const url = previewUrlRef.current;
			if (url.startsWith('blob:')) URL.revokeObjectURL(url);
		};
	}, []);

	useEffect(() => {
		if (editingPrefs) setTab('preferences');
	}, [editingPrefs]);

	const displayLogoUrl = previewUrl || (!removeLogo ? logoSrc(logoKey) : '');

	const revokePreview = () => {
		const url = previewUrlRef.current;
		if (url.startsWith('blob:')) URL.revokeObjectURL(url);
		previewUrlRef.current = '';
	};

	const onPickLogo = (file: File | null) => {
		if (!file) return;
		if (!file.type.startsWith('image/')) {
			toast.error('Please choose an image file.');
			return;
		}
		if (file.size > 5 * 1024 * 1024) {
			toast.error('Logo must be under 5 MB.');
			return;
		}
		revokePreview();
		const nextUrl = URL.createObjectURL(file);
		previewUrlRef.current = nextUrl;
		setPendingFile(file);
		setRemoveLogo(false);
		setPreviewUrl(nextUrl);
	};

	const handleRemoveLogo = () => {
		revokePreview();
		setPendingFile(null);
		setPreviewUrl('');
		setRemoveLogo(true);
	};

	const handleCancelPrefs = () => {
		if (profile) {
			applyProfileFields(profile);
			setLogoKey(profile.logo ?? null);
		}
		revokePreview();
		setPendingFile(null);
		setPreviewUrl('');
		setRemoveLogo(false);
		setEditingPrefs(false);
		setTab('business');
	};

	const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault();

		const thresholdNum = Math.max(
			1,
			Math.min(9999, parseInt(bulkThreshold, 10) || DEFAULT_BULK_DISCOUNT.quantity_threshold)
		);

		let payload: Partial<CompanyProfile> & { industryOther?: string };

		if (profileAlreadySet) {
			payload = {
				website: website.trim() || undefined,
				bulkDiscount: {
					enabled: bulkEnabled,
					quantity_threshold: thresholdNum
				},
				momoFeePayer
			};
		} else {
			const name = companyName.trim();
			if (!name) {
				toast.error('Company name is required');
				return;
			}
			payload = {
				companyName: name,
				organization: organization.trim() || name,
				address: address.trim() || undefined,
				phone: phone.trim() || undefined,
				email: email.trim() || undefined,
				website: website.trim() || undefined,
				industryId: industryId || undefined,
				industryOther: industryId === OTHER_INDUSTRY ? industryOther.trim() : undefined,
				bulkDiscount: {
					enabled: bulkEnabled,
					quantity_threshold: thresholdNum
				},
				momoFeePayer
			};
		}

		try {
			if (pendingFile) {
				const uploadBody = new FormData();
				uploadBody.append('file', pendingFile);
				const uploaded = await uploadLogo(uploadBody).unwrap();
				const newKey = Array.isArray(uploaded?.ids) ? uploaded.ids[0] : null;
				if (!newKey) {
					toast.error('Logo upload failed. Please try again.');
					return;
				}
				payload.logo = newKey;
			} else if (removeLogo) {
				payload.logo = null;
			}

			await updateProfile(payload).unwrap();
			revokePreview();
			setPendingFile(null);
			setPreviewUrl('');
			setRemoveLogo(false);
			if (payload.logo !== undefined) {
				setLogoKey(payload.logo);
			}
			toast.success('Company profile saved');
			setEditingPrefs(false);
			setTab('business');
			if (!profileAlreadySet) {
				router.push('/');
			}
		} catch (err: unknown) {
			const message =
				(err as { data?: { message?: string } })?.data?.message ||
				'Failed to save. Please try again.';
			toast.error(message);
		}
	};

	if (!canViewCompanyProfile) {
		return null;
	}

	if (isLoading) {
		return <FuseLoading />;
	}

	const saving = submitting || uploading;

	const logoEditor = (
		<div className="flex flex-col sm:flex-row sm:items-center gap-4">
			<Avatar
				src={displayLogoUrl || undefined}
				alt="Company logo"
				imgProps={{ style: { objectFit: 'cover' } }}
				sx={{
					width: 88,
					height: 88,
					bgcolor: 'action.hover',
					border: '1px solid',
					borderColor: pendingFile ? 'secondary.main' : 'divider',
					fontSize: 28,
					fontWeight: 700,
					color: 'text.secondary'
				}}
			>
				{(companyName || profile?.companyName || 'C').trim().charAt(0).toUpperCase()}
			</Avatar>
			<div className="flex-1 min-w-0">
				<Typography className="font-semibold">Company logo</Typography>
				<Typography variant="body2" color="text.secondary" className="mt-0.5 mb-2">
					{pendingFile
						? `Preview: ${pendingFile.name} — save to apply`
						: 'Shown on receipts and the customer app. Square images work best.'}
				</Typography>
				<input
					ref={fileInputRef}
					type="file"
					accept="image/*"
					hidden
					onChange={(e) => {
						onPickLogo(e.target.files?.[0] || null);
						e.target.value = '';
					}}
				/>
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="outlined"
						color="inherit"
						size="small"
						onClick={() => fileInputRef.current?.click()}
						startIcon={<FuseSvgIcon size={16}>heroicons-outline:photo</FuseSvgIcon>}
					>
						{displayLogoUrl ? 'Change logo' : 'Upload logo'}
					</Button>
					{displayLogoUrl || logoKey ? (
						<Button
							type="button"
							variant="text"
							size="small"
							color="error"
							onClick={handleRemoveLogo}
							startIcon={<FuseSvgIcon size={16}>heroicons-outline:trash</FuseSvgIcon>}
						>
							Remove
						</Button>
					) : null}
				</div>
			</div>
		</div>
	);

	const prefsFields = (
		<>
			<TextField
				label="Website"
				value={website}
				onChange={(e) => setWebsite(e.target.value)}
				fullWidth
				placeholder="https://www.example.com"
				InputProps={{
					startAdornment: (
						<InputAdornment position="start">
							<FuseSvgIcon size={20} color="action">
								heroicons-outline:globe-alt
							</FuseSvgIcon>
						</InputAdornment>
					)
				}}
			/>

			<div>
				<Typography className="font-semibold mb-1">Bulk / wholesale discount</Typography>
				<Typography variant="body2" color="text.secondary" className="mb-3">
					When enabled, New Sale uses each product&apos;s wholesale (alt) price once the line quantity
					reaches the threshold.
				</Typography>
				<FormControlLabel
					control={
						<Switch
							checked={bulkEnabled}
							onChange={(e) => setBulkEnabled(e.target.checked)}
							color="secondary"
						/>
					}
					label="Enable bulk discount"
				/>
				<TextField
					className="mt-2"
					label="Apply wholesale price when quantity ≥"
					value={bulkThreshold}
					onChange={(e) => setBulkThreshold(e.target.value.replace(/[^0-9]/g, ''))}
					disabled={!bulkEnabled}
					fullWidth
					inputProps={{ inputMode: 'numeric', min: 1 }}
					helperText="Example: 10 means qty 10+ uses wholesale price"
				/>
			</div>

			<div>
				<Typography className="font-semibold mb-1">Who pays the MoMo collection fee</Typography>
				<Typography variant="body2" color="text.secondary" className="mb-3">
					Digital collections include a platform fee (currently 2%). The customer can pay it on the
					prompt, or your shop can absorb it from withdrawals.
				</Typography>
				<FormControl>
					<RadioGroup
						value={momoFeePayer}
						onChange={(e) => setMomoFeePayer(normalizeFeePayer(e.target.value))}
					>
						<FormControlLabel
							value="customer"
							control={<Radio color="secondary" />}
							label="Customer pays (sale + 2% on the MoMo prompt)"
						/>
						<FormControlLabel
							value="shop"
							control={<Radio color="secondary" />}
							label="Shop pays (customer pays the sale amount)"
						/>
					</RadioGroup>
				</FormControl>
			</div>
		</>
	);

	const headerSubtitle = !profileAlreadySet
		? 'Set up your company information and logo'
		: editingPrefs
			? 'Update logo, website, and payment preferences'
			: profile?.companyName
				? `${profile.companyName}${profile.organization && profile.organization !== profile.companyName ? ` · ${profile.organization}` : ''}`
				: 'Receipts and customer app details';

	const openPreferences = () => {
		setEditingPrefs(true);
		setTab('preferences');
	};

	return (
		<>
			{embedded ? null : (
				<GlobalStyles
					styles={() => ({
						'#root': {
							maxHeight: '100vh'
						}
					})}
				/>
			)}
			<div
				id="company-profile"
				className={embedded ? 'w-full' : 'w-full h-full flex flex-col px-4'}
				data-tour="settings-company"
			>
				{embedded ? (
					<div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<Box className="flex items-center gap-2">
							<Box
								className="flex items-center justify-center rounded-lg shrink-0"
								sx={{ width: 40, height: 40, bgcolor: 'primary.main', color: 'primary.contrastText' }}
							>
								<FuseSvgIcon size={22}>heroicons-outline:building-office-2</FuseSvgIcon>
							</Box>
							<div>
								<Typography variant="h6" className="font-semibold">
									Company profile
								</Typography>
								<Typography variant="body2" color="text.secondary">
									{headerSubtitle}
								</Typography>
							</div>
						</Box>
						{profileAlreadySet && !editingPrefs ? (
							<Button
								variant="outlined"
								size="small"
								onClick={openPreferences}
								startIcon={<FuseSvgIcon size={18}>heroicons-outline:pencil-square</FuseSvgIcon>}
							>
								Edit preferences
							</Button>
						) : null}
					</div>
				) : (
					<CompanyProfileHeader
						subtitle={headerSubtitle}
						showEditPreferences={profileAlreadySet && !editingPrefs}
						onEditPreferences={openPreferences}
					/>
				)}

				{showSetupForm ? (
					<Paper
						className={
							embedded
								? 'flex flex-col overflow-auto rounded-xl shadow-sm'
								: 'flex flex-auto flex-col overflow-auto rounded-t-lg shadow-1 rounded-b-none'
						}
						elevation={0}
					>
						<div className="p-4 sm:p-6 max-w-3xl w-full">
							<form onSubmit={handleSubmit} className="flex flex-col gap-5">
								{logoEditor}
								<Divider />
								<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
									<TextField
										label="Company name"
										value={companyName}
										onChange={(e) => setCompanyName(e.target.value)}
										required
										fullWidth
										placeholder="Your company or business name"
									/>
									<TextField
										label="Organization / display name"
										value={organization}
										onChange={(e) => setOrganization(e.target.value)}
										fullWidth
										placeholder="Shown on receipts (optional)"
										helperText="Defaults to company name if left blank"
									/>
									<TextField
										className="sm:col-span-2"
										label="Address"
										value={address}
										onChange={(e) => setAddress(e.target.value)}
										fullWidth
										multiline
										rows={2}
										placeholder="Street, city, region"
									/>
									<TextField
										label="Phone"
										value={phone}
										onChange={(e) => setPhone(e.target.value)}
										fullWidth
										placeholder="+233 XX XXX XXXX"
									/>
									<TextField
										label="Email"
										type="email"
										value={email}
										onChange={(e) => setEmail(e.target.value)}
										fullWidth
										placeholder="contact@company.com"
									/>
								</div>
								<Divider />
								{prefsFields}
								<div className="flex gap-2 pt-1">
									<Button
										type="submit"
										variant="contained"
										color="secondary"
										disabled={saving}
										startIcon={<FuseSvgIcon size={18}>heroicons-outline:check</FuseSvgIcon>}
									>
										{saving ? 'Saving…' : 'Save and continue'}
									</Button>
								</div>
								<Typography variant="body2" color="text.secondary">
									After setup, company name, phone, email, and address can only be changed by
									Shopynn support.
								</Typography>
							</form>
						</div>
					</Paper>
				) : (
					<Paper
						className={
							embedded
								? 'flex flex-col overflow-hidden rounded-xl shadow-sm'
								: 'flex flex-auto flex-col overflow-hidden rounded-t-lg shadow-1 rounded-b-none'
						}
						elevation={0}
					>
						<Tabs
							value={tab}
							onChange={(_, v: ProfileTab) => {
								setTab(v);
								if (v === 'business' && editingPrefs) {
									handleCancelPrefs();
								}
							}}
							className="border-b border-divider px-2"
							variant="scrollable"
							scrollButtons="auto"
						>
							<Tab value="business" label="Business" />
							<Tab value="preferences" label="Preferences" />
						</Tabs>

						<div className="flex flex-auto flex-col overflow-auto p-4 sm:p-6">
							{tab === 'business' && profile ? (
								<div className="max-w-3xl w-full flex flex-col gap-4">
									<div className="flex items-center gap-4">
										<Avatar
											src={logoSrc(profile.logo) || undefined}
											alt="Company logo"
											imgProps={{ style: { objectFit: 'cover' } }}
											sx={{
												width: 72,
												height: 72,
												bgcolor: 'action.hover',
												border: '1px solid',
												borderColor: 'divider',
												fontSize: 26,
												fontWeight: 700,
												color: 'text.secondary'
											}}
										>
											{(profile.companyName || 'C').trim().charAt(0).toUpperCase()}
										</Avatar>
										<div className="min-w-0">
											<Typography className="text-xl font-bold truncate">
												{profile.companyName}
											</Typography>
											{profile.organization &&
											profile.organization !== profile.companyName ? (
												<Typography variant="body2" color="text.secondary">
													{profile.organization}
												</Typography>
											) : null}
										</div>
									</div>

									<Alert
										severity="info"
										variant="outlined"
										action={
											<Button
												color="inherit"
												size="small"
												href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
													'Company profile change request'
												)}`}
											>
												Email support
											</Button>
										}
									>
										Name, organization, phone, email, and address are locked. Contact support to
										change them.
									</Alert>

									<div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
										<DetailRow label="Company name" value={profile.companyName} />
										<DetailRow label="Organization" value={profile.organization} />
										<DetailRow
											label="Phone"
											value={profile.phone ? formatPhoneLocal(profile.phone) : profile.phone}
										/>
										<DetailRow label="Email" value={profile.email} />
										<div className="sm:col-span-2">
											<DetailRow label="Address" value={profile.address} />
										</div>
									</div>
								</div>
							) : null}

							{tab === 'preferences' ? (
								<div className="max-w-3xl w-full">
									{showPrefsForm ? (
										<form onSubmit={handleSubmit} className="flex flex-col gap-5">
											{logoEditor}
											<Divider />
											{prefsFields}
											<div className="flex gap-2 pt-1">
												<Button
													type="submit"
													variant="contained"
													color="secondary"
													disabled={saving}
													startIcon={
														<FuseSvgIcon size={18}>heroicons-outline:check</FuseSvgIcon>
													}
												>
													{saving ? 'Saving…' : 'Save preferences'}
												</Button>
												<Button
													type="button"
													variant="outlined"
													color="inherit"
													disabled={saving}
													onClick={handleCancelPrefs}
												>
													Cancel
												</Button>
											</div>
										</form>
									) : profile ? (
										<div className="flex flex-col gap-4">
											<div className="flex items-center gap-4">
												<Avatar
													src={logoSrc(profile.logo) || undefined}
													alt="Company logo"
													imgProps={{ style: { objectFit: 'cover' } }}
													sx={{
														width: 64,
														height: 64,
														bgcolor: 'action.hover',
														border: '1px solid',
														borderColor: 'divider',
														fontSize: 22,
														fontWeight: 700
													}}
												>
													{(profile.companyName || 'C').trim().charAt(0).toUpperCase()}
												</Avatar>
												<div>
													<Typography className="font-semibold">Logo</Typography>
													<Typography variant="body2" color="text.secondary">
														{profile.logo ? 'Custom logo on file' : 'Using default initial'}
													</Typography>
												</div>
											</div>
											<div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
												<DetailRow label="Website" value={profile.website} />
												<DetailRow
													label="Bulk / wholesale discount"
													value={
														profile.bulkDiscount?.enabled
															? `On — from quantity ${
																	profile.bulkDiscount.quantity_threshold ||
																	DEFAULT_BULK_DISCOUNT.quantity_threshold
																}`
															: 'Off'
													}
												/>
												<div className="sm:col-span-2">
													<DetailRow
														label="MoMo collection fee"
														value={
															normalizeFeePayer(profile.momoFeePayer) === 'shop'
																? 'Shop pays (taken from withdrawals)'
																: 'Customer pays (added on the MoMo prompt)'
														}
													/>
												</div>
											</div>
											<div>
												<Button
													variant="outlined"
													color="inherit"
													onClick={() => setEditingPrefs(true)}
													startIcon={
														<FuseSvgIcon size={18}>heroicons-outline:pencil-square</FuseSvgIcon>
													}
												>
													Edit preferences
												</Button>
											</div>
										</div>
									) : null}
								</div>
							) : null}
						</div>
					</Paper>
				)}
			</div>
		</>
	);
}
