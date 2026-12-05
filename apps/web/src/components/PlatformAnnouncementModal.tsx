'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import useUser from '@auth/useUser';
import { URLS } from '@/configs/settingsConfig';
import {
	useGetActivePlatformAnnouncementsQuery,
	type PlatformAnnouncement
} from '@/app/(control-panel)/marketing/MarketingApi';

const modalKey = (id: string) => `shopynn.announcement.modal.seen.${id}`;

function wasModalSeen(id: string) {
	try {
		return localStorage.getItem(modalKey(id)) === '1';
	} catch {
		return false;
	}
}

function markModalSeen(id: string) {
	try {
		localStorage.setItem(modalKey(id), '1');
	} catch {
		/* ignore */
	}
}

function imageSrc(key?: string | null) {
	if (!key) return null;
	return `${URLS.serverUrl}/images?id=${encodeURIComponent(key)}`;
}

/**
 * One-time post-login modal for the latest undismissed critical announcement.
 */
export default function PlatformAnnouncementModal() {
	const { data: user, isGuest, subscriptionExpired } = useUser();
	const skip = Boolean(isGuest || !user || subscriptionExpired);
	const { data } = useGetActivePlatformAnnouncementsQuery(undefined, { skip });
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState<PlatformAnnouncement | null>(null);

	const critical = useMemo(() => {
		const list = data?.announcements || [];
		return list.find((row) => row.severity === 'critical' && !wasModalSeen(row.id)) || null;
	}, [data?.announcements]);

	useEffect(() => {
		if (!critical) {
			setActive(null);
			setOpen(false);
			return;
		}
		setActive(critical);
		setOpen(true);
	}, [critical?.id]);

	const close = useCallback(() => {
		if (active?.id) markModalSeen(active.id);
		setOpen(false);
	}, [active?.id]);

	if (skip || !active) return null;

	const img = imageSrc(active.web_image_key || active.mobile_image_key);

	return (
		<Dialog
			open={open}
			onClose={active.dismissible === false ? undefined : close}
			maxWidth="sm"
			fullWidth
			PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}
		>
			<Box className="relative px-4 pt-4 sm:px-5">
				{active.dismissible !== false ? (
					<IconButton
						aria-label="Close"
						onClick={close}
						size="small"
						sx={{ position: 'absolute', top: 8, right: 8 }}
					>
						<FuseSvgIcon size={20}>heroicons-outline:x-mark</FuseSvgIcon>
					</IconButton>
				) : null}
				<Typography variant="h5" fontWeight={800} className="pr-8">
					{active.title}
				</Typography>
				{active.body ? (
					<Typography color="text.secondary" className="mt-1">
						{active.body}
					</Typography>
				) : null}
			</Box>

			{img ? (
				<Box
					component="img"
					src={img}
					alt=""
					sx={{
						display: 'block',
						width: '100%',
						mt: 2,
						maxHeight: 360,
						objectFit: 'cover'
					}}
				/>
			) : null}

			<DialogContent sx={{ pt: img ? 2 : 1, pb: 1 }}>
				{/* spacing only when no image body already shown */}
			</DialogContent>

			<DialogActions sx={{ px: 2.5, pb: 2.5, gap: 1, flexDirection: 'column', alignItems: 'stretch' }}>
				{active.cta_url ? (
					<Button
						variant="contained"
						color="secondary"
						href={active.cta_url}
						target={/^https?:\/\//i.test(active.cta_url) ? '_blank' : undefined}
						rel={/^https?:\/\//i.test(active.cta_url) ? 'noopener noreferrer' : undefined}
						onClick={close}
						sx={{ borderRadius: 999, py: 1.1, fontWeight: 700 }}
					>
						{active.cta_label || 'Learn more'}
					</Button>
				) : null}
				{active.dismissible !== false ? (
					<Button
						variant="outlined"
						color="inherit"
						onClick={close}
						sx={{ borderRadius: 999, py: 1.1, fontWeight: 700 }}
					>
						Dismiss
					</Button>
				) : null}
			</DialogActions>
		</Dialog>
	);
}
