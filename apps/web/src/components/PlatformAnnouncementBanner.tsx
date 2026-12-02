'use client';

import { useCallback, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import useUser from '@auth/useUser';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import {
	useGetActivePlatformAnnouncementsQuery,
	type PlatformAnnouncement
} from '@/app/(control-panel)/marketing/MarketingApi';

const bannerKey = (id: string) => `shopynn.announcement.banner.dismissed.${id}`;

function isBannerDismissed(id: string) {
	try {
		return localStorage.getItem(bannerKey(id)) === '1';
	} catch {
		return false;
	}
}

function dismissBanner(id: string) {
	try {
		localStorage.setItem(bannerKey(id), '1');
	} catch {
		/* ignore */
	}
}

/**
 * Persistent top strip for the latest undismissed active announcement.
 */
export default function PlatformAnnouncementBanner() {
	const { data: user, isGuest } = useUser();
	const skip = Boolean(isGuest || !user);
	const { data } = useGetActivePlatformAnnouncementsQuery(undefined, { skip });
	const [dismissedIds, setDismissedIds] = useState<Record<string, true>>({});

	const announcement = useMemo(() => {
		const list = data?.announcements || [];
		return (
			list.find((row: PlatformAnnouncement) => {
				if (dismissedIds[row.id]) return false;
				if (row.dismissible === false) return true;
				return !isBannerDismissed(row.id);
			}) || null
		);
	}, [data?.announcements, dismissedIds]);

	const onDismiss = useCallback(() => {
		if (!announcement) return;
		dismissBanner(announcement.id);
		setDismissedIds((prev) => ({ ...prev, [announcement.id]: true }));
	}, [announcement]);

	if (skip || !announcement) return null;

	const severity = announcement.severity === 'critical' ? 'warning' : 'info';

	return (
		<Alert
			severity={severity}
			className="rounded-none"
			sx={{
				py: 0.5,
				alignItems: { xs: 'flex-start', sm: 'center' },
				'& .MuiAlert-message': {
					py: 0.75,
					fontSize: '0.8125rem',
					minWidth: 0,
					flex: '1 1 auto'
				},
				'& .MuiAlert-action': {
					pt: { xs: 0.5, sm: 0.25 },
					mr: 0,
					ml: 1,
					alignItems: 'center',
					flexWrap: 'wrap',
					gap: 0.5
				}
			}}
			action={
				<>
					{announcement.cta_url ? (
						<Button
							color="inherit"
							size="small"
							href={announcement.cta_url}
							target={/^https?:\/\//i.test(announcement.cta_url) ? '_blank' : undefined}
							rel={/^https?:\/\//i.test(announcement.cta_url) ? 'noopener noreferrer' : undefined}
						>
							{announcement.cta_label || 'Open'}
						</Button>
					) : null}
					{announcement.dismissible !== false ? (
						<IconButton color="inherit" size="small" aria-label="Dismiss announcement" onClick={onDismiss}>
							<FuseSvgIcon size={18}>heroicons-outline:x-mark</FuseSvgIcon>
						</IconButton>
					) : null}
				</>
			}
		>
			<strong>{announcement.title}</strong>
			{announcement.body ? ` — ${announcement.body}` : ''}
		</Alert>
	);
}
