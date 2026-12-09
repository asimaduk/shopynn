'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import Link from 'next/link';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import useUser from '@auth/useUser';
import { hasFeatureAndPermission, hasPermissionCodes } from '@auth/permissions';
import { useGetCompanyProfileQuery } from '../../company-profile/CompanyProfileApi';
import { useGetWarehousesQuery } from '../../setups/stores/WarehouseApi';
import { normalizeWarehousePrinterType } from '../../setups/stores/models/WarehouseModel';
import QuickVendPanel from '../newsale/QuickVendPanel';

export default function QuickVendPage() {
	const { data: user } = useUser();
	const canVend = hasFeatureAndPermission(user, 'vas.vend', undefined, 'vas.vend');
	const canViewWallet = hasFeatureAndPermission(user, 'vas.wallet.view', undefined, 'vas.wallet.view');
	const canVendPermission = hasPermissionCodes(user, 'vas.vend');
	const { data: companyProfile } = useGetCompanyProfileQuery(undefined, {
		skip: !canVend
	});
	const { data: warehouses } = useGetWarehousesQuery(undefined, { skip: !canVend });

	const warehouseId =
		(user as { warehouse_id?: string; warehouse?: { id?: string } } | undefined)?.warehouse_id ||
		(user as { warehouse?: { id?: string } } | undefined)?.warehouse?.id;
	const warehouseRow = Array.isArray(warehouses)
		? warehouses.find((w: { id?: string }) => String(w?.id) === String(warehouseId))
		: null;
	const printerType = normalizeWarehousePrinterType(
		(warehouseRow as { printer_type?: string } | null)?.printer_type ||
			(user as { warehouse?: { printer_type?: string } } | undefined)?.warehouse?.printer_type
	);

	return (
		<Box className="flex w-full flex-col gap-4 p-3 pb-10 md:p-5 md:pb-12" data-tour="quick-vend">
			<Box className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
				<Box>
					<PageBreadcrumb className="mb-1" />
					<Typography
						component="h1"
						variant="h4"
						className="font-extrabold tracking-tight"
						sx={{ letterSpacing: '-0.02em' }}
					>
						Quick Vend
					</Typography>
					<Typography variant="body2" color="text.secondary" className="mt-0.5 max-w-xl">
						Airtime, data, ECG, TV and utility top-ups — confirm before float is debited.
					</Typography>
				</Box>
				{canViewWallet ? (
					<Box className="flex flex-wrap gap-1.5">
						<Button
							component={Link}
							href="/trading/vas-transactions"
							size="small"
							variant="outlined"
							startIcon={<FuseSvgIcon size={16}>heroicons-outline:queue-list</FuseSvgIcon>}
							sx={{ textTransform: 'none', borderRadius: 2, fontWeight: 600 }}
						>
							Transactions
						</Button>
						<Button
							component={Link}
							href="/trading/vas-wallet"
							size="small"
							variant="outlined"
							startIcon={<FuseSvgIcon size={16}>heroicons-outline:wallet</FuseSvgIcon>}
							sx={{ textTransform: 'none', borderRadius: 2, fontWeight: 600 }}
						>
							Float wallet
						</Button>
					</Box>
				) : null}
			</Box>

			{canVend ? (
				<QuickVendPanel
					companyName={
						(companyProfile as { name?: string } | undefined)?.name ||
						(user as { company?: { name?: string } })?.company?.name
					}
					canThermalPrint={printerType === 'thermal' || printerType === 'any'}
				/>
			) : (
				<Typography color="text.secondary">
					{canVendPermission
						? 'Quick Vend is not enabled for this shop. Ask Shopynn support to turn it on.'
						: 'Quick Vend is not available on your role or plan.'}
				</Typography>
			)}
		</Box>
	);
}
