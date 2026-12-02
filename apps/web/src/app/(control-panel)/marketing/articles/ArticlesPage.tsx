'use client';

import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import toast from 'react-hot-toast';
import { URLS } from '@/configs/settingsConfig';
import ArticleReader from '@/components/ArticleReader';
import ArticleHtmlEditor, { articleBodyIsEmpty } from './ArticleHtmlEditor';
import {
	useCreatePlatformArticleMutation,
	useDeletePlatformArticleMutation,
	useGetPlatformArticlesQuery,
	useUpdatePlatformArticleMutation,
	useUploadPlatformArticleImageMutation,
	type PlatformArticle
} from '../MarketingApi';

type FormState = {
	title: string;
	slug: string;
	summary: string;
	body: string;
	cover_image_key: string;
	status: 'draft' | 'published' | 'archived';
};

const EMPTY_FORM: FormState = {
	title: '',
	slug: '',
	summary: '',
	body: '',
	cover_image_key: '',
	status: 'draft'
};

function imageSrc(key?: string | null) {
	if (!key) return null;
	return `${URLS.serverUrl}/images?id=${encodeURIComponent(key)}`;
}

function ArticlesPageContent() {
	const { data, isLoading } = useGetPlatformArticlesQuery();
	const [createArticle, { isLoading: creating }] = useCreatePlatformArticleMutation();
	const [updateArticle, { isLoading: updating }] = useUpdatePlatformArticleMutation();
	const [deleteArticle, { isLoading: deleting }] = useDeletePlatformArticleMutation();
	const [uploadImage, { isLoading: uploading }] = useUploadPlatformArticleImageMutation();
	const [form, setForm] = useState<FormState>(EMPTY_FORM);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [formOpen, setFormOpen] = useState(false);
	const [pendingDelete, setPendingDelete] = useState<PlatformArticle | null>(null);
	const [confirmText, setConfirmText] = useState('');
	const [preview, setPreview] = useState<PlatformArticle | null>(null);

	const rows = useMemo(() => data?.articles ?? [], [data]);
	const saving = creating || updating;

	const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
		setForm((prev) => ({ ...prev, [key]: value }));
	};

	const reset = () => {
		setForm(EMPTY_FORM);
		setEditingId(null);
		setFormOpen(false);
	};

	const startCreate = () => {
		setForm(EMPTY_FORM);
		setEditingId(null);
		setFormOpen(true);
	};

	const edit = (row: PlatformArticle) => {
		setEditingId(row.id);
		setForm({
			title: row.title,
			slug: row.slug,
			summary: row.summary || '',
			body: row.body,
			cover_image_key: row.cover_image_key || '',
			status: (row.status as FormState['status']) || 'draft'
		});
		setFormOpen(true);
	};

	const save = async () => {
		if (!form.title.trim()) {
			toast.error('Title is required');
			return;
		}
		if (articleBodyIsEmpty(form.body)) {
			toast.error('Body is required');
			return;
		}
		const payload = {
			title: form.title.trim(),
			slug: form.slug.trim() || null,
			summary: form.summary.trim() || null,
			body: form.body.trim(),
			cover_image_key: form.cover_image_key || null,
			status: form.status
		};
		try {
			if (editingId) {
				await updateArticle({ id: editingId, body: payload }).unwrap();
				toast.success('Article updated');
			} else {
				await createArticle(payload).unwrap();
				toast.success('Article created');
			}
			reset();
		} catch (err) {
			const message =
				(err as { data?: { message?: string } })?.data?.message || 'Could not save the article.';
			toast.error(message);
		}
	};

	const askDelete = (row: PlatformArticle) => {
		setConfirmText('');
		setPendingDelete(row);
	};

	const closeDelete = () => {
		if (deleting) return;
		setPendingDelete(null);
		setConfirmText('');
	};

	const confirmMatches = Boolean(
		pendingDelete && confirmText.trim() === pendingDelete.title.trim()
	);

	const remove = async () => {
		if (!pendingDelete || !confirmMatches) return;
		const id = pendingDelete.id;
		try {
			await deleteArticle(id).unwrap();
			if (editingId === id) reset();
			setPendingDelete(null);
			setConfirmText('');
			toast.success('Article deleted');
		} catch {
			toast.error('Could not delete the article.');
		}
	};

	const onCover = async (file: File) => {
		const body = new FormData();
		body.append('image', file);
		try {
			const result = await uploadImage(body).unwrap();
			setField('cover_image_key', result.key);
		} catch {
			toast.error('Could not upload the cover image.');
		}
	};

	if (isLoading) return <FuseLoading />;

	const coverPreview = imageSrc(form.cover_image_key);

	return (
		<div className="flex w-full flex-col gap-6 p-6">
			<PageBreadcrumb />
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex flex-col gap-1">
					<Typography variant="h5" fontWeight={800}>
						Articles
					</Typography>
					<Typography color="text.secondary">
						Published articles are readable at <strong>/articles/your-slug</strong>.
					</Typography>
				</div>
				{formOpen || rows.length === 0 ? null : (
					<Button variant="contained" color="secondary" onClick={startCreate}>
						New article
					</Button>
				)}
			</div>

			{formOpen ? (
			<Paper className="flex flex-col gap-4 p-5" variant="outlined">
				<Typography variant="subtitle1" fontWeight={700}>
					{editingId ? 'Edit article' : 'New article'}
				</Typography>
				<div className="grid gap-4 md:grid-cols-2">
					<TextField
						label="Title"
						value={form.title}
						onChange={(e) => setField('title', e.target.value)}
						fullWidth
					/>
					<TextField
						label="Slug"
						placeholder="auto from title if blank"
						value={form.slug}
						onChange={(e) => setField('slug', e.target.value)}
						fullWidth
					/>
				</div>
				<TextField
					label="Summary"
					placeholder="Short line shown under the title"
					value={form.summary}
					onChange={(e) => setField('summary', e.target.value)}
					fullWidth
				/>
				<Box className="flex flex-col gap-1">
					<Typography variant="subtitle2" fontWeight={700}>
						Body
					</Typography>
					<ArticleHtmlEditor
						key={editingId || 'new'}
						value={form.body}
						onChange={(html) => setField('body', html)}
						onUploadImage={async (file) => {
							if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
								toast.error('Use a JPEG, PNG, or WebP image.');
								return null;
							}
							if (file.size > 5 * 1024 * 1024) {
								toast.error('Image must be 5 MB or smaller.');
								return null;
							}
							const body = new FormData();
							body.append('image', file);
							try {
								const result = await uploadImage(body).unwrap();
								return result.key;
							} catch {
								toast.error('Could not upload the image.');
								return null;
							}
						}}
					/>
				</Box>
				<div className="grid items-start gap-4 md:grid-cols-2">
					<TextField
						select
						label="Status"
						value={form.status}
						onChange={(e) => setField('status', e.target.value as FormState['status'])}
						fullWidth
						sx={{
							'& .MuiInputBase-root': { height: 40, minHeight: 40 },
							'& .MuiSelect-select': { display: 'flex', alignItems: 'center' }
						}}
					>
						<MenuItem value="draft">Draft</MenuItem>
						<MenuItem value="published">Published</MenuItem>
						<MenuItem value="archived">Archived</MenuItem>
					</TextField>
					<Box
						sx={{
							position: 'relative',
							display: 'flex',
							alignItems: 'center',
							boxSizing: 'border-box',
							height: 40,
							pl: 1.75,
							pr: 1,
							gap: 1,
							border: '1px solid',
							borderColor: (theme) =>
								theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.23)' : 'rgba(0, 0, 0, 0.23)',
							borderRadius: 1,
							'&:hover': { borderColor: 'text.primary' }
						}}
					>
						<Typography
							component="span"
							sx={{
								position: 'absolute',
								top: 0,
								left: 10,
								transform: 'translateY(-50%)',
								px: 0.5,
								bgcolor: 'background.paper',
								color: 'text.secondary',
								fontSize: '0.75rem',
								lineHeight: 1
							}}
						>
							Cover image
						</Typography>
						<Typography variant="body2" color="text.secondary" noWrap sx={{ flex: 1, minWidth: 0 }}>
							{uploading ? 'Uploading…' : form.cover_image_key ? 'Image selected' : 'JPEG, PNG, or WebP'}
						</Typography>
						<Button
							variant="contained"
							color="secondary"
							size="small"
							component="label"
							disabled={uploading}
							sx={{ flexShrink: 0, height: 32, px: 1.75, whiteSpace: 'nowrap' }}
						>
							{uploading ? 'Uploading…' : form.cover_image_key ? 'Replace' : 'Choose image'}
							<input
								hidden
								type="file"
								accept="image/jpeg,image/png,image/webp"
								onChange={(e) => {
									const file = e.target.files?.[0] || null;
									e.target.value = '';
									if (file) onCover(file);
								}}
							/>
						</Button>
						{form.cover_image_key ? (
							<Button
								size="small"
								color="inherit"
								disabled={uploading}
								onClick={() => setField('cover_image_key', '')}
								sx={{ flexShrink: 0, height: 32, minWidth: 0, px: 1 }}
							>
								Remove
							</Button>
						) : null}
					</Box>
				</div>
				{coverPreview ? (
					<Box
						sx={{
							width: '100%',
							maxWidth: 560,
							aspectRatio: '16 / 9',
							overflow: 'hidden',
							borderRadius: 1.5,
							border: 1,
							borderColor: 'divider'
						}}
					>
						<Box
							component="img"
							src={coverPreview}
							alt="Cover"
							sx={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
						/>
					</Box>
				) : null}
				<Box className="flex gap-2">
					<Button variant="contained" color="secondary" onClick={save} disabled={saving}>
						{saving ? 'Saving…' : editingId ? 'Update article' : 'Create article'}
					</Button>
					<Button color="inherit" onClick={reset} disabled={saving}>
						Cancel
					</Button>
				</Box>
			</Paper>
			) : (
			<div className="flex flex-col gap-3">
				{rows.length === 0 ? (
					<Paper
						variant="outlined"
						className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center"
						sx={{ minHeight: 360 }}
					>
						<Box
							sx={{
								mb: 1,
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								width: 64,
								height: 64,
								borderRadius: '50%',
								bgcolor: 'action.hover',
								color: 'secondary.main'
							}}
						>
							<FuseSvgIcon size={30}>heroicons-outline:document-text</FuseSvgIcon>
						</Box>
						<Typography variant="h6" fontWeight={700}>
							No articles yet
						</Typography>
						<Typography color="text.secondary" sx={{ maxWidth: 440 }}>
							Write a page you can link from an announcement. Published articles open at a public URL
							like /articles/your-slug.
						</Typography>
						<Button variant="contained" color="secondary" onClick={startCreate} sx={{ mt: 2 }}>
							New article
						</Button>
					</Paper>
				) : (
					rows.map((row) => (
						<Paper key={row.id} variant="outlined" className="flex flex-col gap-2 p-4">
							<Box className="flex flex-wrap items-center gap-2">
								<Typography variant="subtitle1" fontWeight={700}>
									{row.title}
								</Typography>
								<Chip size="small" label={row.status} />
								<Typography variant="caption" color="text.secondary">
									/articles/{row.slug}
								</Typography>
							</Box>
							{row.summary ? (
								<Typography variant="body2" color="text.secondary">
									{row.summary}
								</Typography>
							) : null}
							<Box className="flex gap-2">
								<Button size="small" onClick={() => setPreview(row)}>
									Preview
								</Button>
								<Button size="small" onClick={() => edit(row)}>
									Edit
								</Button>
								<Button size="small" color="error" onClick={() => askDelete(row)}>
									Delete
								</Button>
							</Box>
						</Paper>
					))
				)}
			</div>
			)}

			<Dialog open={Boolean(preview)} onClose={() => setPreview(null)} maxWidth="md" fullWidth>
				<DialogTitle>Preview</DialogTitle>
				<DialogContent dividers>
					{preview && preview.status !== 'published' ? (
						<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
							This {preview.status} article is not on the public page yet.
						</Typography>
					) : null}
					{preview ? <ArticleReader article={preview} /> : null}
				</DialogContent>
				<DialogActions className="px-6 py-3">
					<Button onClick={() => setPreview(null)}>Close</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={Boolean(pendingDelete)} onClose={closeDelete} maxWidth="xs" fullWidth>
				<DialogTitle>Delete this article?</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary">
						This removes <strong>{pendingDelete?.title}</strong> and its public page. Type the article title
						to confirm.
					</Typography>
					<TextField
						autoFocus
						fullWidth
						margin="normal"
						label="Article title"
						value={confirmText}
						onChange={(e) => setConfirmText(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === 'Enter' && confirmMatches) void remove();
						}}
						placeholder={pendingDelete?.title}
					/>
				</DialogContent>
				<DialogActions className="px-6 pb-4">
					<Button onClick={closeDelete} disabled={deleting}>
						Cancel
					</Button>
					<Button
						variant="contained"
						color="error"
						disabled={!confirmMatches || deleting}
						onClick={() => void remove()}
					>
						{deleting ? 'Deleting…' : 'Delete article'}
					</Button>
				</DialogActions>
			</Dialog>
		</div>
	);
}

export default function ArticlesPage() {
	return (
		<PlanFeatureGate feature="tenants.directory.view">
			<ArticlesPageContent />
		</PlanFeatureGate>
	);
}
