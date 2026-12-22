'use client';

import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PageBreadcrumb from 'src/components/PageBreadcrumb';

type NewStockCountHeaderProps = {
	onBack: () => void;
};

export default function NewStockCountHeader({ onBack }: NewStockCountHeaderProps) {
	return (
		<div className="flex w-full shrink-0 flex-col gap-1 px-4 py-2">
			<PageBreadcrumb className="mb-0" />
			<div className="flex items-center justify-between gap-3">
				<div className="min-w-0">
					<Typography className="text-xl font-extrabold leading-none tracking-tight sm:text-2xl">
						New stock count
					</Typography>
					<Typography variant="body2" color="text.secondary" className="mt-0.5 hidden sm:block">
						Only products you count are updated.
					</Typography>
				</div>
				<Button
					variant="outlined"
					color="inherit"
					onClick={onBack}
					startIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-left</FuseSvgIcon>}
					sx={{ flexShrink: 0, textTransform: 'none', fontWeight: 600 }}
				>
					Back to list
				</Button>
			</div>
		</div>
	);
}
