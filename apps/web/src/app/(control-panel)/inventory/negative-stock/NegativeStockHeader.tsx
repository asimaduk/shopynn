'use client';

import Typography from '@mui/material/Typography';
import { motion } from 'motion/react';
import PageBreadcrumb from 'src/components/PageBreadcrumb';

type NegativeStockHeaderProps = {
	itemCount: number;
	shortfallUnits: number;
	isLoading?: boolean;
};

export default function NegativeStockHeader({
	itemCount,
	shortfallUnits,
	isLoading
}: NegativeStockHeaderProps) {
	return (
		<div className="flex grow-0 flex-1 w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between py-6 sm:py-8">
			<motion.span
				initial={{ x: -20 }}
				animate={{ x: 0, transition: { delay: 0.2 } }}
			>
				<div>
					<PageBreadcrumb className="mb-2" />
					<Typography className="text-4xl font-extrabold leading-none tracking-tight">
						Negative stock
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
								{itemCount} {itemCount === 1 ? 'item' : 'items'} below zero
								<span className="mx-2 opacity-50">·</span>
								{shortfallUnits.toLocaleString()} units to restore via stock count or adjustment
							</>
						)}
					</Typography>
				</div>
			</motion.span>
		</div>
	);
}
