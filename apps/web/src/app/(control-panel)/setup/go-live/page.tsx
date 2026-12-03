'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import useUser from '@auth/useUser';
import { useGetGoLiveNavQuery } from 'src/app/(control-panel)/billing/SubscriptionApi';
import { useTourOptional } from 'src/features/tour';
import {
	GO_LIVE_STEPS,
	readGoLiveDone,
	writeGoLiveDone,
	type GoLiveStepId
} from './goLiveChecklist';

const STEP_ICONS: Record<GoLiveStepId, string> = {
	store: 'heroicons-outline:building-storefront',
	products: 'heroicons-outline:cube',
	receipt: 'heroicons-outline:printer',
	first_sale: 'heroicons-outline:shopping-cart'
};

export default function GoLiveWizardPage() {
	const theme = useTheme();
	const router = useRouter();
	const { data: user } = useUser();
	const tour = useTourOptional();
	const { data: goLiveNav, isSuccess } = useGetGoLiveNavQuery(undefined, {
		skip: !user?.id
	});
	const [done, setDone] = useState<Record<GoLiveStepId, boolean>>({
		store: false,
		products: false,
		receipt: false,
		first_sale: false
	});

	useEffect(() => {
		setDone(readGoLiveDone());
	}, []);

	useEffect(() => {
		if (!isSuccess) return;
		if (goLiveNav?.has_first_sale || user?.company?.has_first_sale) {
			router.replace('/dashboards/analytics');
		}
	}, [isSuccess, goLiveNav?.has_first_sale, user?.company?.has_first_sale, router]);

	const toggle = useCallback((id: GoLiveStepId) => {
		setDone((prev) => {
			const next = { ...prev, [id]: !prev[id] };
			writeGoLiveDone(next);
			return next;
		});
	}, []);

	const completedCount = useMemo(
		() => GO_LIVE_STEPS.filter((s) => done[s.id]).length,
		[done]
	);
	const allDone = completedCount === GO_LIVE_STEPS.length;
	const nextStepId = GO_LIVE_STEPS.find((s) => !done[s.id])?.id;
	const shopName = user?.company?.name?.trim();

	if (user?.company?.has_first_sale || goLiveNav?.has_first_sale) {
		return null;
	}

	return (
		<Box className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 pb-16">
			<Box className="mb-8">
				<Typography
					variant="overline"
					className="tracking-widest font-semibold"
					sx={{ color: 'primary.main' }}
				>
					Setup
				</Typography>
				<Typography variant="h4" className="font-bold tracking-tight mt-1">
					{shopName ? `Get ${shopName} ready to sell` : 'Get the shop ready to sell'}
				</Typography>
				<Typography className="text-secondary mt-2 text-base leading-relaxed max-w-xl">
					Four steps from an empty shop to the first sale. About 15 minutes, and you can do it yourself.
				</Typography>

				<Box className="mt-6">
					<Box className="flex items-center justify-between gap-3 mb-1.5">
						<Typography variant="body2" className="font-semibold">
							{completedCount} of {GO_LIVE_STEPS.length} done
						</Typography>
						<Typography variant="body2" color={allDone ? 'success.main' : 'text.secondary'} className="font-medium">
							{allDone ? 'Ready to sell' : 'In progress'}
						</Typography>
					</Box>
					<LinearProgress
						variant="determinate"
						value={(completedCount / GO_LIVE_STEPS.length) * 100}
						sx={{
							height: 8,
							borderRadius: 99,
							bgcolor: alpha(theme.palette.primary.main, 0.12),
							'& .MuiLinearProgress-bar': {
								borderRadius: 99,
								bgcolor: allDone ? theme.palette.success.main : theme.palette.primary.main
							}
						}}
					/>
				</Box>

				{tour ? (
					<Button
						variant="text"
						color="primary"
						className="mt-3 -ml-2"
						onClick={() => tour.openCatalog()}
						startIcon={<FuseSvgIcon size={18}>heroicons-outline:academic-cap</FuseSvgIcon>}
					>
						Take a tour of the app
					</Button>
				) : null}
			</Box>

			<Box>
				{GO_LIVE_STEPS.map((step, index) => {
					const isDone = Boolean(done[step.id]);
					const isNext = step.id === nextStepId;
					const isLast = index === GO_LIVE_STEPS.length - 1;
					return (
						<Box key={step.id} className="flex gap-3 sm:gap-4">
							<Box className="relative flex w-11 shrink-0 justify-center">
								{!isLast ? (
									<Box
										className="absolute top-11 bottom-0 w-px"
										sx={{ bgcolor: isDone ? alpha(theme.palette.success.main, 0.45) : theme.palette.divider }}
									/>
								) : null}
								<Box
									className="relative z-10 flex h-11 w-11 items-center justify-center rounded-full"
									sx={{
										bgcolor: isDone
											? alpha(theme.palette.success.main, 0.14)
											: isNext
												? theme.palette.primary.main
												: alpha(theme.palette.primary.main, 0.1),
										color: isDone
											? theme.palette.success.main
											: isNext
												? theme.palette.primary.contrastText
												: theme.palette.primary.main,
										boxShadow: isNext ? `0 0 0 4px ${alpha(theme.palette.primary.main, 0.16)}` : 'none'
									}}
								>
									<FuseSvgIcon size={20}>
										{isDone ? 'heroicons-outline:check' : STEP_ICONS[step.id]}
									</FuseSvgIcon>
								</Box>
							</Box>

							<Paper
								elevation={0}
								className="mb-4 min-w-0 flex-1"
								sx={{
									p: { xs: 2, sm: 2.5 },
									borderRadius: 2,
									border: '1px solid',
									borderColor: isNext ? alpha(theme.palette.primary.main, 0.45) : 'divider',
									bgcolor: isDone ? alpha(theme.palette.success.main, 0.04) : 'background.paper'
								}}
							>
								<Box className="flex flex-wrap items-center gap-2">
									<Chip
										size="small"
										label={isDone ? 'Done' : isNext ? 'Up next' : step.optional ? 'Optional' : `Step ${index + 1}`}
										color={isDone ? 'success' : isNext ? 'primary' : 'default'}
										variant={isDone || isNext ? 'filled' : 'outlined'}
										sx={{ fontWeight: 600, height: 22 }}
									/>
									{step.optional && !isDone ? (
										<Typography variant="caption" color="text.secondary">
											Skip this if you are not printing yet
										</Typography>
									) : null}
								</Box>
								<Typography variant="subtitle1" className="font-semibold mt-2">
									{step.title}
								</Typography>
								<Typography className="text-secondary text-sm mt-1 leading-relaxed">
									{step.description}
								</Typography>
								<Box className="mt-3 flex flex-wrap items-center gap-2">
									<Button
										component={Link}
										href={step.href}
										variant={isNext ? 'contained' : 'outlined'}
										size="small"
										color="primary"
									>
										{step.cta}
									</Button>
									<Button
										size="small"
										color={isDone ? 'success' : 'inherit'}
										onClick={() => toggle(step.id)}
										startIcon={
											<FuseSvgIcon size={16}>
												{isDone ? 'heroicons-outline:check-circle' : 'heroicons-outline:check'}
											</FuseSvgIcon>
										}
									>
										{isDone ? 'Marked done' : 'Mark done'}
									</Button>
								</Box>
							</Paper>
						</Box>
					);
				})}
			</Box>

			{allDone ? (
				<Paper
					elevation={0}
					sx={{
						mt: 2,
						p: 3,
						borderRadius: 2,
						border: '1px solid',
						borderColor: alpha(theme.palette.success.main, 0.35),
						bgcolor: alpha(theme.palette.success.main, 0.08)
					}}
				>
					<Typography className="font-semibold">The shop is ready.</Typography>
					<Typography variant="body2" className="text-secondary mt-1">
						Open the till and complete a cash sale. This checklist goes away after that first sale is recorded.
					</Typography>
					<Button
						component={Link}
						href="/trading/newsale"
						variant="contained"
						color="success"
						className="mt-3"
						startIcon={<FuseSvgIcon size={18}>heroicons-outline:shopping-cart</FuseSvgIcon>}
					>
						Open the till
					</Button>
				</Paper>
			) : null}
		</Box>
	);
}
