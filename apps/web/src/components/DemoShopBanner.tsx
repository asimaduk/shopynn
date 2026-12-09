'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import useUser from '@auth/useUser';
import { marketingSiteUrl } from '@/@auth/signOutUrl';

/**
 * Persistent notice when signed into the shared Shopynn Demo Store.
 */
export default function DemoShopBanner() {
	const { signOut, isGuest, isDemo } = useUser();

	if (isGuest || !isDemo) return null;

	const startUrl = marketingSiteUrl('/start-trial');

	return (
		<Alert
			severity="info"
			icon={false}
			className="rounded-none"
			sx={{
				py: 0.75,
				px: { xs: 1.5, sm: 2 },
				alignItems: { xs: 'flex-start', sm: 'center' },
				'& .MuiAlert-message': {
					width: '100%',
					py: 0.25,
					minWidth: 0
				}
			}}
		>
			<Box className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
				<Box className="min-w-0">
					<Typography variant="body2" className="font-semibold leading-snug">
						Live demo — explore freely; data resets nightly
					</Typography>
					<Typography variant="caption" color="text.secondary" className="block leading-snug">
						Uploads, staff admin, MoMo, and withdrawals are disabled. Ready for your own shop?
					</Typography>
				</Box>
				<Box className="flex shrink-0 flex-wrap items-center gap-1.5">
					<Button
						component="a"
						href={startUrl}
						target="_blank"
						rel="noopener noreferrer"
						variant="contained"
						size="small"
						color="primary"
						startIcon={<FuseSvgIcon size={16}>heroicons-outline:rocket-launch</FuseSvgIcon>}
						sx={{
							textTransform: 'none',
							fontWeight: 700,
							borderRadius: 2,
							boxShadow: 'none',
							whiteSpace: 'nowrap'
						}}
					>
						Start free shop
					</Button>
					<Button
						color="inherit"
						size="small"
						onClick={() => signOut()}
						sx={{ textTransform: 'none', fontWeight: 600 }}
					>
						Sign out
					</Button>
				</Box>
			</Box>
		</Alert>
	);
}
