'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import AuthGuardRedirect from '@auth/AuthGuardRedirect';

function CallbackBody() {
	const params = useSearchParams();
	const reference = params.get('reference') || params.get('trxref') || '';

	return (
		<Box className="flex min-h-screen items-center justify-center p-6">
			<Paper elevation={0} className="max-w-md p-8 text-center" sx={{ border: '1px solid', borderColor: 'divider' }}>
				<Typography variant="h5" className="font-extrabold">
					Payment received
				</Typography>
				<Typography color="text.secondary" className="mt-3">
					Show this screen to the cashier. The sale finishes on the till once the payment is confirmed.
				</Typography>
				{reference ? (
					<Typography variant="body2" className="mt-4 font-medium">
						Reference {reference}
					</Typography>
				) : null}
			</Paper>
		</Box>
	);
}

export default function PaymentCallbackPage() {
	return (
		<AuthGuardRedirect auth={[]}>
			<Suspense>
				<CallbackBody />
			</Suspense>
		</AuthGuardRedirect>
	);
}
