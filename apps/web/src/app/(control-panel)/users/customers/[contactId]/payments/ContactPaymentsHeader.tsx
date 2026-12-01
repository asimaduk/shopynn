'use client';

import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { motion } from 'motion/react';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import NavLinkAdapter from '@fuse/core/NavLinkAdapter';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import { formatGhsCurrency } from '@/app/(control-panel)/dashboards/analytics/daily-sales/formatGhsCurrency';

type DateRange = { startDate: string; endDate: string } | null;

function formatDateRange(dates: DateRange): string {
	if (!dates) return 'Filter by date';
	const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const start = new Date(dates.startDate);
	const end = new Date(dates.endDate);
	return `${months[start.getMonth()]} ${start.getDate()} – ${months[end.getMonth()]} ${end.getDate()}`;
}

export type ContactPaymentsHeaderProps = {
	contactId: string;
	contactName: string;
	paymentCount: number;
	totalAmount: number;
	isLoading?: boolean;
	dateRange: DateRange;
	onOpenDateFilter: () => void;
	onClearDateFilter: () => void;
};

function ContactPaymentsHeader({
	contactId,
	contactName,
	paymentCount,
	totalAmount,
	isLoading,
	dateRange,
	onOpenDateFilter,
	onClearDateFilter
}: ContactPaymentsHeaderProps) {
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
						Payment history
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
								{contactName}
								<span className="mx-2 opacity-50">·</span>
								{paymentCount} {paymentCount === 1 ? 'payment' : 'payments'}
								<span className="mx-2 opacity-50">·</span>
								{formatGhsCurrency(totalAmount, 2, 2)} total
							</>
						)}
					</Typography>
				</div>
			</motion.span>

			<div className="flex w-full sm:flex-1 flex-wrap items-center justify-start sm:justify-end gap-2">
				<motion.div
					initial={{ opacity: 0, x: 20 }}
					animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
					className="flex items-center gap-1"
				>
					<Button
						variant="outlined"
						color="inherit"
						size={isMobile ? 'small' : 'medium'}
						onClick={onOpenDateFilter}
						startIcon={<FuseSvgIcon size={18}>heroicons-outline:calendar-days</FuseSvgIcon>}
					>
						{formatDateRange(dateRange)}
					</Button>
					{dateRange ? (
						<Button
							variant="outlined"
							color="inherit"
							size={isMobile ? 'small' : 'medium'}
							onClick={onClearDateFilter}
							aria-label="Clear date filter"
							sx={{ minWidth: 0, px: 1 }}
						>
							<FuseSvgIcon size={18}>heroicons-outline:x-mark</FuseSvgIcon>
						</Button>
					) : null}
				</motion.div>
				<motion.div
					initial={{ opacity: 0, x: 20 }}
					animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
				>
					<Button
						component={NavLinkAdapter}
						to={`/users/customers/${contactId}/view`}
						variant="outlined"
						color="inherit"
						size={isMobile ? 'small' : 'medium'}
						startIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-left</FuseSvgIcon>}
					>
						Back to contact
					</Button>
				</motion.div>
			</div>
		</div>
	);
}

export default ContactPaymentsHeader;
