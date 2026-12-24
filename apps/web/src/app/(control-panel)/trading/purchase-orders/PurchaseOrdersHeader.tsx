'use client';

import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { motion } from 'motion/react';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import useUser from '@auth/useUser';
import { hasPermissionCodes } from '@auth/permissions';

type Props = {
	count: number;
	isLoading?: boolean;
};

export default function PurchaseOrdersHeader({ count, isLoading }: Props) {
	const isMobile = useThemeMediaQuery((theme) => theme.breakpoints.down('lg'));
	const { data: user } = useUser();
	const canCreate = hasPermissionCodes(user, 'purchase_orders.create');

	return (
		<div className="flex w-full flex-1 grow-0 flex-col gap-3 py-6 sm:flex-row sm:items-center sm:justify-between sm:py-8">
			<motion.span initial={{ x: -20 }} animate={{ x: 0, transition: { delay: 0.2 } }}>
				<div>
					<PageBreadcrumb className="mb-2" />
					<Typography className="text-4xl font-extrabold leading-none tracking-tight">
						Purchase orders
					</Typography>
					<Typography variant="body1" color="text.secondary" className="mt-1 font-medium">
						{isLoading ? '…' : `${count} ${count === 1 ? 'order' : 'orders'}`}
					</Typography>
				</div>
			</motion.span>
			<div className="flex w-full sm:flex-1 flex-wrap items-center justify-start sm:justify-end gap-2">
				{canCreate ? (
					<motion.div
						initial={{ opacity: 0, x: 20 }}
						animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
					>
						<Button
							component={Link}
							to="/trading/purchase-orders/new"
							variant="contained"
							color="primary"
							size={isMobile ? 'small' : 'medium'}
							startIcon={<FuseSvgIcon size={18}>heroicons-outline:plus</FuseSvgIcon>}
						>
							New purchase order
						</Button>
					</motion.div>
				) : null}
			</div>
		</div>
	);
}