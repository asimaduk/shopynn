'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useSession } from 'next-auth/react';
import useUser from '@auth/useUser';
import { canManageSubscription } from '@auth/permissions';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import SubscriptionSection from '../apps/profile/billing/SubscriptionSection';

/**
 * Locked-shop landing: pay first, no tour, no sidebar browsing.
 */
export default function ActivateSubscriptionPage() {
	const { data: session } = useSession();
	const { data: user, subscriptionExpired, signOut } = useUser();
	const canPay = canManageSubscription(user, { allowWhenSubscriptionExpired: subscriptionExpired });

	if (user == null) return <FuseLoading />;

	return (
		<Box className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-8 sm:px-6 sm:py-12">
			<Paper className="rounded-2xl p-6 shadow-sm sm:p-8">
				<Box className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
					<Box className="min-w-0">
						<Typography className="text-xs font-semibold uppercase tracking-widest text-gray-500">
							Shopynn
						</Typography>
						<Typography variant="h4" className="mt-2 font-semibold tracking-tight">
							Activate your shop
						</Typography>
						<Typography color="text.secondary" className="mt-2 max-w-xl">
							Your account is ready. Complete payment to unlock sales, stock, and the rest of Shopynn.
						</Typography>
					</Box>
					<Button
						variant="outlined"
						color="inherit"
						onClick={() => void signOut()}
						startIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-right-on-rectangle</FuseSvgIcon>}
						className="shrink-0"
					>
						Sign out
					</Button>
				</Box>

				{subscriptionExpired ? (
					<Alert severity="warning" className="mt-5 rounded-xl">
						{session?.subscriptionErrorMessage ||
							'Subscription is not active. Make payment below to continue.'}
					</Alert>
				) : null}

				{!canPay ? (
					<Alert severity="info" className="mt-5 rounded-xl">
						Ask the shop owner to activate the plan. Staff accounts cannot start payment.
					</Alert>
				) : null}
			</Paper>

			{canPay ? <SubscriptionSection /> : null}
		</Box>
	);
}
