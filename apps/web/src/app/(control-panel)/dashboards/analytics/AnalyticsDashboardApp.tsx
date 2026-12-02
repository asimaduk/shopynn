'use client';

import FusePageSimple from '@fuse/core/FusePageSimple';
import { styled } from '@mui/material/styles';
import * as React from 'react';
import FuseLoading from '@fuse/core/FuseLoading';
import AnalyticsDashboardAppHeader from './AnalyticsDashboardAppHeader';
import Paper from '@mui/material/Paper';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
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

const ReactApexChart = dynamic(() => import('react-apexcharts'), { ssr: false });

const Root = styled(FusePageSimple)(({ theme }) => ({
	'& .FusePageSimple-header': {
		backgroundColor: theme.palette.background.paper,
		boxShadow: `inset 0 -1px 0 0px  ${theme.palette.divider}`
	}
}));

/**
 * Shopynn - Admin Dashboard
 */
function AnalyticsDashboardApp() {
	const { data: user } = useUser();
	const isMobile = useThemeMediaQuery((theme) => theme.breakpoints.down('lg'));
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

	/** The API omits shop-wide money figures for staff without dashboard.financials.view. */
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
	const monthSalesCount = Number(dash?.sales?.monthCount ?? 0);
	const weekSales = last7.reduce((sum: number, d: any) => sum + Number(d?.total ?? d?.value ?? 0), 0);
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
		return dt.toLocaleDateString('en-US', { day: '2-digit', month: 'short' });
	});
	const chartSeries = [
		{
			name: 'Sales',
			data: last7.map((d: any) => Number(d?.total ?? d?.value ?? 0))
		}
	];

	const chartOptions: ApexOptions = {
		chart: {
			fontFamily: 'inherit',
			foreColor: 'inherit',
			type: 'line',
			height: 280,
			toolbar: { show: false },
			zoom: { enabled: false }
		},
		stroke: { width: 3, curve: 'smooth' },
		dataLabels: { enabled: false },
		grid: { strokeDashArray: 4 },
		xaxis: { categories: chartCategories },
		yaxis: { labels: { formatter: (v) => `${Math.round(Number(v) || 0)}` } },
		tooltip: { shared: true, intersect: false }
	};

	return (
		<Root
			header={<AnalyticsDashboardAppHeader />}
			scroll={isMobile ? 'normal' : 'content'}
			content={
				<div className="w-full pt-4 sm:pt-6">
					<div className="w-full px-6 md:px-8 pb-10 space-y-6">
						{/* Performance */}
						<Paper
							elevation={0}
							sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}
						>
							<Box className="flex items-baseline justify-between gap-3 px-5 py-3.5">
								<Typography
									sx={{
										fontSize: 12,
										fontWeight: 700,
										letterSpacing: '0.08em',
										textTransform: 'uppercase',
										color: 'text.secondary'
									}}
								>
									Performance
								</Typography>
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
										lg: `repeat(${showFinancials ? 4 : 1}, minmax(0, 1fr))`
									}
								}}
							>
								{[
									{
										label: 'Sales',
										value: totalSales,
										lines: [`This month ${formatGhsCurrency(monthSales, 2, 2)}`]
									},
									...(showFinancials
										? [
												{
													label: 'Purchases',
													value: totalPurchases,
													lines: [`This month ${formatGhsCurrency(monthPurchases, 2, 2)}`]
												},
												{
													label: 'Expenses',
													value: totalExpenses,
													lines: [`This month ${formatGhsCurrency(monthExpenses, 2, 2)}`]
												},
												{
													label: 'Net profit',
													value: netProfit,
													lines: [
														`Gross ${formatGhsCurrency(grossProfit, 2, 2)}`,
														`This month ${formatGhsCurrency(monthNet, 2, 2)}`
													],
													signed: true
												}
											]
										: [])
								].map((metric) => (
									<Box key={metric.label} sx={{ bgcolor: 'background.paper', px: 2.5, py: 2.5 }}>
										<Typography variant="body2" color="text.secondary" className="font-medium">
											{metric.label}
										</Typography>
										<Typography
											sx={{
												mt: 1,
												fontSize: { xs: '1.35rem', sm: '1.5rem' },
												fontWeight: 600,
												letterSpacing: '-0.03em',
												lineHeight: 1.15,
												fontVariantNumeric: 'tabular-nums',
												color: metric.signed && metric.value < 0 ? 'error.main' : 'text.primary'
											}}
										>
											{formatGhsCurrency(metric.value, 2, 2)}
										</Typography>
										<Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
											{metric.lines.map((line) => (
												<Typography key={line} variant="caption" color="text.secondary" sx={{ lineHeight: 1.45 }}>
													{line}
												</Typography>
											))}
										</Box>
									</Box>
								))}
							</Box>
						</Paper>

						{/* Balances */}
						{(canViewAr || canViewAp || canViewCashbook) && (
							<Paper
								elevation={0}
								sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}
							>
								<Box className="flex items-baseline justify-between gap-3 px-5 py-3.5">
									<Typography
										sx={{
											fontSize: 12,
											fontWeight: 700,
											letterSpacing: '0.08em',
											textTransform: 'uppercase',
											color: 'text.secondary'
										}}
									>
										Balances
									</Typography>
									<Typography variant="caption" color="text.secondary">
										Open now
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
											lg: `repeat(${[canViewAr, canViewAp, canViewCashbook].filter(Boolean).length}, minmax(0, 1fr))`
										}
									}}
								>
									{canViewAr && (
										<Box sx={{ bgcolor: 'background.paper', px: 2.5, py: 2.5, display: 'flex', flexDirection: 'column' }}>
											<Typography variant="body2" color="text.secondary" className="font-medium">
												Customers owe you
											</Typography>
											<Typography
												sx={{
													mt: 1,
													fontSize: { xs: '1.35rem', sm: '1.5rem' },
													fontWeight: 600,
													letterSpacing: '-0.03em',
													lineHeight: 1.15,
													fontVariantNumeric: 'tabular-nums'
												}}
											>
												{formatGhsCurrency(customersOwed, 2, 2)}
											</Typography>
											<Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
												{debtorCount === 1 ? '1 customer' : `${debtorCount.toLocaleString()} customers`} with
												open credit
											</Typography>
											<Box
												component={Link}
												href="/trading/sales/outstanding"
												sx={{
													mt: 'auto',
													pt: 2,
													display: 'inline-flex',
													alignItems: 'center',
													gap: 0.5,
													color: 'text.secondary',
													textDecoration: 'none',
													fontSize: '0.8125rem',
													fontWeight: 600,
													'&:hover': { color: 'text.primary' }
												}}
											>
												Customer balances
												<FuseSvgIcon size={14}>heroicons-outline:arrow-right</FuseSvgIcon>
											</Box>
										</Box>
									)}
									{canViewAp && (
										<Box sx={{ bgcolor: 'background.paper', px: 2.5, py: 2.5, display: 'flex', flexDirection: 'column' }}>
											<Typography variant="body2" color="text.secondary" className="font-medium">
												You owe suppliers
											</Typography>
											<Typography
												sx={{
													mt: 1,
													fontSize: { xs: '1.35rem', sm: '1.5rem' },
													fontWeight: 600,
													letterSpacing: '-0.03em',
													lineHeight: 1.15,
													fontVariantNumeric: 'tabular-nums'
												}}
											>
												{formatGhsCurrency(suppliersOwed, 2, 2)}
											</Typography>
											<Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
												{creditorCount === 1 ? '1 supplier' : `${creditorCount.toLocaleString()} suppliers`} unpaid
											</Typography>
											<Box
												component={Link}
												href="/trading/purchases/outstanding"
												sx={{
													mt: 'auto',
													pt: 2,
													display: 'inline-flex',
													alignItems: 'center',
													gap: 0.5,
													color: 'text.secondary',
													textDecoration: 'none',
													fontSize: '0.8125rem',
													fontWeight: 600,
													'&:hover': { color: 'text.primary' }
												}}
											>
												Supplier balances
												<FuseSvgIcon size={14}>heroicons-outline:arrow-right</FuseSvgIcon>
											</Box>
										</Box>
									)}
									{canViewCashbook && (
										<Box sx={{ bgcolor: 'background.paper', px: 2.5, py: 2.5, display: 'flex', flexDirection: 'column' }}>
											<Typography variant="body2" color="text.secondary" className="font-medium">
												Cash on hand
											</Typography>
											<Typography
												sx={{
													mt: 1,
													fontSize: { xs: '1.35rem', sm: '1.5rem' },
													fontWeight: 600,
													letterSpacing: '-0.03em',
													lineHeight: 1.15,
													fontVariantNumeric: 'tabular-nums',
													color: cashOnHand < 0 ? 'error.main' : 'text.primary'
												}}
											>
												{formatGhsCurrency(cashOnHand, 2, 2)}
											</Typography>
											<Box sx={{ mt: 1.5, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
												{[
													{ label: 'Till', value: tillBalance },
													{ label: 'MoMo', value: momoBalance },
													{ label: 'Bank', value: bankBalance }
												].map((wallet) => (
													<Box key={wallet.label} className="flex items-baseline justify-between gap-3">
														<Typography variant="caption" color="text.secondary">
															{wallet.label}
														</Typography>
														<Typography
															variant="caption"
															sx={{
																fontWeight: 600,
																fontVariantNumeric: 'tabular-nums',
																color: wallet.value < 0 ? 'error.main' : 'text.primary'
															}}
														>
															{formatGhsCurrency(wallet.value, 2, 2)}
														</Typography>
													</Box>
												))}
											</Box>
											<Box
												component={Link}
												href="/reports/cashbook"
												sx={{
													mt: 'auto',
													pt: 2,
													display: 'inline-flex',
													alignItems: 'center',
													gap: 0.5,
													color: 'text.secondary',
													textDecoration: 'none',
													fontSize: '0.8125rem',
													fontWeight: 600,
													'&:hover': { color: 'text.primary' }
												}}
											>
												Cashbook
												<FuseSvgIcon size={14}>heroicons-outline:arrow-right</FuseSvgIcon>
											</Box>
										</Box>
									)}
								</Box>
							</Paper>
						)}

						{/* Unfinished work */}
						<Paper className="p-5 rounded-xl shadow-sm">
							<Box className="flex flex-wrap items-center justify-between gap-2">
								<Box>
									<Typography className="text-base font-semibold">Unfinished work</Typography>
									<Typography variant="body2" color="text.secondary">
										{unfinishedCount > 0
											? `${unfinishedCount} item${unfinishedCount === 1 ? '' : 's'} waiting`
											: 'Nothing parked right now'}
									</Typography>
								</Box>
								<Chip
									size="small"
									color={unfinishedCount > 0 ? 'warning' : 'success'}
									variant={unfinishedCount > 0 ? 'filled' : 'outlined'}
									label={unfinishedCount > 0 ? 'Action needed' : 'Clear'}
								/>
							</Box>
							<div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
								<Box
									className="flex flex-col rounded-xl p-4"
									sx={{ bgcolor: 'action.hover' }}
								>
									<Box className="flex items-start justify-between gap-3">
										<Box>
											<Typography className="text-3xl font-semibold leading-none">
												{pendingSalesCount}
											</Typography>
											<Typography className="mt-2 font-medium">Pending sales</Typography>
											<Typography variant="body2" color="text.secondary">
												Drafts waiting to upload
											</Typography>
										</Box>
										<FuseSvgIcon size={22} color="action">
											heroicons-outline:clock
										</FuseSvgIcon>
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
									className="flex flex-col rounded-xl p-4"
									sx={{ bgcolor: 'action.hover' }}
								>
									<Box className="flex items-start justify-between gap-3">
										<Box>
											<Typography className="text-3xl font-semibold leading-none">
												{canViewPendingMomo ? pendingMomoCount : '—'}
											</Typography>
											<Typography className="mt-2 font-medium">Pending MoMo</Typography>
											<Typography variant="body2" color="text.secondary">
												{canViewPendingMomo ? 'Payments parked at the till' : 'Not available on your role'}
											</Typography>
										</Box>
										<FuseSvgIcon size={22} color="action">
											heroicons-outline:device-phone-mobile
										</FuseSvgIcon>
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

						{/* Everyday shop snapshot */}
						<div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
							<Paper className="p-5 rounded-xl shadow-sm">
								<Box className="flex items-center justify-between gap-2">
									<Typography className="text-base font-semibold">Today</Typography>
									<Chip
										size="small"
										color={todaySalesCount > 0 ? 'success' : 'default'}
										variant={todaySalesCount > 0 ? 'filled' : 'outlined'}
										label={
											todaySalesCount === 1
												? '1 sale'
												: `${todaySalesCount.toLocaleString()} sales`
										}
									/>
								</Box>
								<Typography className="text-2xl font-semibold mt-3">
									{formatGhsCurrency(todaySales, 2, 2)}
								</Typography>
								<Typography variant="body2" color="text.secondary" className="mt-1">
									Money taken in sales today
								</Typography>
								<Button
									component={Link}
									href="/dashboards/analytics/daily-sales"
									variant="text"
									size="small"
									className="mt-3 px-0"
									endIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-right</FuseSvgIcon>}
								>
									Daily sales
								</Button>
							</Paper>

							<Paper className="p-5 rounded-xl shadow-sm">
								<Box className="flex items-center justify-between gap-2">
									<Typography className="text-base font-semibold">This month</Typography>
									<Chip
										size="small"
										color="primary"
										variant="outlined"
										label={
											monthSalesCount === 1
												? '1 sale'
												: `${monthSalesCount.toLocaleString()} sales`
										}
									/>
								</Box>
								<Typography className="text-2xl font-semibold mt-3">
									{formatGhsCurrency(monthSales, 2, 2)}
								</Typography>
								<Typography variant="body2" color="text.secondary" className="mt-1">
									Last 7 days: {formatGhsCurrency(weekSales, 2, 2)}
								</Typography>
								<Button
									component={Link}
									href="/trading/sales"
									variant="text"
									size="small"
									className="mt-3 px-0"
									endIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-right</FuseSvgIcon>}
								>
									All sales
								</Button>
							</Paper>

							<Paper className="p-5 rounded-xl shadow-sm">
								<Box className="flex items-center justify-between gap-2">
									<Typography className="text-base font-semibold">Needs attention</Typography>
									<Chip
										size="small"
										color={attentionCount > 0 ? 'warning' : 'success'}
										variant={attentionCount > 0 ? 'filled' : 'outlined'}
										label={attentionCount > 0 ? `${attentionCount} items` : 'All clear'}
									/>
								</Box>
								<Box className="mt-3 space-y-2">
									<Box className="flex items-center justify-between gap-2">
										<Typography variant="body2" color="text.secondary">
											Below reorder point
										</Typography>
										<Typography className="font-semibold">{reorderCount.toLocaleString()}</Typography>
									</Box>
									<Box className="flex items-center justify-between gap-2">
										<Typography variant="body2" color="text.secondary">
											Expiring in 30 days
										</Typography>
										<Typography className="font-semibold">{expiringCount.toLocaleString()}</Typography>
									</Box>
									<Box className="flex items-center justify-between gap-2">
										<Typography variant="body2" color="text.secondary">
											Near low stock
										</Typography>
										<Typography className="font-semibold">{nearLow.toLocaleString()}</Typography>
									</Box>
								</Box>
								<Button
									component={Link}
									href="/inventory/reorder"
									variant="text"
									size="small"
									className="mt-3 px-0"
									endIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-right</FuseSvgIcon>}
								>
									Review stock
								</Button>
							</Paper>
						</div>

						{/* Sales chart */}
						<Paper className="p-5 rounded-xl shadow-sm">
							<Box className="flex items-center justify-between gap-3">
								<Box>
									<Typography className="text-lg font-semibold">Sales (last 7 days)</Typography>
									<Typography variant="body2" color="text.secondary">
										Trend overview
									</Typography>
								</Box>
								<Button
									component={Link}
									href="/dashboards/analytics/daily-sales"
									variant="text"
									endIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-right</FuseSvgIcon>}
								>
									View daily sales
								</Button>
							</Box>
							<Box className="mt-4">
								<ReactApexChart options={chartOptions} series={chartSeries as any} height={280} />
							</Box>
						</Paper>

						{/* Best sellers */}
						{canViewTopSellers && (
							<Paper className="p-5 rounded-xl shadow-sm">
								<Box className="flex items-center justify-between gap-3">
									<Box>
										<Typography className="text-lg font-semibold">Best sellers this week</Typography>
										<Typography variant="body2" color="text.secondary">
											Top products by revenue (last 7 days)
										</Typography>
									</Box>
									<Button component={Link} href="/reports/top-products" variant="text">
										Full report
									</Button>
								</Box>
								<Divider className="my-4" />
								{topLoading ? (
									<Typography variant="body2" color="text.secondary">
										Loading…
									</Typography>
								) : topProducts.length === 0 ? (
									<Typography variant="body2" color="text.secondary">
										No sales in the last 7 days yet.
									</Typography>
								) : (
									topProducts.map((item: any, index: number) => (
										<Box
											key={String(item?.product_id ?? item?.sku ?? item?.product_name ?? index)}
											className="flex items-center justify-between gap-3 py-2"
										>
											<Box className="min-w-0 flex items-center gap-3">
												<Chip size="small" label={`#${index + 1}`} variant="outlined" />
												<Box className="min-w-0">
													<Typography className="font-medium truncate">
														{item?.product_name ?? '—'}
													</Typography>
													<Typography variant="body2" color="text.secondary" className="truncate">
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
											<Typography className="font-semibold shrink-0">
												{formatGhsCurrency(Number(item?.total_revenue ?? 0), 2, 2)}
											</Typography>
										</Box>
									))
								)}
							</Paper>
						)}

						{/* Stock valuation + status */}
						<div className={`grid grid-cols-1 gap-4 ${showFinancials ? 'lg:grid-cols-2' : ''}`}>
							{showFinancials && (
								<Paper className="p-5 rounded-xl shadow-sm">
									<Box className="flex items-center justify-between">
										<Box>
											<Typography className="text-lg font-semibold">Stock valuation</Typography>
											<Typography variant="body2" color="text.secondary">
												Inventory at cost (actual cost × qty)
											</Typography>
										</Box>
										<Chip
											size="small"
											color="primary"
											variant="outlined"
											label={`${activeProducts} products`}
										/>
									</Box>
									<Typography className="text-3xl font-semibold mt-4">
										{formatGhsCurrency(stockValue, 2, 2)}
									</Typography>
									<Typography variant="body2" color="text.secondary" className="mt-2">
										Avg per product: {formatGhsCurrency(avgValuePerProduct, 2, 2)}
									</Typography>
								</Paper>
							)}

							<Paper className="p-5 rounded-xl shadow-sm">
								<Box className="flex items-center justify-between">
									<Box>
										<Typography className="text-lg font-semibold">Stock status</Typography>
										<Typography variant="body2" color="text.secondary">
											{activeProducts} active products
										</Typography>
									</Box>
									<Button component={Link} href="/inventory/products" variant="text">
										View inventory
									</Button>
								</Box>
								<Box className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
									<Box className="p-3 rounded-lg bg-green-50 border border-green-200">
										<Typography variant="caption" color="text.secondary">
											High stock
										</Typography>
										<Typography className="text-xl font-semibold">
											{highStock.toLocaleString()}
										</Typography>
										<Typography variant="caption" color="text.secondary">
											{activeProducts > 0
												? highStock > 0 && (highStock / activeProducts) * 100 < 1
													? '<1% of products'
													: `${Math.round((highStock / activeProducts) * 100)}% of products`
												: '0% of products'}
										</Typography>
									</Box>
									<Box className="p-3 rounded-lg bg-amber-50 border border-amber-200">
										<Typography variant="caption" color="text.secondary">
											Near low
										</Typography>
										<Typography className="text-xl font-semibold">{nearLow.toLocaleString()}</Typography>
										<Typography variant="caption" color="text.secondary">
											{activeProducts > 0
												? nearLow > 0 && (nearLow / activeProducts) * 100 < 1
													? '<1% of products'
													: `${Math.round((nearLow / activeProducts) * 100)}% of products`
												: '0% of products'}
										</Typography>
									</Box>
									<Box className="p-3 rounded-lg bg-red-50 border border-red-200">
										<Typography variant="caption" color="text.secondary">
											Low stock
										</Typography>
										<Typography className="text-xl font-semibold">{low.toLocaleString()}</Typography>
										<Typography variant="caption" color="text.secondary">
											{activeProducts > 0
												? low > 0 && (low / activeProducts) * 100 < 1
													? '<1% of products'
													: `${Math.round((low / activeProducts) * 100)}% of products`
												: '0% of products'}
										</Typography>
									</Box>
								</Box>
							</Paper>
						</div>

						{/* Low stock + expiring soon */}
						<div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
							<Paper className="p-5 rounded-xl shadow-sm">
								<Box className="flex items-center justify-between">
									<Box>
										<Typography className="text-lg font-semibold">Items to reorder</Typography>
										<Typography variant="body2" color="text.secondary">
											{lowStockLoading ? 'Loading…' : `${lowStock.length} below reorder point`}
										</Typography>
									</Box>
									<Button component={Link} href="/inventory/reorder" variant="text">
										View all
									</Button>
								</Box>
								<Divider className="my-4" />
								{lowStock.slice(0, 4).map((item: any) => {
									const productKey = item?.slug || item?.product_id || item?.id;
									const href = productKey ? `/inventory/products/${productKey}/view` : '/inventory/reorder';
									return (
										<Box
											key={String(item?.inventory_id ?? item?.id ?? item?.sku ?? item?.name)}
											component={Link}
											href={href}
											className="flex items-center justify-between py-2 no-underline"
											sx={{
												color: 'inherit',
												borderRadius: 1,
												px: 1,
												mx: -1,
												'&:hover': { bgcolor: 'action.hover' }
											}}
										>
											<Box className="min-w-0">
												<Typography className="font-medium truncate">{item?.name ?? '—'}</Typography>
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

							<Paper className="p-5 rounded-xl shadow-sm">
								<Box className="flex items-center justify-between">
									<Box>
										<Typography className="text-lg font-semibold">Expiring soon</Typography>
										<Typography variant="body2" color="text.secondary">
											{expiringLoading ? 'Loading…' : `${expiring.length} in next 30 days`}
										</Typography>
									</Box>
									<Button component={Link} href="/inventory/expiring" variant="text">
										View all
									</Button>
								</Box>
								<Divider className="my-4" />
								{expiring.slice(0, 4).map((item: any) => {
									const productKey = item?.slug || item?.product_id || item?.id;
									const href = productKey ? `/inventory/products/${productKey}/view` : '/inventory/expiring';
									return (
										<Box
											key={String(item?.id ?? item?.sku ?? item?.name)}
											component={Link}
											href={href}
											className="flex items-center justify-between py-2 no-underline"
											sx={{
												color: 'inherit',
												borderRadius: 1,
												px: 1,
												mx: -1,
												'&:hover': { bgcolor: 'action.hover' }
											}}
										>
											<Box className="min-w-0">
												<Typography className="font-medium truncate">{item?.name ?? item?.product_name ?? '—'}</Typography>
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
				</div>
			}
		/>
	);
}

export default AnalyticsDashboardApp;
