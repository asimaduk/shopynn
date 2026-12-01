'use client';

import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import Box from '@mui/material/Box';
import { motion } from 'motion/react';
import PageBreadcrumb from 'src/components/PageBreadcrumb';

export type NotificationsHeaderProps = {
	enabledCount: number;
	totalCount: number;
	isLoading?: boolean;
	saving?: boolean;
};

function NotificationsHeader({
	enabledCount,
	totalCount,
	isLoading,
	saving
}: NotificationsHeaderProps) {
	return (
		<div className="flex grow-0 flex-1 w-full items-center justify-between space-y-2 sm:space-y-0 py-6 sm:py-8">
			<motion.span
				initial={{ x: -20 }}
				animate={{ x: 0, transition: { delay: 0.2 } }}
			>
				<div>
					<PageBreadcrumb className="mb-2" />
					<Typography className="text-4xl font-extrabold leading-none tracking-tight">
						Notifications
					</Typography>
					<Typography
						component="div"
						variant="body1"
						color="text.secondary"
						className="mt-1 font-medium"
					>
						{isLoading ? (
							'…'
						) : (
							<>
								{enabledCount} of {totalCount} alerts on
								{saving ? (
									<>
										<span className="mx-2 opacity-50">·</span>
										<span className="inline-flex items-center gap-1.5">
											<CircularProgress size={12} thickness={5} />
											Saving…
										</span>
									</>
								) : null}
							</>
						)}
					</Typography>
				</div>
			</motion.span>
			{saving ? (
				<Box className="hidden sm:flex items-center gap-2 text-secondary">
					<CircularProgress size={18} thickness={4} />
					<Typography variant="body2" fontWeight={500}>
						Saving…
					</Typography>
				</Box>
			) : null}
		</div>
	);
}

export default NotificationsHeader;
