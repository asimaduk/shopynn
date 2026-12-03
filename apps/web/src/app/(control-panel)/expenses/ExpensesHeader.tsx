import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { motion } from 'motion/react';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import NavLinkAdapter from '@fuse/core/NavLinkAdapter';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';
import PageBreadcrumb from 'src/components/PageBreadcrumb';

export type ExpensesHeaderProps = {
	expenseCount: number;
	expenseTotal: number;
	isLoading?: boolean;
	/** Set when the list is opened from a category total. */
	filterLabel?: string | null;
	onClearFilter?: () => void;
};

/**
 * The expenses header.
 */
function ExpensesHeader({ expenseCount, expenseTotal, isLoading, filterLabel, onClearFilter }: ExpensesHeaderProps) {
	const isMobile = useThemeMediaQuery((theme) => theme.breakpoints.down('lg'));

	return (
		<div className="flex grow-0 flex-1 w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between py-6 sm:py-8">
			<motion.span
				initial={{ x: -20 }}
				animate={{ x: 0, transition: { delay: 0.2 } }}
			>
				<div>
					<PageBreadcrumb className="mb-2" />
					<Typography className="text-4xl font-extrabold leading-none tracking-tight">Expenses</Typography>
					<Typography
						variant="body1"
						color="text.secondary"
						className="mt-1 font-medium"
					>
						{isLoading ? (
							'…'
						) : (
							<>
								{filterLabel ? (
									<>
										{filterLabel}
										<span className="mx-2 opacity-50">·</span>
									</>
								) : null}
								{expenseCount} {expenseCount === 1 ? 'record' : 'records'}
								<span className="mx-2 opacity-50">·</span>
								GHS {expenseTotal.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} total
							</>
						)}
					</Typography>
				</div>
			</motion.span>

			<div className="flex w-full sm:flex-1 flex-wrap items-center justify-start sm:justify-end gap-2">
				{filterLabel && onClearFilter ? (
					<Button
						variant="outlined"
						color="inherit"
						size={isMobile ? 'small' : 'medium'}
						onClick={onClearFilter}
					>
						Clear filter
					</Button>
				) : null}
				<motion.div
					className="flex grow-0"
					initial={{ opacity: 0, x: 20 }}
					animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
				>
					<Button
						variant="outlined"
						color="inherit"
						component={NavLinkAdapter}
						to="/expenses/by-category"
						size={isMobile ? 'small' : 'medium'}
					>
						<FuseSvgIcon size={20}>heroicons-outline:chart-pie</FuseSvgIcon>
						<span className="mx-1 sm:mx-2">By category</span>
					</Button>
				</motion.div>
				<motion.div
					className="flex grow-0"
					initial={{ opacity: 0, x: 20 }}
					animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
				>
					<Button
						variant="outlined"
						color="inherit"
						component={NavLinkAdapter}
						to="/expenses/categories"
						size={isMobile ? 'small' : 'medium'}
					>
						<FuseSvgIcon size={20}>heroicons-outline:tag</FuseSvgIcon>
						<span className="mx-1 sm:mx-2">Categories</span>
					</Button>
				</motion.div>
				<motion.div
					className="flex grow-0"
					initial={{ opacity: 0, x: 20 }}
					animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
				>
					<Button
						className=""
						variant="contained"
						color="secondary"
						component={NavLinkAdapter}
						to="/expenses/new"
						size={isMobile ? 'small' : 'medium'}
					>
						<FuseSvgIcon size={20}>heroicons-outline:plus</FuseSvgIcon>
						<span className="mx-1 sm:mx-2">Add</span>
					</Button>
				</motion.div>
			</div>
		</div>
	);
}

export default ExpensesHeader;
