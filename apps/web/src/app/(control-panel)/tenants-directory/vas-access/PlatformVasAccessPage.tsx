'use client';

import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import Button from '@mui/material/Button';
import Switch from '@mui/material/Switch';
import FormControlLabel from '@mui/material/FormControlLabel';
import Alert from '@mui/material/Alert';
import FuseLoading from '@fuse/core/FuseLoading';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import {
	useGetPlatformVasAccessQuery,
	useUpdatePlatformVasAccessMutation
} from '../../billing/SubscriptionApi';
import toast from 'react-hot-toast';

function PlatformVasAccessPageContent() {
	const { data, isLoading, refetch } = useGetPlatformVasAccessQuery();
	const [update, { isLoading: saving }] = useUpdatePlatformVasAccessMutation();
	const [enabled, setEnabled] = useState(true);

	useEffect(() => {
		if (!data) return;
		setEnabled(Boolean(data.enabled));
	}, [data]);

	const handleSave = async () => {
		try {
			await update({ enabled }).unwrap();
			toast.success(enabled ? 'Quick Vend enabled platform-wide.' : 'Quick Vend disabled platform-wide.');
			refetch();
		} catch (err: any) {
			toast.error(err?.data?.message || 'Could not save');
		}
	};

	return (
		<>
			<Box className="flex h-full w-full flex-auto flex-col px-4 pb-8 pt-6 sm:px-6 sm:pt-8">
				<PageBreadcrumb className="mb-4" />
				<Typography component="h1" className="text-3xl font-extrabold tracking-tight">
					Quick Vend (platform)
				</Typography>
				<Typography variant="body2" color="text.secondary" className="mb-4 mt-1 max-w-2xl">
					Global kill switch for Quick Vend across every shop. When off, shops lose Quick Vend in the UI
					and cannot vend — even if a shop was enabled individually. Per-shop and per-service controls stay
					in each shop’s Tenants directory detail. Super admin only.
				</Typography>

				{isLoading ? (
					<FuseLoading />
				) : (
					<Paper variant="outlined" className="max-w-md p-4">
						<FormControlLabel
							control={<Switch checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />}
							label={enabled ? 'Enabled platform-wide' : 'Disabled platform-wide'}
						/>
						<Alert severity={enabled ? 'info' : 'warning'} className="mt-3">
							{enabled
								? 'Shops still need their own Quick Vend switch turned on before they can sell.'
								: 'All shops are blocked from Quick Vend until you turn this back on.'}
						</Alert>
						<Button className="mt-4" variant="contained" disabled={saving} onClick={handleSave}>
							{saving ? 'Saving…' : 'Save'}
						</Button>
					</Paper>
				)}
			</Box>
		</>
	);
}

export default function PlatformVasAccessPage() {
	return (
		<PlanFeatureGate requiredFeatures={['tenants.directory.view']} requiredPermissions={['tenants.directory.view']}>
			<PlatformVasAccessPageContent />
		</PlanFeatureGate>
	);
}
