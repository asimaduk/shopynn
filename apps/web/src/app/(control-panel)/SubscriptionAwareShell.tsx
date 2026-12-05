'use client';

import type { ReactNode } from 'react';
import useUser from '@auth/useUser';
import MainLayout from 'src/components/MainLayout';

/** When the plan is inactive, hide chrome so the shop only sees activation / payment. */
export default function SubscriptionAwareShell({ children }: { children: ReactNode }) {
	const { subscriptionExpired } = useUser();

	return (
		<MainLayout
			navbar={!subscriptionExpired}
			toolbar={!subscriptionExpired}
			footer={false}
			leftSidePanel={!subscriptionExpired}
			rightSidePanel={!subscriptionExpired}
		>
			{children}
		</MainLayout>
	);
}
