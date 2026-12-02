'use client';

import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import FuseLoading from '@fuse/core/FuseLoading';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import toast from 'react-hot-toast';
import { URLS } from '@/configs/settingsConfig';
import {
	useCreatePlatformAnnouncementMutation,
	useGetPlatformAnnouncementsQuery,
	useUpdatePlatformAnnouncementMutation,
	useUploadPlatformAnnouncementImageMutation,
	useGetPlatformArticlesQuery,
	type PlatformAnnouncement,
	type PlatformAnnouncementInput
} from '../MarketingApi';
import {
	ANNOUNCEMENT_IMAGE_SPECS,
	type AnnouncementImageTarget,
	formatAllowedSpecs,
	validateAnnouncementImage
} from './announcementImageSpecs';

type FormState = {
	title: string;
	body: string;
	severity: 'info' | 'critical';
	status: 'draft' | 'published' | 'archived';
	cta_label: string;
	cta_url: string;
	web_image_key: string;
	mobile_image_key: string;
	dismissible: boolean;
	starts_at: string;
	ends_at: string;
};

const EMPTY_FORM: FormState = {
	title: '',
	body: '',
	severity: 'info',
	status: 'draft',
	cta_label: '',
	cta_url: '',
	web_image_key: '',
	mobile_image_key: '',
	dismissible: true,
	starts_at: '',
	ends_at: ''
};

function toDatetimeLocal(iso?: string | null) {
	if (!iso) return '';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '';
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function imageSrc(key?: string | null) {
	if (!key) return null;
	return `${URLS.serverUrl}/images?id=${encodeURIComponent(key)}`;
}

function AnnouncementImageField({
	target,
	imageKey,
	uploading,
	onFileAccepted,
	onClear
}: {
	target: AnnouncementImageTarget;
	imageKey: string;
	uploading: boolean;
	onFileAccepted: (file: File) => void;
	onClear: () => void;
}) {
	const [error, setError] = useState<string | null>(null);
	const [dims, setDims] = useState<string | null>(null);
	const spec = ANNOUNCEMENT_IMAGE_SPECS[target];
	const preview = imageSrc(imageKey);

	return (
		<Box className="flex flex-col gap-1.5">
			<Typography variant="subtitle2" fontWeight={700}>
				{target === 'web' ? 'Web image' : 'Mobile image'}
			</Typography>
			<Typography variant="caption" color="text.secondary">
				{target === 'web' ? (
					<>
						Required size: <strong>{spec.label}</strong> ({spec.aspect}). JPEG, PNG, or WebP.
					</>
				) : (
					<>
						Accepted sizes: <strong>{formatAllowedSpecs('mobile')}</strong>. JPEG, PNG, or WebP.
					</>
				)}
			</Typography>
			<Box className="flex flex-wrap items-center gap-2">
				<Button variant="outlined" size="small" component="label" disabled={uploading}>
					{uploading ? 'Uploading…' : imageKey ? 'Replace image' : 'Choose image'}
					<input
						hidden
						type="file"
						accept="image/jpeg,image/png,image/webp"
						onChange={async (e) => {
							const file = e.target.files?.[0] || null;
							e.target.value = '';
							setError(null);
							setDims(null);
							if (!file) return;
							const result = await validateAnnouncementImage(file, target);
							if (!result.ok) {
								setError(result.error);
								if (result.width && result.height) {
									setDims(`${result.width} × ${result.height} px`);
								}
								toast.error(result.error);
								return;
							}
							setDims(`${result.width} × ${result.height} px`);
							onFileAccepted(file);
						}}
					/>
				</Button>
				{imageKey ? (
					<Button size="small" color="inherit" onClick={onClear} disabled={uploading}>
						Remove
					</Button>
				) : null}
			</Box>
			{dims ? (
				<Typography variant="caption" color="text.secondary">
					Selected: {dims}
				</Typography>
			) : null}
			{error ? (
				<Alert severity="error" sx={{ py: 0.5 }}>
					{error}
				</Alert>
			) : null}
			{preview ? (
				<Box
					component="img"
					src={preview}
					alt={`${target} announcement`}
					sx={{
						mt: 0.5,
						width: '100%',
						maxWidth: target === 'web' ? 480 : 360,
						borderRadius: 1.5,
						border: 1,
						borderColor: 'divider',
						objectFit: 'cover',
						...(target === 'web' ? { aspectRatio: `${spec.width} / ${spec.height}` } : { height: 'auto' })
					}}
				/>
			) : null}
		</Box>
	);
}

function AnnouncementsPageContent() {
	const { data, isLoading, refetch } = useGetPlatformAnnouncementsQuery();
	const [createAnnouncement, { isLoading: creating }] = useCreatePlatformAnnouncementMutation();
	const [updateAnnouncement, { isLoading: updating }] = useUpdatePlatformAnnouncementMutation();
	const [uploadImage, { isLoading: uploading }] = useUploadPlatformAnnouncementImageMutation();
	const [form, setForm] = useState<FormState>(EMPTY_FORM);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [uploadingTarget, setUploadingTarget] = useState<AnnouncementImageTarget | null>(null);

	const rows = useMemo(() => data?.announcements ?? [], [data]);
	const saving = creating || updating;
	const { data: articlesData } = useGetPlatformArticlesQuery({ status: 'published' });
	const publishedArticles = useMemo(() => articlesData?.articles ?? [], [articlesData]);

	const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
		setForm((prev) => ({ ...prev, [key]: value }));
	};

	const resetForm = () => {
		setEditingId(null);
		setForm(EMPTY_FORM);
	};

	const loadRow = (row: PlatformAnnouncement) => {
		setEditingId(row.id);
		setForm({
			title: row.title || '',
			body: row.body || '',
			severity: row.severity === 'critical' ? 'critical' : 'info',
			status: row.status === 'published' || row.status === 'archived' ? row.status : 'draft',
			cta_label: row.cta_label || '',
			cta_url: row.cta_url || '',
			web_image_key: row.web_image_key || '',
			mobile_image_key: row.mobile_image_key || '',
			dismissible: row.dismissible !== false,
			starts_at: toDatetimeLocal(row.starts_at),
			ends_at: toDatetimeLocal(row.ends_at)
		});
	};

	const uploadValidated = async (target: AnnouncementImageTarget, file: File) => {
		setUploadingTarget(target);
		try {
			const body = new FormData();
			body.append('image', file);
			body.append('target', target);
			const result = await uploadImage(body).unwrap();
			if (target === 'web') setField('web_image_key', result.key);
			else setField('mobile_image_key', result.key);
			toast.success(`${target === 'web' ? 'Web' : 'Mobile'} image uploaded`);
		} catch (err: any) {
			toast.error(err?.data?.message || 'Image upload failed');
		} finally {
			setUploadingTarget(null);
		}
	};

	const handleSave = async () => {
		if (!form.title.trim()) {
			toast.error('Title is required');
			return;
		}
		if (
			form.status === 'published' &&
			form.severity === 'critical' &&
			!form.web_image_key &&
			!form.mobile_image_key
		) {
			toast.error('Critical announcements need a web or mobile image');
			return;
		}

		const body: PlatformAnnouncementInput = {
			title: form.title.trim(),
			body: form.body.trim() || null,
			severity: form.severity,
			status: form.status,
			cta_label: form.cta_label.trim() || null,
			cta_url: form.cta_url.trim() || null,
			web_image_key: form.web_image_key || null,
			mobile_image_key: form.mobile_image_key || null,
			dismissible: form.dismissible,
			starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
			ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null
		};

		try {
			if (editingId) {
				await updateAnnouncement({ id: editingId, body }).unwrap();
				toast.success('Announcement updated');
			} else {
				await createAnnouncement(body).unwrap();
				toast.success('Announcement created');
			}
			resetForm();
			refetch();
		} catch (err: any) {
			toast.error(err?.data?.message || 'Could not save announcement');
		}
	};

	if (isLoading) return <FuseLoading />;

	return (
		<Box className="flex h-full w-full flex-auto flex-col px-4 pb-8 pt-6 sm:px-6 sm:pt-8">
			<PageBreadcrumb className="mb-2" />
			<Typography className="text-3xl font-bold tracking-tight">Announcements</Typography>
			<Typography color="text.secondary" className="mt-1 mb-4 max-w-3xl">
				Publish platform-wide messages. Info shows as a banner; critical also opens a one-time modal after
				sign-in. Audience: all shops.
			</Typography>

			<Box className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
				<Paper elevation={0} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2.5 }}>
					<Typography fontWeight={700} className="mb-3">
						{editingId ? 'Edit announcement' : 'New announcement'}
					</Typography>
					<Box className="flex flex-col gap-2.5">
						<TextField
							label="Title"
							size="small"
							fullWidth
							value={form.title}
							onChange={(e) => setField('title', e.target.value)}
						/>
						<TextField
							label="Body"
							size="small"
							fullWidth
							multiline
							minRows={3}
							value={form.body}
							onChange={(e) => setField('body', e.target.value)}
							sx={{
								'& .MuiInputBase-root.MuiInputBase-multiline': {
									height: 'auto !important',
									alignItems: 'flex-start',
									py: 1.25
								}
							}}
						/>
						<Box className="grid gap-2 sm:grid-cols-2">
							<TextField
								select
								size="small"
								label="Severity"
								value={form.severity}
								onChange={(e) => setField('severity', e.target.value as FormState['severity'])}
							>
								<MenuItem value="info">Info (banner)</MenuItem>
								<MenuItem value="critical">Critical (banner + modal)</MenuItem>
							</TextField>
							<TextField
								select
								size="small"
								label="Status"
								value={form.status}
								onChange={(e) => setField('status', e.target.value as FormState['status'])}
							>
								<MenuItem value="draft">Draft</MenuItem>
								<MenuItem value="published">Published</MenuItem>
								<MenuItem value="archived">Archived</MenuItem>
							</TextField>
						</Box>
						<Box className="grid gap-2 sm:grid-cols-2">
							<TextField
								label="CTA label"
								size="small"
								fullWidth
								value={form.cta_label}
								onChange={(e) => setField('cta_label', e.target.value)}
								placeholder="Read the article"
							/>
							<TextField
								select
								label="Link to an article"
								size="small"
								fullWidth
								value={
									publishedArticles.find((a) => form.cta_url === `/articles/${a.slug}`)
										?.slug || ''
								}
								onChange={(e) => {
									const slug = e.target.value;
									setField('cta_url', slug ? `/articles/${slug}` : '');
									if (slug && !form.cta_label.trim()) setField('cta_label', 'Read more');
								}}
							>
								<MenuItem value="">No article</MenuItem>
								{publishedArticles.map((a) => (
									<MenuItem key={a.id} value={a.slug}>
										{a.title}
									</MenuItem>
								))}
							</TextField>
							<TextField
								label="CTA URL"
								size="small"
								fullWidth
								className="sm:col-span-2"
								value={form.cta_url}
								onChange={(e) => setField('cta_url', e.target.value)}
								placeholder="https://… or /articles/your-slug"
								helperText="Pick an article above, or paste any URL."
							/>
						</Box>
						<Box className="grid gap-2 sm:grid-cols-2">
							<TextField
								label="Starts"
								type="datetime-local"
								size="small"
								fullWidth
								InputLabelProps={{ shrink: true }}
								value={form.starts_at}
								onChange={(e) => setField('starts_at', e.target.value)}
							/>
							<TextField
								label="Ends (optional)"
								type="datetime-local"
								size="small"
								fullWidth
								InputLabelProps={{ shrink: true }}
								value={form.ends_at}
								onChange={(e) => setField('ends_at', e.target.value)}
							/>
						</Box>
						<FormControlLabel
							control={
								<Switch
									checked={form.dismissible}
									onChange={(e) => setField('dismissible', e.target.checked)}
								/>
							}
							label="Dismissible"
						/>

						<Divider className="my-1" />

						<AnnouncementImageField
							target="web"
							imageKey={form.web_image_key}
							uploading={uploading && uploadingTarget === 'web'}
							onFileAccepted={(file) => uploadValidated('web', file)}
							onClear={() => setField('web_image_key', '')}
						/>
						<AnnouncementImageField
							target="mobile"
							imageKey={form.mobile_image_key}
							uploading={uploading && uploadingTarget === 'mobile'}
							onFileAccepted={(file) => uploadValidated('mobile', file)}
							onClear={() => setField('mobile_image_key', '')}
						/>

						<Box className="mt-2 flex flex-wrap gap-2">
							<Button variant="contained" disabled={saving || uploading} onClick={handleSave}>
								{editingId ? 'Save changes' : 'Create'}
							</Button>
							{editingId ? (
								<Button variant="text" onClick={resetForm} disabled={saving}>
									Cancel edit
								</Button>
							) : null}
						</Box>
					</Box>
				</Paper>

				<Paper elevation={0} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2.5 }}>
					<Typography fontWeight={700} className="mb-3">
						All announcements
					</Typography>
					{rows.length === 0 ? (
						<Typography color="text.secondary" variant="body2">
							No announcements yet.
						</Typography>
					) : (
						<Box className="flex flex-col gap-2">
							{rows.map((row) => (
								<Box
									key={row.id}
									sx={{
										border: 1,
										borderColor: editingId === row.id ? 'primary.main' : 'divider',
										borderRadius: 1.5,
										p: 1.5,
										cursor: 'pointer'
									}}
									onClick={() => loadRow(row)}
								>
									<Box className="mb-1 flex flex-wrap items-center gap-1">
										<Typography fontWeight={700} className="mr-1">
											{row.title}
										</Typography>
										<Chip
											size="small"
											label={row.status}
											color={
												row.status === 'published'
													? 'success'
													: row.status === 'archived'
														? 'default'
														: 'warning'
											}
										/>
										<Chip
											size="small"
											label={row.severity}
											color={row.severity === 'critical' ? 'error' : 'info'}
											variant="outlined"
										/>
									</Box>
									{row.body ? (
										<Typography variant="body2" color="text.secondary" className="line-clamp-2">
											{row.body}
										</Typography>
									) : null}
								</Box>
							))}
						</Box>
					)}
				</Paper>
			</Box>
		</Box>
	);
}

export default function AnnouncementsPage() {
	return (
		<PlanFeatureGate requiredPermissions={['tenants.directory.view']} requiredFeatures={['tenants.directory.view']}>
			<AnnouncementsPageContent />
		</PlanFeatureGate>
	);
}
