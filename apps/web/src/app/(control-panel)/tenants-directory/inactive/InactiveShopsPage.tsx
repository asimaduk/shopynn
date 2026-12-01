'use client';

import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import toast from 'react-hot-toast';
import {
	useCreateTenantEngagementNoteMutation,
	useGetInactiveTenantsQuery,
	useGetTenantEngagementNotesQuery,
	type InactiveTenantRow
} from '../TenantsDirectoryApi';
import { formatDate } from '../../merchants/merchantFormatters';

type SegmentFilter =
	| 'all'
	| 'quiet'
	| 'never_activated'
	| 'expired_recent'
	| 'expiring_soon'
	| 'cold_login';

const SEGMENT_META: Record<
	SegmentFilter,
	{ label: string; hint: string; icon: string }
> = {
	all: {
		label: 'All at risk',
		hint: 'Any inactive signal',
		icon: 'heroicons-outline:queue-list'
	},
	quiet: {
		label: 'Went quiet',
		hint: 'Had sales, then stopped',
		icon: 'heroicons-outline:pause-circle'
	},
	never_activated: {
		label: 'Never activated',
		hint: 'No first sale yet',
		icon: 'heroicons-outline:rocket-launch'
	},
	expired_recent: {
		label: 'Recently expired',
		hint: 'Plan lapsed recently',
		icon: 'heroicons-outline:exclamation-triangle'
	},
	expiring_soon: {
		label: 'Expiring soon',
		hint: 'Active plan ending soon',
		icon: 'heroicons-outline:clock'
	},
	cold_login: {
		label: 'Cold login',
		hint: 'No recent staff login',
		icon: 'heroicons-outline:user-minus'
	}
};

function segmentLabel(id?: string | null) {
	if (!id) return '—';
	return SEGMENT_META[id as SegmentFilter]?.label || id;
}

function InactiveShopsPageContent() {
	const [segment, setSegment] = useState<SegmentFilter>('all');
	const [search, setSearch] = useState('');
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [reasonTag, setReasonTag] = useState('unreachable');
	const [note, setNote] = useState('');
	const [channel, setChannel] = useState('call');

	const { data, isLoading, isFetching, refetch } = useGetInactiveTenantsQuery({
		segment,
		q: search.trim() || undefined
	});
	const { data: notes = [], refetch: refetchNotes } = useGetTenantEngagementNotesQuery(selectedId || '', {
		skip: !selectedId
	});
	const [createNote, { isLoading: savingNote }] = useCreateTenantEngagementNoteMutation();

	const tenants = data?.tenants ?? [];
	const reasonTags = data?.reason_tags ?? [];
	const counts = data?.counts ?? {};
	const selected = useMemo(
		() => tenants.find((t) => t.id === selectedId) || null,
		[tenants, selectedId]
	);

	const saveNote = async () => {
		if (!selectedId) return;
		try {
			await createNote({
				tenantId: selectedId,
				reason_tag: reasonTag,
				note: note.trim() || undefined,
				contact_channel: channel
			}).unwrap();
			setNote('');
			toast.success('Contact note saved');
			refetchNotes();
			refetch();
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Could not save note');
		}
	};

	return (
		<Box className="flex h-full w-full flex-auto flex-col px-4 pb-8 pt-6 sm:px-6 sm:pt-8">
			<PageBreadcrumb className="mb-4" />

			<Box className="mb-4 flex flex-wrap items-start justify-between gap-3">
				<Box className="min-w-0 max-w-2xl">
					<Typography component="h1" className="text-3xl font-extrabold tracking-tight">
						Inactive shops
					</Typography>
					<Typography variant="body2" color="text.secondary" className="mt-1">
						Find quiet or expired shops, contact them, and log why they slowed down or left.
					</Typography>
				</Box>
				<Tooltip title="Refresh">
					<span>
						<IconButton onClick={() => refetch()} disabled={isFetching} aria-label="Refresh">
							<FuseSvgIcon size={22}>heroicons-outline:arrow-path</FuseSvgIcon>
						</IconButton>
					</span>
				</Tooltip>
			</Box>

			<Alert severity="info" className="mb-4">
				Default thresholds: quiet / cold login = {data?.thresholds?.quiet_days ?? 14} days · expiring soon ={' '}
				{data?.thresholds?.expiring_days ?? 3} days · recently expired ={' '}
				{data?.thresholds?.expired_recent_days ?? 14} days. Demo shops are excluded. Use Broadcast for
				segmented outreach.
			</Alert>

			<TextField
				size="small"
				placeholder="Search shop, email, phone…"
				value={search}
				onChange={(e) => setSearch(e.target.value)}
				className="mb-3"
				sx={{ maxWidth: 360 }}
			/>

			<Paper
				elevation={0}
				className="mb-4"
				sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1 }}
			>
				<ToggleButtonGroup
					exclusive
					fullWidth
					size="small"
					value={segment}
					onChange={(_e, next: SegmentFilter | null) => {
						if (next) {
							setSegment(next);
							setSelectedId(null);
						}
					}}
					sx={{
						display: 'grid',
						gridTemplateColumns: {
							xs: '1fr',
							sm: '1fr 1fr',
							md: '1fr 1fr 1fr',
							lg: 'repeat(6, 1fr)'
						},
						gap: 0.5,
						'& .MuiToggleButton-root': {
							border: 0,
							borderRadius: 1.5,
							textTransform: 'none',
							py: 1.25,
							px: 1.5,
							alignItems: 'flex-start',
							justifyContent: 'flex-start'
						}
					}}
				>
					{(Object.keys(SEGMENT_META) as SegmentFilter[]).map((id) => (
						<ToggleButton key={id} value={id}>
							<Box className="flex w-full items-start gap-2 text-left">
								<FuseSvgIcon size={18} className="mt-0.5 shrink-0">
									{SEGMENT_META[id].icon}
								</FuseSvgIcon>
								<Box className="min-w-0 flex-1">
									<Box className="flex items-center gap-1.5">
										<Typography variant="body2" fontWeight={700} component="span">
											{SEGMENT_META[id].label}
										</Typography>
										<Chip
											size="small"
											label={counts[id] ?? 0}
											sx={{
												height: 20,
												'& .MuiChip-label': { px: 0.75, fontSize: 11, fontWeight: 700 }
											}}
										/>
									</Box>
									<Typography variant="caption" color="text.secondary" className="block leading-snug">
										{SEGMENT_META[id].hint}
									</Typography>
								</Box>
							</Box>
						</ToggleButton>
					))}
				</ToggleButtonGroup>
			</Paper>

			{isLoading ? (
				<Box className="flex min-h-[200px] items-center justify-center">
					<FuseLoading />
				</Box>
			) : (
				<Box className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
					<Box className="flex flex-col gap-3 min-w-0">
						{tenants.length === 0 ? (
							<Paper
								elevation={0}
								sx={{ border: 1, borderColor: 'divider', borderRadius: 2, px: 3, py: 6, textAlign: 'center' }}
							>
								<Typography fontWeight={700}>No shops in this segment</Typography>
								<Typography variant="body2" color="text.secondary" className="mt-1">
									Try another filter or widen search.
								</Typography>
							</Paper>
						) : (
							tenants.map((row: InactiveTenantRow) => {
								const active = row.id === selectedId;
								return (
									<Paper
										key={row.id}
										elevation={0}
										onClick={() => setSelectedId(row.id)}
										sx={{
											border: 1,
											borderColor: active ? 'primary.main' : 'divider',
											borderRadius: 2,
											p: 2.5,
											cursor: 'pointer',
											bgcolor: active ? 'action.selected' : 'background.paper'
										}}
									>
										<Box className="flex flex-wrap items-start justify-between gap-2">
											<Box className="min-w-0">
												<Typography fontWeight={700} className="truncate text-lg">
													{row.name || row.organization || 'Unnamed shop'}
												</Typography>
												<Typography variant="body2" color="text.secondary">
													{[row.owner_name, row.owner_phone || row.phone, row.owner_email || row.email]
														.filter(Boolean)
														.join(' · ') || 'No owner contact'}
												</Typography>
											</Box>
											<Chip
												size="small"
												label={segmentLabel(row.primary_segment)}
												color={
													row.primary_segment === 'expired_recent'
														? 'error'
														: row.primary_segment === 'expiring_soon'
															? 'warning'
															: 'default'
												}
											/>
										</Box>
										<Divider className="my-2" />
										<Box className="grid gap-1 sm:grid-cols-2">
											<Typography variant="caption" color="text.secondary">
												Last sale: {row.last_sale_at ? formatDate(row.last_sale_at) : 'Never'}
												{row.sale_count != null ? ` · ${row.sale_count} sales` : ''}
											</Typography>
											<Typography variant="caption" color="text.secondary">
												Last login: {row.last_login_at ? formatDate(row.last_login_at) : '—'}
											</Typography>
											<Typography variant="caption" color="text.secondary">
												Plan: {row.subscription_name || '—'} ({row.subscription_status || '—'})
											</Typography>
											<Typography variant="caption" color="text.secondary">
												Ends: {row.subscription_end_at ? formatDate(row.subscription_end_at) : '—'}
											</Typography>
											{row.latest_reason_tag ? (
												<Typography variant="caption" color="text.secondary" className="sm:col-span-2">
													Last why: {row.latest_reason_tag}
													{row.latest_contacted_at ? ` · ${formatDate(row.latest_contacted_at)}` : ''}
												</Typography>
											) : null}
										</Box>
									</Paper>
								);
							})
						)}
					</Box>

					<Paper
						elevation={0}
						sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2.5, alignSelf: 'start' }}
					>
						{!selected ? (
							<Typography color="text.secondary">Select a shop to log a contact reason.</Typography>
						) : (
							<>
								<Typography fontWeight={700} className="mb-1">
									Log why — {selected.name || selected.organization}
								</Typography>
								<Typography variant="body2" color="text.secondary" className="mb-3">
									After you call or message them, capture the reason so patterns are visible.
								</Typography>
								<Box className="flex flex-col gap-2 mb-3">
									<TextField
										select
										size="small"
										label="Reason"
										value={reasonTag}
										onChange={(e) => setReasonTag(e.target.value)}
									>
										{(reasonTags.length
											? reasonTags
											: [{ id: 'other', label: 'Other' }]
										).map((tag) => (
											<MenuItem key={tag.id} value={tag.id}>
												{tag.label}
											</MenuItem>
										))}
									</TextField>
									<TextField
										select
										size="small"
										label="Channel"
										value={channel}
										onChange={(e) => setChannel(e.target.value)}
									>
										<MenuItem value="call">Call</MenuItem>
										<MenuItem value="whatsapp">WhatsApp</MenuItem>
										<MenuItem value="sms">SMS</MenuItem>
										<MenuItem value="email">Email</MenuItem>
										<MenuItem value="in_person">In person</MenuItem>
										<MenuItem value="other">Other</MenuItem>
									</TextField>
									<Box>
										<Typography
											component="label"
											htmlFor="inactive-shop-notes"
											variant="body2"
											color="text.secondary"
											sx={{ display: 'block', mb: 0.75 }}
										>
											Notes
										</Typography>
										<TextField
											id="inactive-shop-notes"
											multiline
											minRows={4}
											fullWidth
											size="small"
											value={note}
											onChange={(e) => setNote(e.target.value)}
											placeholder="What did they say?"
											sx={{
												// Fuse sizeSmall pins InputBase height and clips TextareaAutosize.
												'& .MuiInputBase-root.MuiInputBase-multiline': {
													height: 'auto !important',
													minHeight: 32,
													alignItems: 'flex-start',
													py: 1.25
												}
											}}
										/>
									</Box>
									<Button variant="contained" disabled={savingNote} onClick={saveNote}>
										Save contact note
									</Button>
								</Box>
								<Divider className="mb-3" />
								<Typography fontWeight={600} className="mb-2">
									History
								</Typography>
								{notes.length === 0 ? (
									<Typography variant="body2" color="text.secondary">
										No notes yet.
									</Typography>
								) : (
									<Box className="flex flex-col gap-2 max-h-[360px] overflow-y-auto">
										{notes.map((n) => (
											<Box
												key={n.id}
												sx={{ border: 1, borderColor: 'divider', borderRadius: 1.5, p: 1.5 }}
											>
												<Typography variant="body2" fontWeight={600}>
													{n.reason_tag}
													{n.contact_channel ? ` · ${n.contact_channel}` : ''}
												</Typography>
												<Typography variant="caption" color="text.secondary" display="block">
													{formatDate(n.contacted_at)}
													{n.created_by_first_name
														? ` · ${n.created_by_first_name} ${n.created_by_last_name || ''}`
														: ''}
												</Typography>
												{n.note ? (
													<Typography variant="body2" className="mt-1">
														{n.note}
													</Typography>
												) : null}
											</Box>
										))}
									</Box>
								)}
							</>
						)}
					</Paper>
				</Box>
			)}
		</Box>
	);
}

export default function InactiveShopsPage() {
	return (
		<PlanFeatureGate requiredFeatures={['tenants.directory.view']} requiredPermissions={['tenants.directory.view']}>
			<InactiveShopsPageContent />
		</PlanFeatureGate>
	);
}
