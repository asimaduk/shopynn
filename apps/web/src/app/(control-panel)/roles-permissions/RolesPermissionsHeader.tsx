'use client';

import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { motion } from 'motion/react';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';
import PageBreadcrumb from 'src/components/PageBreadcrumb';

export type RolesPermissionsHeaderProps = {
	roleCount: number;
	permissionCount: number;
	isLoading?: boolean;
	canCreate?: boolean;
	onCreate?: () => void;
};

function RolesPermissionsHeader({
	roleCount,
	permissionCount,
	isLoading,
	canCreate,
	onCreate
}: RolesPermissionsHeaderProps) {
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
						Roles & permissions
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
								{roleCount} {roleCount === 1 ? 'role' : 'roles'}
								<span className="mx-2 opacity-50">·</span>
								{permissionCount} {permissionCount === 1 ? 'permission' : 'permissions'}
							</>
						)}
					</Typography>
				</div>
			</motion.span>

			{onCreate ? (
				<div className="flex flex-1 flex-wrap items-center justify-end gap-2">
					<motion.div
						className="flex grow-0"
						initial={{ opacity: 0, x: 20 }}
						animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }}
					>
						<Button
							variant="contained"
							color="secondary"
							size={isMobile ? 'small' : 'medium'}
							disabled={!canCreate}
							onClick={onCreate}
							startIcon={<FuseSvgIcon size={20}>heroicons-outline:plus</FuseSvgIcon>}
						>
							New role
						</Button>
					</motion.div>
				</div>
			) : null}
		</div>
	);
}

export default RolesPermissionsHeader;
