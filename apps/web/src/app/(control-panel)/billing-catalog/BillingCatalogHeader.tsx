'use client';

import type { ReactNode } from 'react';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { motion } from 'motion/react';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';
import PageBreadcrumb from 'src/components/PageBreadcrumb';

export type BillingCatalogHeaderProps = {
	itemCount: number;
	activeCount: number;
	isLoading?: boolean;
	onRefresh?: () => void;
	refreshing?: boolean;
	subtitle?: ReactNode;
};

function BillingCatalogHeader({
	itemCount,
	activeCount,
	isLoading,
	onRefresh,
	refreshing,
	subtitle
}: BillingCatalogHeaderProps) {
	const isMobile = useThemeMediaQuery((theme) => theme.breakpoints.down('lg'));

	return (
		<div className="flex grow-0 flex-1 w-full items-center justify-between space-y-2 sm:space-y-0 py-6 sm:py-8">
			<motion.span
				initial={{ x: -20 }}
				animate={{ x: 0, transition: { delay: 0.2 } }}
			>
				<div>
					<PageBreadcrumb className="mb-2" />
					<Typography className="text-4xl font-extrabold leading-none tracking-tight">
						Plans & pricing
					</Typography>
					<Typography
						component="div"
						variant="body1"
						color="text.secondary"
						className="mt-1 font-medium"
					>
						{subtitle ??
							(isLoading ? (
								'…'
							) : (
								<>
									{itemCount} {itemCount === 1 ? 'catalog item' : 'catalog items'}
									<span className="mx-2 opacity-50">·</span>
									{activeCount} active
								</>
							))}
					</Typography>
				</div>
			</motion.span>

			{onRefresh ? (
				<div className="flex flex-1 flex-wrap items-center justify-end gap-2">
					<motion.div
						className="flex grow-0"
						initial={{ opacity: 0, x: 20 }}
						animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
					>
						<Button
							variant="outlined"
							color="inherit"
							size={isMobile ? 'small' : 'medium'}
							disabled={refreshing}
							onClick={onRefresh}
							startIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-path</FuseSvgIcon>}
							sx={{ textTransform: 'none', fontWeight: 600 }}
						>
							Refresh
						</Button>
					</motion.div>
				</div>
			) : null}
		</div>
	);
}

export default BillingCatalogHeader;
