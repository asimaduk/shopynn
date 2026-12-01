'use client';

import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { motion } from 'motion/react';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';
import PageBreadcrumb from 'src/components/PageBreadcrumb';

export type CompanyProfileHeaderProps = {
	subtitle: string;
	showEditPreferences?: boolean;
	onEditPreferences?: () => void;
};

function CompanyProfileHeader({
	subtitle,
	showEditPreferences,
	onEditPreferences
}: CompanyProfileHeaderProps) {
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
						Company profile
					</Typography>
					<Typography
						variant="body1"
						color="text.secondary"
						className="mt-1 font-medium"
					>
						{subtitle}
					</Typography>
				</div>
			</motion.span>

			{showEditPreferences && onEditPreferences ? (
				<div className="flex w-full sm:flex-1 flex-wrap items-center justify-start sm:justify-end gap-2">
					<motion.div
						initial={{ opacity: 0, x: 20 }}
						animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
					>
						<Button
							variant="contained"
							color="secondary"
							size={isMobile ? 'small' : 'medium'}
							onClick={onEditPreferences}
							startIcon={<FuseSvgIcon size={18}>heroicons-outline:pencil-square</FuseSvgIcon>}
						>
							Edit preferences
						</Button>
					</motion.div>
				</div>
			) : null}
		</div>
	);
}

export default CompanyProfileHeader;
