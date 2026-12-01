'use client';

import { useMemo, useState } from 'react';
import GlobalStyles from '@mui/material/GlobalStyles';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import FuseLoading from '@fuse/core/FuseLoading';
import {
	useGetBillingCatalogQuery,
	type BillingCatalogItem
} from '../billing/BillingCatalogApi';
import '../billing/BillingCatalogApi';
import BillingCatalogDetailDialog from './BillingCatalogDetailDialog';
import BillingCatalogEditDialog from './BillingCatalogEditDialog';
import BillingCatalogHeader from './BillingCatalogHeader';
import BillingCatalogTable from './BillingCatalogTable';

type CatalogTab = 'all' | 'subscription_monthly' | 'onboarding' | 'addon';

export default function BillingCatalogAdminPage() {
	const { data, isLoading, isFetching, refetch } = useGetBillingCatalogQuery({
		grouped: false,
		activeOnly: false
	});
	const items = (data && 'items' in data ? data.items : []) ?? [];

	const [tab, setTab] = useState<CatalogTab>('all');
	const [detailItem, setDetailItem] = useState<BillingCatalogItem | null>(null);
	const [detailOpen, setDetailOpen] = useState(false);
	const [editOpen, setEditOpen] = useState(false);

	const counts = useMemo(() => {
		const byType = {
			subscription_monthly: 0,
			onboarding: 0,
			addon: 0
		};
		let active = 0;
		for (const item of items) {
			if (item.is_active) active += 1;
			if (item.item_type in byType) {
				byType[item.item_type as keyof typeof byType] += 1;
			}
		}
		return { ...byType, active, total: items.length };
	}, [items]);

	const rows = useMemo(() => {
		const filtered =
			tab === 'all' ? items : items.filter((item) => item.item_type === tab);
		return [...filtered].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
	}, [items, tab]);

	const openDetail = (row: BillingCatalogItem) => {
		setDetailItem(row);
		setDetailOpen(true);
		setEditOpen(false);
	};

	const closeDetail = () => {
		setDetailOpen(false);
		setDetailItem(null);
	};

	const openEditFromDetail = () => {
		setDetailOpen(false);
		setEditOpen(true);
	};

	const closeEdit = () => {
		setEditOpen(false);
		if (detailItem) {
			setDetailOpen(true);
		}
	};

	const handleSaved = () => {
		refetch();
		setEditOpen(false);
		setDetailOpen(false);
		setDetailItem(null);
	};

	if (isLoading) {
		return (
			<Box className="flex min-h-[320px] items-center justify-center p-8">
				<FuseLoading />
			</Box>
		);
	}

	return (
		<>
			<GlobalStyles
				styles={() => ({
					'#root': {
						maxHeight: '100vh'
					}
				})}
			/>
			<div className="w-full h-full flex flex-col px-4">
				<BillingCatalogHeader
					itemCount={counts.total}
					activeCount={counts.active}
					isLoading={isFetching}
					refreshing={isFetching}
					onRefresh={() => refetch()}
				/>

				<Typography color="text.secondary" className="mb-3 max-w-2xl text-sm">
					Subscription, go-live, and add-on prices in GHS. Open an item to review details, then edit from
					there. Changes apply to new quotes immediately.
				</Typography>

				<Paper
					className="flex flex-auto flex-col overflow-hidden rounded-t-lg shadow-1 rounded-b-none"
					elevation={0}
				>
					<Tabs
						value={tab}
						onChange={(_, v: CatalogTab) => setTab(v)}
						className="border-b border-divider px-2"
						variant="scrollable"
						scrollButtons="auto"
					>
						<Tab value="all" label={`All (${counts.total})`} />
						<Tab value="subscription_monthly" label={`Subscriptions (${counts.subscription_monthly})`} />
						<Tab value="onboarding" label={`Go-live (${counts.onboarding})`} />
						<Tab value="addon" label={`Add-ons (${counts.addon})`} />
					</Tabs>

					<div className="flex flex-auto flex-col min-h-0">
						<BillingCatalogTable
							data={rows}
							isLoading={isFetching}
							onView={openDetail}
							embedded
						/>
					</div>
				</Paper>
			</div>

			<BillingCatalogDetailDialog
				open={detailOpen}
				item={detailItem}
				onClose={closeDetail}
				onEdit={openEditFromDetail}
			/>
			<BillingCatalogEditDialog
				open={editOpen}
				item={detailItem}
				onClose={closeEdit}
				onSaved={handleSaved}
			/>
		</>
	);
}
