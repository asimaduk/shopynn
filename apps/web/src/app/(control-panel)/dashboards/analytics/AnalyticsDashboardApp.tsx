'use client';

import FusePageSimple from '@fuse/core/FusePageSimple';
import { alpha, styled, useTheme } from '@mui/material/styles';
import * as React from 'react';
import FuseLoading from '@fuse/core/FuseLoading';
import AnalyticsDashboardAppHeader from './AnalyticsDashboardAppHeader';
import Paper from '@mui/material/Paper';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Avatar from '@mui/material/Avatar';
import dynamic from 'next/dynamic';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from 'next/link';
import { ApexOptions } from 'apexcharts';
import { useGetDashboardQuery, useGetExpiringQuery, useGetLowStockQuery } from './MobileDashboardApi';
import { useGetOutstandingArQuery, useGetOutstandingApQuery } from '../../trading/TradingApi';
import { useGetCashbookQuery, useGetTopProductsQuery } from '../../reports/ReportsApi';
import { useGetPendingPosMomoPaymentsQuery } from '../../billing/SubscriptionApi';
import { formatGhsCurrency } from './daily-sales/formatGhsCurrency';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';
import useUser from '@auth/useUser';
import { hasFeatureAndPermission, hasPermissionCodes } from '@auth/permissions';
import { useAppSelector } from 'src/store/hooks';
import { selectPendingSales } from '../../trading/pending/pendingSalesSlice';
import { getApiDateRange } from '../../reports/reportDateRange';
import { dashAccentMap, dashColors, type DashAccent } from './dashboardTheme';
import AnalyticsRingChart from './AnalyticsRingChart';
import { URLS } from '@/configs/settingsConfig';

const ReactApexChart = dynamic(() => import('react-apexcharts'), { ssr: false });

const Root = styled(FusePageSimple)(({ theme }) => ({
	'& .FusePageSimple-header': {
		backgroundColor: theme.palette.background.paper,
		boxShadow: `inset 0 -1px 0 0px  ${theme.palette.divider}`
	}
}));

const cardSx = {
	borderRadius: 3,
	border: 1,
	borderColor: 'divider',
	boxShadow: (theme: { palette: { mode: string } }) =>
		theme.palette.mode === 'dark'
			? '0 8px 24px rgba(0,0,0,0.28)'
			: '0 10px 28px rgba(15, 23, 42, 0.05)',
	overflow: 'hidden',
	bgcolor: 'background.paper'
} as const;

function StatCard({
	label,
	value,
	valueTone,
	hint,
	icon,
	accent,
	href
}: {
	label: string;
	value: string;
	/** When negative, value renders in error color */
	valueTone?: 'neutral' | 'negative';
	hint?: string;
	icon: string;
	accent: DashAccent;
	href?: string;
}) {
	const colors = dashAccentMap[accent];
	const isNegative = valueTone === 'negative';

	const body = (
		<Paper
			elevation={0}
			sx={{
				...cardSx,
				p: 2.75,
				minHeight: 132,
				height: '100%',
				position: 'relative',
				transition: 'box-shadow 160ms ease, transform 160ms ease',
				...(href
					? {
							'&:hover': {
								boxShadow: (t: { palette: { mode: string } }) =>
									t.palette.mode === 'dark'
										? '0 12px 28px rgba(0,0,0,0.36)'
										: '0 14px 32px rgba(15, 23, 42, 0.08)',
								transform: 'translateY(-1px)'
							}
						}
					: null)
			}}
		>
			<Box
				sx={{
					position: 'absolute',
					left: 0,
					top: 14,
					bottom: 14,
					width: 3,
					borderRadius: '0 3px 3px 0',
					bgcolor: colors.main
				}}
			/>
			<Box className="flex items-start justify-between gap-3" sx={{ pl: 0.5 }}>
				<Box className="min-w-0 flex-1">
					<Typography
						variant="body2"
						sx={{
							fontWeight: 600,
							color: 'text.secondary',
							textDecoration: 'none',
							letterSpacing: '0.01em'
						}}
					>
						{label}
					</Typography>
					<Typography
						component="div"
						sx={{
							mt: 1.5,
							fontSize: '1.35rem',
							fontWeight: 800,
							letterSpacing: '-0.04em',
							lineHeight: 1.2,
							fontVariantNumeric: 'tabular-nums',
							whiteSpace: 'nowrap',
							overflow: 'hidden',
							textOverflow: 'ellipsis',
							textDecoration: 'none',
							color: isNegative ? 'error.main' : 'text.primary'
						}}
						title={value}
					>
						{value}
					</Typography>
					{hint ? (
						<Typography
							variant="caption"
							sx={{
								display: 'block',
								mt: 1.1,
								color: 'text.secondary',
								textDecoration: 'none',
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								whiteSpace: 'nowrap'
							}}
							title={hint}
						>
							{hint}
						</Typography>
					) : null}
				</Box>
				<Box
					sx={{
						width: 46,
						height: 46,
						borderRadius: '50%',
						display: 'grid',
						placeItems: 'center',
						flexShrink: 0,
						bgcolor: colors.soft,
						color: colors.main
					}}
				>
					<FuseSvgIcon size={22}>{icon}</FuseSvgIcon>
				</Box>
			</Box>
		</Paper>
	);

	if (!href) return body;

	// FuseTheme underlines plain <a> tags — opt out with role + explicit reset
	return (
		<Box
			component={Link}
			href={href}
			role="button"
			sx={{
				display: 'block',
				height: '100%',
				color: 'inherit !important',
				textDecoration: 'none !important',
				background: 'transparent',
				borderBottom: 'none',
				'&:hover': {
					color: 'inherit !important',
					textDecoration: 'none !important',
					background: 'transparent'
				},
				'& *': {
					textDecoration: 'none !important'
				}
			}}
		>
			{body}
		</Box>
	);
}

function SectionTitle({
	title,
	subtitle,
	action
}: {
	title: string;
	subtitle?: string;
	action?: React.ReactNode;
}) {
	return (
		<Box className="flex flex-wrap items-start justify-between gap-3 mb-4">
			<Box>
				<Typography sx={{ fontSize: '1.05rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
					{title}
				</Typography>
				{subtitle ? (
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.35 }}>
						{subtitle}
					</Typography>
				) : null}
			</Box>
			{action}
		</Box>
	);
}

/**
 * Shopynn - Admin Dashboard
 */
function AnalyticsDashboardApp() {
	const theme = useTheme();
	const { data: user } = useUser();
	const isMobile = useThemeMediaQuery((t) => t.breakpoints.down('lg'));
	const weekRange = React.useMemo(() => getApiDateRange('last_7_days'), []);

	const canViewAr = hasPermissionCodes(user, 'sales.view');
	const canViewAp = hasPermissionCodes(user, 'purchases.view');
	const canViewCashbook = hasFeatureAndPermission(user, 'reports.view', undefined, 'reports.view');
	const canViewTopSellers = hasPermissionCodes(user, 'sales.view');
	const canViewPendingMomo = hasFeatureAndPermission(user, 'payments.view', undefined, 'payments.view');

	const { data: dash, isLoading } = useGetDashboardQuery({ recentLimit: 5 });
	const { data: lowStock = [], isFetching: lowStockLoading } = useGetLowStockQuery();
	const { data: expiring = [], isFetching: expiringLoading } = useGetExpiringQuery({ days: 30 });
	const { data: arData } = useGetOutstandingArQuery({ group_by: 'customer' }, { skip: !canViewAr });
	const { data: apData } = useGetOutstandingApQuery({ group_by: 'supplier' }, { skip: !canViewAp });
	const { data: cashbook } = useGetCashbookQuery(undefined, { skip: !canViewCashbook });
	const { data: topProductsRaw = [], isFetching: topLoading } = useGetTopProductsQuery(weekRange, {
		skip: !canViewTopSellers
	});
	const { data: pendingMomo = [] } = useGetPendingPosMomoPaymentsQuery(undefined, {
		skip: !canViewPendingMomo
	});
	const pendingSales = useAppSelector(selectPendingSales);

	if (isLoading && !dash) {
		return <FuseLoading />;
	}

	const showFinancials = Boolean(dash?.profit && dash?.purchases);
	const totalSales = Number(dash?.sales?.totalRevenue ?? 0);
	const totalPurchases = Number(dash?.purchases?.totalAmount ?? 0);
	const totalExpenses = Number(dash?.expenses?.totalAmount ?? 0);
	const grossProfit = Number(dash?.profit?.grossProfit ?? 0);
	const netProfit = Number(dash?.profit?.net ?? 0);
	const monthPurchases = Number(dash?.purchases?.monthAmount ?? 0);
	const monthExpenses = Number(dash?.expenses?.monthAmount ?? 0);
	const monthNet = Number(dash?.profit?.monthNet ?? 0);

	const stockValue = Number(dash?.stockValuation?.totalValue ?? 0);
	const activeProducts = Number(dash?.products?.activeProducts ?? 0);
	const avgValuePerProduct = Number(dash?.stockValuation?.averageValuePerProduct ?? 0);

	const highStock = Number(dash?.stockStatus?.highStockTotal ?? 0);
	const nearLow = Number(dash?.stockStatus?.nearLowTotal ?? 0);
	const low = Number(dash?.stockStatus?.lowStockTotal ?? 0);

	const last7 = Array.isArray(dash?.sales?.last7DaysByDay) ? dash.sales.last7DaysByDay : [];
	const todayKey = new Date().toISOString().slice(0, 10);
	const todayRow = last7.find((d: any) => String(d?.date ?? '').slice(0, 10) === todayKey);
	const todaySales = Number(todayRow?.total ?? 0);
	const todaySalesCount = Number(todayRow?.count ?? 0);
	const monthSales = Number(dash?.sales?.monthRevenue ?? 0);
	const weekSales = last7.reduce((sum: number, d: any) => sum + Number(d?.total ?? d?.value ?? 0), 0);
	const weekCounts = last7.map((d: any) => Number(d?.count ?? 0));
	const weekTotals = last7.map((d: any) => Number(d?.total ?? d?.value ?? 0));
	const reorderCount = Array.isArray(lowStock) ? lowStock.length : Number(dash?.products?.lowStockCount ?? low);
	const expiringCount = Array.isArray(expiring) ? expiring.length : Number(dash?.products?.expiringSoonCount ?? 0);
	const attentionCount = reorderCount + expiringCount;

	const customersOwed = Number(arData?.total_outstanding ?? 0);
	const debtorCount = Number(arData?.count ?? (Array.isArray(arData?.customers) ? arData.customers.length : 0));
	const suppliersOwed = Number(apData?.total_outstanding ?? 0);
	const creditorCount = Number(apData?.count ?? (Array.isArray(apData?.suppliers) ? apData.suppliers.length : 0));

	const wallets = Array.isArray(cashbook?.wallets) ? cashbook.wallets : [];
	const cashOnHand = wallets.reduce((sum: number, w: any) => sum + Number(w?.balance ?? 0), 0);
	const tillBalance = Number(wallets.find((w: any) => String(w?.method).toLowerCase() === 'cash')?.balance ?? 0);
	const momoBalance = Number(wallets.find((w: any) => String(w?.method).toLowerCase() === 'momo')?.balance ?? 0);
	const bankBalance = Number(wallets.find((w: any) => String(w?.method).toLowerCase() === 'bank')?.balance ?? 0);

	const pendingSalesCount = Array.isArray(pendingSales) ? pendingSales.length : 0;
	const pendingMomoCount = Array.isArray(pendingMomo) ? pendingMomo.length : 0;
	const unfinishedCount = pendingSalesCount + pendingMomoCount;

	const topProducts = Array.isArray(topProductsRaw) ? topProductsRaw.slice(0, 5) : [];

	const chartCategories = last7.map((d: any) => {
		const dt = d?.date ? new Date(d.date) : null;
		if (!dt || Number.isNaN(dt.getTime())) return String(d?.label ?? '');
		return dt.toLocaleDateString('en-US', { weekday: 'short' });
	});

	const activityOptions: ApexOptions = {
		chart: {
			fontFamily: 'inherit',
			foreColor: theme.palette.text.secondary,
			type: 'bar',
			toolbar: { show: false },
			animations: { enabled: true, speed: 650 }
		},
		plotOptions: {
			bar: {
				borderRadius: 10,
				columnWidth: '48%',
				distributed: false
			}
		},
		colors: [dashColors.coral],
		dataLabels: { enabled: false },
		grid: {
			borderColor: dashColors.grid,
			strokeDashArray: 4,
			xaxis: { lines: { show: false } },
			yaxis: { lines: { show: true } },
			padding: { left: 8, right: 8 }
		},
		xaxis: {
			categories: chartCategories,
			axisBorder: { show: false },
			axisTicks: { show: false },
			labels: { style: { fontWeight: 600, colors: theme.palette.text.secondary } }
		},
		yaxis: {
			labels: {
				formatter: (v) => {
					const n = Number(v) || 0;
					if (n >= 1000) return `${Math.round(n / 100) / 10}k`;
					return `${Math.round(n)}`;
				}
			}
		},
		tooltip: {
			theme: theme.palette.mode,
			y: { formatter: (v) => formatGhsCurrency(Number(v) || 0, 2, 2) }
		},
		legend: { show: false }
	};

	const activitySeries = [{ name: 'Sales', data: weekTotals }];

	const overviewOptions: ApexOptions = {
		chart: {
			fontFamily: 'inherit',
			foreColor: theme.palette.text.secondary,
			type: 'line',
			toolbar: { show: false },
			zoom: { enabled: false },
			animations: { enabled: true, speed: 700 }
		},
		stroke: { width: [3.5, 3], curve: 'smooth' },
		colors: [dashColors.coral, dashColors.blue],
		fill: {
			type: 'gradient',
			gradient: {
				shadeIntensity: 0.35,
				opacityFrom: 0.28,
				opacityTo: 0.02,
				stops: [0, 90, 100]
			}
		},
		markers: {
			size: 0,
			hover: { size: 6 }
		},
		dataLabels: { enabled: false },
		grid: {
			borderColor: dashColors.grid,
			strokeDashArray: 4,
			xaxis: { lines: { show: true } }
		},
		xaxis: {
			categories: chartCategories,
			axisBorder: { show: false },
			axisTicks: { show: false }
		},
		yaxis: [
			{
				labels: {
					formatter: (v) => {
						const n = Number(v) || 0;
						if (n >= 1000) return `${Math.round(n / 100) / 10}k`;
						return `${Math.round(n)}`;
					}
				}
			},
			{
				opposite: true,
				labels: { formatter: (v) => `${Math.round(Number(v) || 0)}` }
			}
		],
		legend: {
			position: 'top',
			horizontalAlign: 'right',
			fontWeight: 600,
			markers: { size: 7, shape: 'circle' as const }
		},
		tooltip: {
			shared: true,
			intersect: false,
			theme: theme.palette.mode
		}
	};

	const overviewSeries = [
		{ name: 'Revenue', type: 'area', data: weekTotals },
		{ name: 'Orders', type: 'line', data: weekCounts }
	];

	const stockTotal = Math.max(highStock + nearLow + low, 1);
	const stockHealthyPct = Math.round((highStock / stockTotal) * 100);
	const stockRingSlices = [
		{ label: 'Healthy', value: highStock, color: dashColors.teal },
		{ label: 'Near low', value: nearLow, color: dashColors.amber },
		{ label: 'Low stock', value: low, color: dashColors.coral }
	];

	const productThumb = (item: any) => {
		const key = item?.thumbnail || item?.picture1 || item?.image;
		if (!key) return null;
		const s = String(key);
		if (/^https?:\/\//i.test(s)) return s;
		return `${URLS.serverUrl}/images?id=${encodeURIComponent(s)}`;
	};

	return (
		<Root
			header={<AnalyticsDashboardAppHeader />}
			scroll={isMobile ? 'normal' : 'content'}
			content={
				<Box
					sx={{
						width: '100%',
						pt: { xs: 2, sm: 3 },
						pb: 5,
						background: (t) =>
							t.palette.mode === 'dark'
								? `linear-gradient(180deg, ${alpha(t.palette.primary.main, 0.06)} 0%, transparent 220px)`
								: `linear-gradient(180deg, ${alpha('#F07167', 0.06)} 0%, ${alpha('#4C8BF5', 0.04)} 140px, transparent 280px)`
					}}
				>
					<div className="w-full px-6 md:px-8 space-y-5">
						{/* KPI row */}
						<Box
							sx={{
								display: 'grid',
								gap: 2.5,
								gridTemplateColumns: {
									xs: '1fr',
									sm: '1fr 1fr',
									lg: 'repeat(4, minmax(0, 1fr))'
								}
							}}
						>
							<StatCard
								label="Today"
								value={formatGhsCurrency(todaySales, 2, 2)}
								hint={
									todaySalesCount === 1
										? '1 sale today'
										: `${todaySalesCount.toLocaleString()} sales today`
								}
								icon="heroicons-outline:bolt"
								accent="coral"
								href="/dashboards/analytics/daily-sales"
							/>
							<StatCard
								label="This month"
								value={formatGhsCurrency(monthSales, 0, 0)}
								hint={`Last 7 days ${formatGhsCurrency(weekSales, 0, 0)}`}
								icon="heroicons-outline:calendar-days"
								accent="blue"
								href="/trading/sales"
							/>
							{canViewCashbook ? (
								<StatCard
									label="Cash on hand"
									value={formatGhsCurrency(cashOnHand, 0, 0)}
									valueTone={cashOnHand < 0 ? 'negative' : 'neutral'}
									hint={`Till ${formatGhsCurrency(tillBalance, 0, 0)} · MoMo ${formatGhsCurrency(momoBalance, 0, 0)}`}
									icon="heroicons-outline:banknotes"
									accent="teal"
									href="/reports/cashbook"
								/>
							) : showFinancials ? (
								<StatCard
									label="Net profit"
									value={formatGhsCurrency(netProfit, 0, 0)}
									valueTone={netProfit < 0 ? 'negative' : 'neutral'}
									hint={`This month ${formatGhsCurrency(monthNet, 0, 0)}`}
									icon="heroicons-outline:chart-bar"
									accent="teal"
								/>
							) : (
								<StatCard
									label="Active products"
									value={activeProducts.toLocaleString()}
									hint="In your catalog"
									icon="heroicons-outline:cube"
									accent="teal"
									href="/inventory/products"
								/>
							)}
							<StatCard
								label="Needs attention"
								value={attentionCount.toLocaleString()}
								hint={`${reorderCount} reorder · ${expiringCount} expiring`}
								icon="heroicons-outline:exclamation-triangle"
								accent="amber"
								href="/inventory/reorder"
							/>
						</Box>

						{/* Activity + stock health */}
						<Box
							sx={{
								display: 'grid',
								gap: 2,
								gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.7fr) minmax(0, 1fr)' }
							}}
						>
							<Paper elevation={0} sx={{ ...cardSx, p: { xs: 2.5, sm: 3 } }}>
								<SectionTitle
									title="Sales activity"
									subtitle="Revenue by day · last 7 days"
									action={
										<Button
											component={Link}
											href="/dashboards/analytics/daily-sales"
											size="small"
											endIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-right</FuseSvgIcon>}
										>
											Daily sales
										</Button>
									}
								/>
								<ReactApexChart
									options={activityOptions}
									series={activitySeries as any}
									type="bar"
									height={280}
								/>
							</Paper>

							<Paper elevation={0} sx={{ ...cardSx, p: { xs: 2.5, sm: 3 } }}>
								<SectionTitle
									title="Stock analytics"
									subtitle={`${activeProducts} active products`}
									action={
										<Button
											component={Link}
											href="/inventory/products"
											size="small"
											endIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-right</FuseSvgIcon>}
										>
											Inventory
										</Button>
									}
								/>
								<Box sx={{ pt: 0.5, pb: 0.5 }}>
									<AnalyticsRingChart
										slices={stockRingSlices}
										centerValue={`${stockHealthyPct}%`}
										centerLabel="Healthy"
										size={320}
									/>
								</Box>
							</Paper>
						</Box>

						{/* Overview + top products */}
						<Box
							sx={{
								display: 'grid',
								gap: 2,
								gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.55fr) minmax(0, 1fr)' }
							}}
						>
							<Paper elevation={0} sx={{ ...cardSx, p: { xs: 2.5, sm: 3 } }}>
								<SectionTitle
									title="Orders overview"
									subtitle="Revenue vs order count"
									action={
										<Box className="flex items-center gap-3">
											<Box className="text-right hidden sm:block">
												<Typography variant="caption" color="text.secondary" display="block">
													This week
												</Typography>
												<Typography sx={{ fontWeight: 800, color: dashColors.coral, lineHeight: 1.2 }}>
													{formatGhsCurrency(weekSales, 0, 0)}
												</Typography>
											</Box>
										</Box>
									}
								/>
								<ReactApexChart
									options={overviewOptions}
									series={overviewSeries as any}
									type="line"
									height={280}
								/>
							</Paper>

							<Paper elevation={0} sx={{ ...cardSx, p: { xs: 2.5, sm: 3 } }}>
								<SectionTitle
									title="Top products"
									subtitle="Best sellers · last 7 days"
									action={
										canViewTopSellers ? (
											<Button component={Link} href="/reports/top-products" size="small">
												Report
											</Button>
										) : null
									}
								/>
								{!canViewTopSellers ? (
									<Typography variant="body2" color="text.secondary">
										Sales permission needed to view best sellers.
									</Typography>
								) : topLoading ? (
									<Typography variant="body2" color="text.secondary">
										Loading…
									</Typography>
								) : topProducts.length === 0 ? (
									<Typography variant="body2" color="text.secondary">
										No sales in the last 7 days yet.
									</Typography>
								) : (
									<Box>
										<Box
											className="grid gap-2 pb-2 mb-1"
											sx={{
												gridTemplateColumns: 'minmax(0,1fr) auto',
												borderBottom: 1,
												borderColor: 'divider'
											}}
										>
											<Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
												Product
											</Typography>
											<Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
												Revenue
											</Typography>
										</Box>
										{topProducts.map((item: any, index: number) => {
											const thumb = productThumb(item);
											const productKey = item?.slug;
											const href = productKey
												? `/inventory/products/${productKey}/view`
												: '/reports/top-products';
											return (
												<Box
													key={String(item?.product_id ?? item?.sku ?? item?.product_name ?? index)}
													component={Link}
													href={href}
													className="grid items-center gap-2 py-2.5 no-underline"
													sx={{
														gridTemplateColumns: 'minmax(0,1fr) auto',
														color: 'inherit',
														borderBottom: index < topProducts.length - 1 ? 1 : 0,
														borderColor: 'divider',
														'&:hover': { bgcolor: 'action.hover' },
														mx: -1,
														px: 1,
														borderRadius: 1
													}}
												>
													<Box className="flex items-center gap-2.5 min-w-0">
														<Avatar
															src={thumb || undefined}
															variant="rounded"
															sx={{
																width: 40,
																height: 40,
																borderRadius: 2,
																bgcolor: alpha(dashColors.coral, 0.12),
																color: dashColors.coral,
																fontWeight: 800,
																fontSize: 13
															}}
														>
															{String(item?.product_name || '?')
																.slice(0, 1)
																.toUpperCase()}
														</Avatar>
														<Box className="min-w-0">
															<Typography className="font-semibold truncate" sx={{ fontSize: 14 }}>
																{item?.product_name ?? '—'}
															</Typography>
															<Typography variant="caption" color="text.secondary" className="truncate">
																{[
																	item?.sku,
																	item?.units_sold != null
																		? `${Number(item.units_sold).toLocaleString()} sold`
																		: null
																]
																	.filter(Boolean)
																	.join(' · ')}
															</Typography>
														</Box>
													</Box>
													<Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
														{formatGhsCurrency(Number(item?.total_revenue ?? 0), 2, 2)}
													</Typography>
												</Box>
											);
										})}
									</Box>
								)}
							</Paper>
						</Box>

						{/* Performance money strip */}
						{showFinancials && (
							<Paper elevation={0} sx={{ ...cardSx, overflow: 'hidden' }}>
								<Box className="px-5 py-3.5 flex items-baseline justify-between gap-3">
									<Typography sx={{ fontWeight: 700 }}>Performance</Typography>
									<Typography variant="caption" color="text.secondary">
										All time
									</Typography>
								</Box>
								<Box
									sx={{
										display: 'grid',
										gap: '1px',
										bgcolor: 'divider',
										borderTop: 1,
										borderColor: 'divider',
										gridTemplateColumns: {
											xs: '1fr',
											sm: '1fr 1fr',
											lg: 'repeat(4, minmax(0, 1fr))'
										}
									}}
								>
									{[
										{
											label: 'Sales',
											value: totalSales,
											lines: [`This month ${formatGhsCurrency(monthSales, 2, 2)}`],
											accent: dashColors.coral
										},
										{
											label: 'Purchases',
											value: totalPurchases,
											lines: [`This month ${formatGhsCurrency(monthPurchases, 2, 2)}`],
											accent: dashColors.blue
										},
										{
											label: 'Expenses',
											value: totalExpenses,
											lines: [`This month ${formatGhsCurrency(monthExpenses, 2, 2)}`],
											accent: dashColors.amber
										},
										{
											label: 'Net profit',
											value: netProfit,
											lines: [
												`Gross ${formatGhsCurrency(grossProfit, 2, 2)}`,
												`This month ${formatGhsCurrency(monthNet, 2, 2)}`
											],
											accent: dashColors.teal,
											signed: true
										}
									].map((metric) => (
										<Box key={metric.label} sx={{ bgcolor: 'background.paper', px: 2.5, py: 2.5 }}>
											<Box className="flex items-center gap-1.5">
												<Box
													sx={{
														width: 8,
														height: 8,
														borderRadius: '50%',
														bgcolor: metric.accent
													}}
												/>
												<Typography variant="body2" color="text.secondary" className="font-medium">
													{metric.label}
												</Typography>
											</Box>
											<Typography
												sx={{
													mt: 1,
													fontSize: { xs: '1.3rem', sm: '1.45rem' },
													fontWeight: 700,
													letterSpacing: '-0.03em',
													lineHeight: 1.15,
													fontVariantNumeric: 'tabular-nums',
													color:
														metric.signed && metric.value < 0 ? 'error.main' : 'text.primary'
												}}
											>
												{formatGhsCurrency(metric.value, 2, 2)}
											</Typography>
											<Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
												{metric.lines.map((line) => (
													<Typography
														key={line}
														variant="caption"
														color="text.secondary"
														sx={{ lineHeight: 1.45 }}
													>
														{line}
													</Typography>
												))}
											</Box>
										</Box>
									))}
								</Box>
							</Paper>
						)}

						{/* Balances */}
						{(canViewAr || canViewAp || canViewCashbook) && (
							<Box
								sx={{
									display: 'grid',
									gap: 2,
									gridTemplateColumns: {
										xs: '1fr',
										lg: `repeat(${[canViewAr, canViewAp, canViewCashbook].filter(Boolean).length}, minmax(0, 1fr))`
									}
								}}
							>
								{canViewAr && (
									<Paper elevation={0} sx={{ ...cardSx, p: 2.5, display: 'flex', flexDirection: 'column' }}>
										<Typography variant="body2" color="text.secondary" className="font-semibold">
											Customers owe you
										</Typography>
										<Typography
											sx={{
												mt: 1,
												fontSize: '1.5rem',
												fontWeight: 700,
												letterSpacing: '-0.03em',
												fontVariantNumeric: 'tabular-nums'
											}}
										>
											{formatGhsCurrency(customersOwed, 2, 2)}
										</Typography>
										<Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
											{debtorCount === 1 ? '1 customer' : `${debtorCount.toLocaleString()} customers`}{' '}
											with open credit
										</Typography>
										<Button
											component={Link}
											href="/trading/sales/outstanding"
											size="small"
											className="mt-auto pt-3 self-start px-0"
											endIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-right</FuseSvgIcon>}
										>
											Customer balances
										</Button>
									</Paper>
								)}
								{canViewAp && (
									<Paper elevation={0} sx={{ ...cardSx, p: 2.5, display: 'flex', flexDirection: 'column' }}>
										<Typography variant="body2" color="text.secondary" className="font-semibold">
											You owe suppliers
										</Typography>
										<Typography
											sx={{
												mt: 1,
												fontSize: '1.5rem',
												fontWeight: 700,
												letterSpacing: '-0.03em',
												fontVariantNumeric: 'tabular-nums'
											}}
										>
											{formatGhsCurrency(suppliersOwed, 2, 2)}
										</Typography>
										<Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
											{creditorCount === 1
												? '1 supplier'
												: `${creditorCount.toLocaleString()} suppliers`}{' '}
											unpaid
										</Typography>
										<Button
											component={Link}
											href="/trading/purchases/outstanding"
											size="small"
											className="mt-auto pt-3 self-start px-0"
											endIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-right</FuseSvgIcon>}
										>
											Supplier balances
										</Button>
									</Paper>
								)}
								{canViewCashbook && (
									<Paper elevation={0} sx={{ ...cardSx, p: 2.5, display: 'flex', flexDirection: 'column' }}>
										<Typography variant="body2" color="text.secondary" className="font-semibold">
											Wallet split
										</Typography>
										<Box sx={{ mt: 1.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
											{[
												{ label: 'Till', value: tillBalance, color: dashColors.coral },
												{ label: 'MoMo', value: momoBalance, color: dashColors.blue },
												{ label: 'Bank', value: bankBalance, color: dashColors.teal }
											].map((wallet) => (
												<Box key={wallet.label} className="flex items-center justify-between gap-3">
													<Box className="flex items-center gap-1.5">
														<Box
															sx={{
																width: 8,
																height: 8,
																borderRadius: '50%',
																bgcolor: wallet.color
															}}
														/>
														<Typography variant="body2" color="text.secondary">
															{wallet.label}
														</Typography>
													</Box>
													<Typography
														variant="body2"
														sx={{
															fontWeight: 700,
															fontVariantNumeric: 'tabular-nums',
															color: wallet.value < 0 ? 'error.main' : 'text.primary'
														}}
													>
														{formatGhsCurrency(wallet.value, 2, 2)}
													</Typography>
												</Box>
											))}
										</Box>
										<Button
											component={Link}
											href="/reports/cashbook"
											size="small"
											className="mt-auto pt-3 self-start px-0"
											endIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-right</FuseSvgIcon>}
										>
											Cashbook
										</Button>
									</Paper>
								)}
							</Box>
						)}

						{/* Unfinished work */}
						<Paper elevation={0} sx={{ ...cardSx, p: 2.5 }}>
							<Box className="flex flex-wrap items-center justify-between gap-2">
								<Box>
									<Typography sx={{ fontWeight: 700 }}>Unfinished work</Typography>
									<Typography variant="body2" color="text.secondary">
										{unfinishedCount > 0
											? `${unfinishedCount} item${unfinishedCount === 1 ? '' : 's'} waiting`
											: 'Nothing parked right now'}
									</Typography>
								</Box>
								<Chip
									size="small"
									sx={{
										fontWeight: 700,
										borderRadius: 2,
										...(unfinishedCount > 0
											? { bgcolor: dashColors.amberSoft, color: '#9A3412' }
											: { bgcolor: dashColors.tealSoft, color: '#0F766E' })
									}}
									label={unfinishedCount > 0 ? 'Action needed' : 'Clear'}
								/>
							</Box>
							<div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
								<Box
									className="flex flex-col rounded-2xl p-4"
									sx={{ bgcolor: alpha(dashColors.coral, 0.08) }}
								>
									<Box className="flex items-start justify-between gap-3">
										<Box>
											<Typography className="text-3xl font-bold leading-none">
												{pendingSalesCount}
											</Typography>
											<Typography className="mt-2 font-semibold">Pending sales</Typography>
											<Typography variant="body2" color="text.secondary">
												Drafts waiting to upload
											</Typography>
										</Box>
										<Box
											sx={{
												width: 40,
												height: 40,
												borderRadius: '50%',
												display: 'grid',
												placeItems: 'center',
												bgcolor: dashColors.coralSoft,
												color: dashColors.coral
											}}
										>
											<FuseSvgIcon size={20}>heroicons-outline:clock</FuseSvgIcon>
										</Box>
									</Box>
									<Button
										component={Link}
										href="/trading/pending"
										variant="text"
										size="small"
										className="mt-3 self-start px-0"
										endIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-right</FuseSvgIcon>}
									>
										View drafts
									</Button>
								</Box>
								<Box
									className="flex flex-col rounded-2xl p-4"
									sx={{ bgcolor: alpha(dashColors.blue, 0.08) }}
								>
									<Box className="flex items-start justify-between gap-3">
										<Box>
											<Typography className="text-3xl font-bold leading-none">
												{canViewPendingMomo ? pendingMomoCount : '—'}
											</Typography>
											<Typography className="mt-2 font-semibold">Pending MoMo</Typography>
											<Typography variant="body2" color="text.secondary">
												{canViewPendingMomo
													? 'Payments parked at the till'
													: 'Not available on your role'}
											</Typography>
										</Box>
										<Box
											sx={{
												width: 40,
												height: 40,
												borderRadius: '50%',
												display: 'grid',
												placeItems: 'center',
												bgcolor: dashColors.blueSoft,
												color: dashColors.blue
											}}
										>
											<FuseSvgIcon size={20}>heroicons-outline:device-phone-mobile</FuseSvgIcon>
										</Box>
									</Box>
									{canViewPendingMomo ? (
										<Button
											component={Link}
											href="/trading/pos-momo-payments"
											variant="text"
											size="small"
											className="mt-3 self-start px-0"
											endIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-right</FuseSvgIcon>}
										>
											View payments
										</Button>
									) : null}
								</Box>
							</div>
						</Paper>

						{/* Stock valuation */}
						{showFinancials && (
							<Paper elevation={0} sx={{ ...cardSx, p: 2.5 }}>
								<Box className="flex flex-wrap items-center justify-between gap-3">
									<Box>
										<Typography sx={{ fontWeight: 700 }}>Stock valuation</Typography>
										<Typography variant="body2" color="text.secondary">
											Inventory at cost · {activeProducts} products
										</Typography>
									</Box>
									<Chip
										size="small"
										label={`${activeProducts} products`}
										sx={{ borderRadius: 2, fontWeight: 700, bgcolor: dashColors.tealSoft, color: '#0F766E' }}
									/>
								</Box>
								<Typography
									sx={{
										mt: 2,
										fontSize: { xs: '1.75rem', sm: '2rem' },
										fontWeight: 800,
										letterSpacing: '-0.03em',
										fontVariantNumeric: 'tabular-nums'
									}}
								>
									{formatGhsCurrency(stockValue, 2, 2)}
								</Typography>
								<Typography variant="body2" color="text.secondary" className="mt-1">
									Avg per product: {formatGhsCurrency(avgValuePerProduct, 2, 2)}
								</Typography>
							</Paper>
						)}

						{/* Low stock + expiring */}
						<div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
							<Paper elevation={0} sx={{ ...cardSx, p: 2.5 }}>
								<Box className="flex items-center justify-between">
									<Box>
										<Typography sx={{ fontWeight: 700 }}>Items to reorder</Typography>
										<Typography variant="body2" color="text.secondary">
											{lowStockLoading ? 'Loading…' : `${lowStock.length} below reorder point`}
										</Typography>
									</Box>
									<Button component={Link} href="/inventory/reorder" size="small">
										View all
									</Button>
								</Box>
								<Divider className="my-3" />
								{lowStock.slice(0, 4).map((item: any) => {
									const productKey = item?.slug;
									const href = productKey ? `/inventory/products/${productKey}/view` : '/inventory/reorder';
									return (
										<Box
											key={String(item?.inventory_id ?? item?.id ?? item?.sku ?? item?.name)}
											component={Link}
											href={href}
											className="flex items-center justify-between py-2 no-underline"
											sx={{
												color: 'inherit',
												borderRadius: 1.5,
												px: 1,
												mx: -1,
												'&:hover': { bgcolor: 'action.hover' }
											}}
										>
											<Box className="min-w-0">
												<Typography className="font-semibold truncate">{item?.name ?? '—'}</Typography>
												<Typography variant="body2" color="text.secondary" className="truncate">
													{[
														item?.warehouse_name,
														item?.sku,
														(item?.inventory ?? item?.current) != null
															? `Stock: ${item?.inventory ?? item?.current}`
															: null,
														(item?.minimum ?? item?.reorderAt) != null
															? `Reorder at ${item?.minimum ?? item?.reorderAt}`
															: null
													]
														.filter(Boolean)
														.join(' · ')}
												</Typography>
											</Box>
											<FuseSvgIcon size={18} color="action">
												heroicons-outline:chevron-right
											</FuseSvgIcon>
										</Box>
									);
								})}
								{!lowStockLoading && lowStock.length === 0 && (
									<Typography variant="body2" color="text.secondary">
										No items below reorder point.
									</Typography>
								)}
							</Paper>

							<Paper elevation={0} sx={{ ...cardSx, p: 2.5 }}>
								<Box className="flex items-center justify-between">
									<Box>
										<Typography sx={{ fontWeight: 700 }}>Expiring soon</Typography>
										<Typography variant="body2" color="text.secondary">
											{expiringLoading ? 'Loading…' : `${expiring.length} in next 30 days`}
										</Typography>
									</Box>
									<Button component={Link} href="/inventory/expiring" size="small">
										View all
									</Button>
								</Box>
								<Divider className="my-3" />
								{expiring.slice(0, 4).map((item: any) => {
									const productKey = item?.slug;
									const href = productKey
										? `/inventory/products/${productKey}/view`
										: '/inventory/expiring';
									return (
										<Box
											key={String(item?.id ?? item?.sku ?? item?.name)}
											component={Link}
											href={href}
											className="flex items-center justify-between py-2 no-underline"
											sx={{
												color: 'inherit',
												borderRadius: 1.5,
												px: 1,
												mx: -1,
												'&:hover': { bgcolor: 'action.hover' }
											}}
										>
											<Box className="min-w-0">
												<Typography className="font-semibold truncate">
													{item?.name ?? item?.product_name ?? '—'}
												</Typography>
												<Typography variant="body2" color="text.secondary" className="truncate">
													{[
														item?.sku,
														item?.expiryDate ? `Expires ${item.expiryDate}` : null,
														typeof item?.daysLeft === 'number' ? `${item.daysLeft}d` : null
													]
														.filter(Boolean)
														.join(' · ')}
												</Typography>
											</Box>
											<FuseSvgIcon size={18} color="action">
												heroicons-outline:chevron-right
											</FuseSvgIcon>
										</Box>
									);
								})}
								{!expiringLoading && expiring.length === 0 && (
									<Typography variant="body2" color="text.secondary">
										No products expiring soon.
									</Typography>
								)}
							</Paper>
						</div>
					</div>
				</Box>
			}
		/>
	);
}

export default AnalyticsDashboardApp;
