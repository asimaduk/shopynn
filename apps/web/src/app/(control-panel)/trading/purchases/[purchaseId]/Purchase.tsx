'use client';

import FusePageCarded from '@fuse/core/FusePageCarded';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import { motion } from 'motion/react';
import { SyntheticEvent, useEffect, useMemo, useState } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import Link from '@fuse/core/Link';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';
import FuseLoading from '@fuse/core/FuseLoading';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import FuseTabs from 'src/components/tabs/FuseTabs';
import FuseTab from 'src/components/tabs/FuseTab';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import DetailsTab from './tabs/details/DetailsTab';
import ProductsTab from './tabs/products/ProductsTab';
import { useGetPurchaseQuery } from '../../TradingApi';
import { formatGhsCurrency } from '@/app/(control-panel)/dashboards/analytics/daily-sales/formatGhsCurrency';
import { getPurchasePaymentMeta } from '../purchasePaymentStatus';
import { purchaseReceiptPath } from '@/utils/recordPaths';

/**
 * The purchase.
 */
function Purchase() {
	const routeParams = useParams<{ purchaseId: string }>();
	const { purchaseId } = routeParams;
	const pathname = usePathname();
	const router = useRouter();

	const {
		data: purchase,
		isLoading,
		isError
	} = useGetPurchaseQuery(purchaseId, {
		skip: !purchaseId
	});

	const isMobile = useThemeMediaQuery((_theme) => _theme.breakpoints.down('lg'));

	const [tabValue, setTabValue] = useState('details');

	const paymentMeta = useMemo(
		() => getPurchasePaymentMeta(purchase?.payment_status),
		[purchase?.payment_status]
	);
	const received = Number(purchase?.current_status) === 1;
	const purchaseProducts: Array<{ quantity?: number | string; returned_qty?: number | string }> =
		Array.isArray(purchase?.products) ? purchase.products : [];
	const fullyReturned =
		purchaseProducts.length > 0 &&
		purchaseProducts.every((p) => Number(p.returned_qty || 0) >= Number(p.quantity || 0));

	useEffect(() => {
		if (!purchase?.invoice_number) return;
		const canonical = purchaseReceiptPath(purchase.invoice_number, purchase.id);
		if (decodeURIComponent(pathname) !== decodeURIComponent(canonical)) {
			router.replace(canonical);
		}
	}, [purchase?.id, purchase?.invoice_number, pathname, router]);

	/**
	 * Tab Change
	 */
	function handleTabChange(event: SyntheticEvent, value: string) {
		setTabValue(value);
	}

	if (isLoading) {
		return <FuseLoading />;
	}

	if (isError) {
		return (
			<motion.div
				initial={{ opacity: 0 }}
				animate={{ opacity: 1, transition: { delay: 0.1 } }}
				className="flex flex-col flex-1 items-center justify-center h-full"
			>
				<Typography
					color="text.secondary"
					variant="h5"
				>
					There is no such purchase!
				</Typography>
				<Button
					className="mt-6"
					component={Link}
					variant="outlined"
					to="/trading/purchases"
					color="inherit"
				>
					Go to purchases page
				</Button>
			</motion.div>
		);
	}

	return (
		<FusePageCarded
			header={
				purchase && (
					<div className="flex flex-1 flex-col py-8 gap-4">
						<motion.div
							initial={{ x: 20, opacity: 0 }}
							animate={{ x: 0, opacity: 1, transition: { delay: 0.3 } }}
						>
							<PageBreadcrumb className="mb-2" currentTitle={purchase.invoice_number} />
						</motion.div>

						<motion.div
							initial={{ opacity: 0, y: 8 }}
							animate={{ opacity: 1, y: 0, transition: { delay: 0.25 } }}
						>
							<Box
								sx={{
									backgroundColor: fullyReturned ? '#6b7280' : paymentMeta.bannerBg,
									borderRadius: 2,
									px: 2.5,
									py: 2,
									display: 'flex',
									alignItems: 'center',
									justifyContent: 'space-between',
									gap: 2,
									color: '#fff'
								}}
							>
								<div>
									<Typography className="text-xl font-semibold text-white">
										{fullyReturned ? 'Returned to supplier' : paymentMeta.bannerLabel(received)}
									</Typography>
									<Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.9)', mt: 0.5 }}>
										{(purchase.attendant || purchase.receiver_name)
											? `${purchase.attendant || purchase.receiver_name} · ${new Date(purchase.created_at).toLocaleString()}`
											: new Date(purchase.created_at).toLocaleString()}
									</Typography>
								</div>
								<FuseSvgIcon size={36} sx={{ color: '#fff' }}>
									{paymentMeta.icon}
								</FuseSvgIcon>
							</Box>
						</motion.div>

						<div className='flex flex-col gap-3 sm:flex-row sm:justify-between'>
							<motion.div
								initial={{ x: -20, opacity: 0 }}
								animate={{ x: 0, opacity: 1, transition: { delay: 0.3 } }}
								className='w-full sm:w-1/2 min-w-0'
							>
								<Typography className="text-2xl truncate font-semibold">
									Invoice no. {purchase.invoice_number}
								</Typography>
								<Typography
									className="font-medium truncate"
								>
									{purchase.supplier}
								</Typography>
							</motion.div>

							<motion.div
								initial={{ x: -20, opacity: 0 }}
								animate={{ x: 0, opacity: 1, transition: { delay: 0.3 } }}
								className='w-full sm:w-1/2 flex sm:justify-end'
							>
								<div>
									<Typography className="text-2xl text-right truncate font-semibold">
										{formatGhsCurrency(Number(purchase.total_amount ?? 0), 2, 2)}
									</Typography>
									<Typography
										className="font-medium text-right"
									>
										{formatGhsCurrency(Number(purchase.discount_amount ?? 0), 2, 2)}
									</Typography>
									<Typography
										className='font-medium text-right'>
										{purchase.number_of_items} item(s)
									</Typography>
									{!fullyReturned && (
									<div className="flex justify-end mt-2">
										<Button
											component={Link}
											to={`/trading/purchases/returns/new?purchaseId=${purchase.id}`}
											variant="outlined"
											size="small"
											startIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-uturn-left</FuseSvgIcon>}
										>
											Return to supplier
										</Button>
									</div>
									)}
								</div>
							</motion.div>
						</div>
					</div>
				)
			}
			content={
				<div className="p-4 sm:p-6 w-full">
					<FuseTabs
						className="mb-8"
						value={tabValue}
						onChange={handleTabChange}
					>
						<FuseTab
							value="details"
							label="Purchase Details"
						/>
						<FuseTab
							value="products"
							label="Products"
						/>
					</FuseTabs>
					{purchase && (
						<>
							{tabValue === 'details' && <DetailsTab purchase={purchase} />}
							{tabValue === 'products' && <ProductsTab purchase={purchase} />}
						</>
					)}
				</div>
			}
			scroll={isMobile ? 'normal' : 'content'}
		/>
	);
}

export default Purchase;
