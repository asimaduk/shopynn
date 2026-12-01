'use client';

import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { motion } from 'motion/react';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import { formatGhsCurrency } from '../../../dashboards/analytics/daily-sales/formatGhsCurrency';

export type OutstandingBalancesHeaderProps = {
	totalOutstanding: number;
	rowCount: number;
	isLoading?: boolean;
	filterLabel?: string | null;
	onClearFilter?: () => void;
};

function OutstandingBalancesHeader({
	totalOutstanding,
	rowCount,
	isLoading,
	filterLabel,
	onClearFilter
}: OutstandingBalancesHeaderProps) {
	const isMobile = useThemeMediaQuery((theme) => theme.breakpoints.down('lg'));

	return (
		<div className="flex grow-0 flex-1 w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between py-6 sm:py-8">
			<motion.span
				initial={{ x: -20 }}
				animate={{ x: 0, transition: { delay: 0.2 } }}
			>
				<div>
					<PageBreadcrumb className="mb-2" />
					<Typography className="text-4xl font-extrabold leading-none tracking-tight">
						Customer balances
					</Typography>
					<Typography
						variant="body1"
						color="text.secondary"
						className="mt-1 font-medium"
					>
						{isLoading ? (
							'…'
						) : (
							<>
								{rowCount} {rowCount === 1 ? 'record' : 'records'}
								<span className="mx-2 opacity-50">·</span>
								{formatGhsCurrency(totalOutstanding, 2, 2)} outstanding
								{filterLabel ? (
									<>
										<span className="mx-2 opacity-50">·</span>
										{filterLabel}
									</>
								) : null}
							</>
						)}
					</Typography>
				</div>
			</motion.span>

			<div className="flex w-full sm:flex-1 flex-wrap items-center justify-start sm:justify-end gap-2">
				{filterLabel && onClearFilter ? (
					<motion.div
						initial={{ opacity: 0, x: 20 }}
						animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
					>
						<Button
							variant="outlined"
							color="inherit"
							size={isMobile ? 'small' : 'medium'}
							onClick={onClearFilter}
							startIcon={<FuseSvgIcon size={18}>heroicons-outline:x-mark</FuseSvgIcon>}
						>
							Clear filter
						</Button>
					</motion.div>
				) : null}
				<motion.div
					initial={{ opacity: 0, x: 20 }}
					animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
				>
					<Button
						component={Link}
						to="/trading/sales"
						variant="outlined"
						color="inherit"
						size={isMobile ? 'small' : 'medium'}
						startIcon={<FuseSvgIcon size={18}>heroicons-outline:shopping-bag</FuseSvgIcon>}
					>
						All sales
					</Button>
				</motion.div>
			</div>
		</div>
	);
}

export default OutstandingBalancesHeader;
