import React, { useState, useEffect, useMemo } from 'react';
import { View, Dimensions, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { LineChart } from 'react-native-gifted-charts';
import PushNotification from 'react-native-push-notification';

import { Lucide } from '@react-native-vector-icons/lucide';
import Header from '../../components/main_header';
import AppText from '../../components/text';
import AnalyticsRingChart from '../../components/AnalyticsRingChart';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { dashColors } from '../../theme/dashboardTheme';
import { dashboard as dashboardApi, inventories, normalizeList } from '../../services/api';
import { canAccessScreen } from '../../utils/permissions';
import { normalizeLowStockList } from '../../utils/normalizeLowStockItem';
import {
    buildLowStockNotificationPayload,
    LOW_STOCK_NOTIFICATION_ID,
    takeNewlyLowStockKeys,
} from '../../utils/notificationNavigation';

const { width } = Dimensions.get('window');

const formatter = new Intl.NumberFormat('en-GH', {
    style: 'currency',
    currency: 'GHS',
});

const Dashboard = ({ navigation, route }) => {
    const user = useSelector(({ user }) => user);
    const subscriptionFeatures = useSelector(({ appSettings }) => appSettings?.subscriptionFeatures || []);
    const { colors } = useTheme();
    const insets = useSafeAreaInsets();
    const [data, setData] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [selectedBar, setSelectedBar] = useState(null);
    const [metrics, setMetrics] = useState({
        totalSales: 0,
        totalPurchases: 0,
        totalExpenditures: 0,
        totalProfit: 0,
        salesChange: 0,
        purchasesChange: 0,
        expendituresChange: 0,
        profitChange: 0,
        activeProducts: 0,
        lowStock: 0,
        nearLowStock: 0,
        highStock: 0,
        totalStockValue: 0,
    });
    const [itemsToReorder, setItemsToReorder] = useState([]);
    const [expiringSoon, setExpiringSoon] = useState([]);
    const canNewSale = canAccessScreen(user, 'NewSale', subscriptionFeatures);
    const canQuickVend = canAccessScreen(user, 'QuickVend', subscriptionFeatures);
    /** Hidden on the dashboard until Quick Vend is ready for this release. */
    const showQuickVendOnDashboard = false;
    const canNewPurchase = canAccessScreen(user, 'NewPurchase', subscriptionFeatures);
    const canTransfers = canAccessScreen(user, 'ProductTransfers', subscriptionFeatures);
    const canAdjustments = canAccessScreen(user, 'AdjustedQuantities', subscriptionFeatures);
    const canCorrectStock = canAccessScreen(user, 'CorrectStock', subscriptionFeatures);
    const canReorder = canAccessScreen(user, 'ItemsToReorder', subscriptionFeatures);
    const canExpiring = canAccessScreen(user, 'ExpiringSoon', subscriptionFeatures);
    const canInventory = canAccessScreen(user, 'Inventory', subscriptionFeatures);
    const canDailySales = canAccessScreen(user, 'DailySales', subscriptionFeatures);
    /** The API omits shop-wide money figures for staff without dashboard.financials.view. */
    const showFinancials = Boolean(metrics.profit && metrics.purchases);

    useEffect(()=> {
        loadDashboardData();
    },[]);

    const notifyNewlyLowStock = async (lowItems) => {
        try {
            const newlyLow = await takeNewlyLowStockKeys(user?.id ?? user?.email, lowItems.map((item) => item.key ?? item.id));
            if (newlyLow.length === 0) return;
            const payload = buildLowStockNotificationPayload(lowItems.length);
            PushNotification.localNotification({
                id: LOW_STOCK_NOTIFICATION_ID,
                channelId: 'channel-shopynn',
                title: 'Low stock',
                message: `${lowItems.length} item(s) below reorder point.`,
                playSound: true,
                smallIcon: 'ic_notification',
                largeIcon: 'ic_launcher',
                color: '#0A74DA',
                invokeApp: true,
                userInfo: payload,
                ...payload,
                data: JSON.stringify(payload),
            });
        } catch (_) {}
    };

    const loadDashboardData = async () => {
        setIsLoading(true);
        try {
            const defaultMetrics = {
                totalSales: 0,
                totalPurchases: 0,
                totalExpenditures: 0,
                totalProfit: 0,
                salesChange: 0,
                purchasesChange: 0,
                expendituresChange: 0,
                profitChange: 0,
                activeProducts: 0,
                lowStock: 0,
                nearLowStock: 0,
                highStock: 0,
                totalStockValue: 0,
            };
            try {
                const dash = await dashboardApi.get({ recentLimit: 5 });
                // console.log('dash', dash);
                if (dash && typeof dash === 'object') {
                    setMetrics({ ...defaultMetrics, ...dash });
                    // if (Array.isArray(dash.recentSales)) setData(dash.recentSales.length ? dash.recentSales : chartData);

                    if(dash.sales?.last7DaysByDay?.length > 0){
                        const chartData = [];
                        dash.sales?.last7DaysByDay?.forEach(day => {
                            day.value = day.total;
                            day.label = addOrdinalSuffix(new Date(day.date).getDate());
                            chartData.push(day);
                        });
                        setData(chartData);
                        // console.log('api chartData', chartData);
                    }
                    else {
                        const chartData = last7Days();
                        // console.log('chartData local', chartData);
                        setData(chartData);
                    }
                } else {
                    setMetrics(defaultMetrics);
                }
                const [lowStockRes, expiringRes] = await Promise.all([
                    inventories.lowStock(undefined, { skipErrorAlert: true }).catch(() => null),
                    inventories.expiring({ days: 30 }, { skipErrorAlert: true }).catch(() => null),
                ]);
                const lowItems = normalizeLowStockList(normalizeList(lowStockRes));
                setItemsToReorder(lowItems);
                if (lowStockRes != null && canReorder) void notifyNewlyLowStock(lowItems);
                setExpiringSoon(normalizeList(expiringRes).length ? normalizeList(expiringRes) : [
                    // { id: '1', name: 'Fan Yogurt', sku: 'FY1', expiryDate: '2025-03-05', daysLeft: 14, qty: 4 },
                    // { id: '2', name: 'Milk 1L', sku: 'ML1L', expiryDate: '2025-03-15', daysLeft: 24, qty: 24 },
                ]);
            } catch (_) {
                setMetrics(defaultMetrics);
                setData(last7Days());
                setItemsToReorder([
                    // { id: '1', name: 'Tampico Medium', sku: 'Tam500', current: 21, reorderAt: 30 },
                    // { id: '2', name: 'Coca Cola 500ml', sku: 'CC500', current: 8, reorderAt: 24 },
                ]);
                setExpiringSoon([
                    // { id: '1', name: 'Fan Yogurt', sku: 'FY1', expiryDate: '2025-03-05', daysLeft: 14, qty: 4 },
                    // { id: '2', name: 'Milk 1L', sku: 'ML1L', expiryDate: '2025-03-15', daysLeft: 24, qty: 24 },
                ]);
            }
        } catch (error) {
            console.error('Error loading dashboard data:', error);
        } finally {
            setIsLoading(false);
        }
    }

    const onRefresh = async () => {
        setRefreshing(true);
        await loadDashboardData();
        setRefreshing(false);
    }

    function getRandomInt(min, max) {
        const minCeiled = Math.ceil(min);
        const maxFloored = Math.floor(max);
        return Math.floor(Math.random() * (maxFloored - minCeiled) + minCeiled);
    }

    function last7Days () {
        // const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

        var result = [];
        for (var i=0; i<7; i++) {
            var d = new Date();
            d.setDate(d.getDate() - i);
            result.push({label: addOrdinalSuffix(d.getDate()), value: 0})
        }

        return(result.reverse());
    }

    const addOrdinalSuffix = (day) => {
        // Handle numbers 11, 12, and 13, which all use "th"
        if (day > 3 && day < 21) {
            return day + "th";
        }

        // Determine the suffix based on the last digit
        switch (day % 10) {
            case 1:
                return day + "st";
            case 2:
                return day + "nd";
            case 3:
                return day + "rd";
            default:
                return day + "th";
        }
    }

    const formatDate = (date) => {
        return new Date(date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    }

    const formatCurrency = (value) => {
        if (value >= 1000000) {
            return `GH₵ ${(value / 1000000).toFixed(1)}M`;
        } else if (value >= 1000) {
            return `GH₵ ${(value / 1000).toFixed(1)}K`;
        }
        return formatter.format(value).replace(/GH₵\s?|GHS\s?/, 'GH₵ ');
    };

    const todayKey = new Date().toISOString().slice(0, 10);
    const todayRow = Array.isArray(data) ? data.find((d) => String(d?.date ?? '').slice(0, 10) === todayKey) : null;
    const todaySales = Number(todayRow?.total ?? todayRow?.value ?? 0);
    const todaySalesCount = Number(todayRow?.count ?? 0);
    const weekSales = (Array.isArray(data) ? data : []).reduce((sum, d) => sum + Number(d?.value ?? d?.total ?? 0), 0);
    const monthSales = Number(metrics.sales?.monthRevenue ?? 0);
    const netProfit = Number(metrics.profit?.net ?? 0);
    const activeProducts = Number(metrics.products?.activeProducts ?? 0);
    const highStock = Number(metrics.stockStatus?.highStockTotal ?? metrics.highStock ?? 0);
    const nearLow = Number(metrics.stockStatus?.nearLowTotal ?? metrics.nearLowStock ?? 0);
    const lowStockTotal = Number(metrics.stockStatus?.lowStockTotal ?? metrics.lowStock ?? 0);
    const stockTotal = Math.max(highStock + nearLow + lowStockTotal, 1);
    const stockHealthyPct = Math.round((highStock / stockTotal) * 100);
    const reorderCount = Array.isArray(itemsToReorder) ? itemsToReorder.length : 0;
    const expiringCount = Array.isArray(expiringSoon) ? expiringSoon.length : 0;
    const attentionCount = reorderCount + expiringCount;

    const barData = useMemo(
        () =>
            (Array.isArray(data) ? data : []).map((d) => ({
                value: Number(d?.value ?? d?.total ?? 0),
                label: d?.label ?? '',
            })),
        [data]
    );
    const barMax = Math.max(...barData.map((d) => d.value), 1);

    const stockRingSlices = useMemo(
        () => [
            { label: 'Healthy', value: highStock, color: dashColors.teal },
            { label: 'Near low', value: nearLow, color: dashColors.amber },
            { label: 'Low stock', value: lowStockTotal, color: dashColors.coral },
        ],
        [highStock, nearLow, lowStockTotal]
    );

    const MetricCard = ({
        icon,
        accent,
        title,
        valueLabel,
        hint,
        valueColor,
        onPress,
    }) => {
        const accentMain = accent?.main || dashColors.coral;
        const accentSoft = accent?.soft || dashColors.coralSoft;
        const card = (
            <View style={[styles.metricCard, { backgroundColor: colors.surface, borderColor: colors.borderLight || colors.border }]}>
                <View style={[styles.metricAccentBar, { backgroundColor: accentMain }]} />
                <View style={styles.metricBody}>
                    <View style={styles.metricHeader}>
                        <AppText label={title} fontSize={12} color={colors.textTertiary} style={{ flex: 1 }} numberOfLines={1} />
                        <View style={[styles.metricIconContainer, { backgroundColor: accentSoft }]}>
                            <Lucide name={icon} size={18} color={accentMain} />
                        </View>
                    </View>
                    <AppText
                        label={valueLabel}
                        variant={1}
                        fontSize={20}
                        color={valueColor || colors.text}
                        style={styles.metricValue}
                        numberOfLines={1}
                    />
                    {hint ? (
                        <AppText label={hint} fontSize={11} color={colors.textTertiary} numberOfLines={1} />
                    ) : null}
                </View>
            </View>
        );
        if (!onPress) return card;
        return (
            <TouchableOpacity activeOpacity={0.75} onPress={onPress} style={{ flex: 1 }}>
                {card}
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView style={{flex:1,backgroundColor:colors.background}} edges={['left', 'right']}>
            <Header navigation={navigation} screen="dashboard" />
            {isLoading && !refreshing ? (
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={config.THEME_COLOR} />
                    <AppText label={'Loading analytics...'} color={colors.textTertiary} style={{marginTop:10}} />
                </View>
            ) : (
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    style={{ flex: 1 }}
                    // Tab bar is absolute (56 + home-indicator). Pad content only enough to clear it.
                    contentContainerStyle={{ paddingBottom: 56 + Math.max(insets.bottom, 8) + 8 }}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={config.THEME_COLOR} />
                    }>
                    
                    {/* Quick Actions - primary tasks first for task-oriented UX */}
                    <View style={[styles.quickActionsContainer, { backgroundColor: colors.surface }]}>
                        <AppText label="Quick actions" variant={1} fontSize={15} color={colors.text} style={styles.quickActionsTitle} />
                        <View style={styles.quickActionsRow}>
                            {/* <TouchableOpacity
                                activeOpacity={0.7}
                                onPress={() => navigation.navigate('BarcodeScanner', { returnScreen: 'NewSale' })}
                                style={[styles.quickActionBtn, { backgroundColor: '#0ea5e918' }]}>
                                <Lucide name="scan-barcode" size={22} color="#0ea5e9" />
                                <AppText label="Scan" fontSize={12} color="#0ea5e9" style={{ marginTop: 6 }} />
                            </TouchableOpacity> */}
                            {canNewSale && (
                                <TouchableOpacity
                                    activeOpacity={0.7}
                                    accessibilityRole="button"
                                    accessibilityLabel="New Sale"
                                    onPress={() => navigation.navigate('NewSale')}
                                    style={[styles.quickActionBtn, { backgroundColor: '#10b98118' }]}>
                                    <Lucide name="shopping-cart" size={22} color="#10b981" />
                                    <AppText label="New Sale" accessibilityLabel="New Sale" fontSize={12} color="#10b981" style={{ marginTop: 6 }} />
                                </TouchableOpacity>
                            )}
                            {showQuickVendOnDashboard && canQuickVend && (
                                <TouchableOpacity
                                    activeOpacity={0.7}
                                    accessibilityRole="button"
                                    accessibilityLabel="Quick Vend"
                                    onPress={() => navigation.navigate('QuickVend')}
                                    style={[styles.quickActionBtn, { backgroundColor: '#0ea5e918' }]}>
                                    <Lucide name="zap" size={22} color="#0ea5e9" />
                                    <AppText label="Quick Vend" accessibilityLabel="Quick Vend" fontSize={12} color="#0ea5e9" style={{ marginTop: 6 }} />
                                </TouchableOpacity>
                            )}
                            {canNewPurchase && (
                                <TouchableOpacity
                                    activeOpacity={0.7}
                                    onPress={() => navigation.navigate('NewPurchase')}
                                    style={[styles.quickActionBtn, { backgroundColor: config.THEME_COLOR + '18' }]}>
                                    <Lucide name="truck" size={22} color={config.THEME_COLOR} />
                                    <AppText label="Purchase" fontSize={12} color={config.THEME_COLOR} style={{ marginTop: 6 }} />
                                </TouchableOpacity>
                            )}
                            {canTransfers && (
                                <TouchableOpacity
                                    activeOpacity={0.7}
                                    onPress={() => navigation.navigate('ProductTransfers')}
                                    style={[styles.quickActionBtn, { backgroundColor: '#6366f118' }]}>
                                    <Lucide name="package-check" size={22} color="#6366f1" />
                                    <AppText label="Transfer" fontSize={12} color="#6366f1" style={{ marginTop: 6 }} />
                                </TouchableOpacity>
                            )}
                            {canCorrectStock && !canAdjustments && (
                                <TouchableOpacity
                                    activeOpacity={0.7}
                                    onPress={() => navigation.navigate('CorrectStock')}
                                    style={[styles.quickActionBtn, { backgroundColor: '#0f766e18' }]}>
                                    <Lucide name="clipboard-check" size={22} color="#0f766e" />
                                    <AppText label="Correct" fontSize={12} color="#0f766e" style={{ marginTop: 6 }} />
                                </TouchableOpacity>
                            )}
                            {canAdjustments && (
                                <TouchableOpacity
                                    activeOpacity={0.7}
                                    onPress={() => navigation.navigate('AdjustedQuantities')}
                                    style={[styles.quickActionBtn, { backgroundColor: '#f59e0b18' }]}>
                                    <Lucide name="minus" size={22} color="#f59e0b" />
                                    <AppText label="Adjust" fontSize={12} color="#f59e0b" style={{ marginTop: 6 }} />
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>

                    {/* KPI cards — match web soft-card layout */}
                    <View style={styles.metricsContainer}>
                        <View style={styles.metricsRow}>
                            <MetricCard
                                icon="zap"
                                accent={{ main: dashColors.coral, soft: dashColors.coralSoft }}
                                title="Today"
                                valueLabel={formatCurrency(todaySales)}
                                hint={todaySalesCount === 1 ? '1 sale today' : `${todaySalesCount.toLocaleString()} sales today`}
                                onPress={
                                    canDailySales
                                        ? () => navigation.navigate('DailySales', { navigation })
                                        : undefined
                                }
                            />
                            <MetricCard
                                icon="calendar-days"
                                accent={{ main: dashColors.blue, soft: dashColors.blueSoft }}
                                title="This month"
                                valueLabel={formatCurrency(monthSales)}
                                hint={`Last 7 days ${formatCurrency(weekSales)}`}
                                onPress={canNewSale ? () => navigation.navigate('Sales') : undefined}
                            />
                        </View>
                        <View style={styles.metricsRow}>
                            {showFinancials ? (
                                <MetricCard
                                    icon="chart-column"
                                    accent={{ main: dashColors.teal, soft: dashColors.tealSoft }}
                                    title={netProfit < 0 ? 'Net loss' : 'Net profit'}
                                    valueLabel={formatCurrency(netProfit)}
                                    valueColor={netProfit < 0 ? '#ef4444' : colors.text}
                                    hint={`This month ${formatCurrency(Number(metrics.profit?.monthNet ?? 0))}`}
                                />
                            ) : (
                                <MetricCard
                                    icon="package"
                                    accent={{ main: dashColors.teal, soft: dashColors.tealSoft }}
                                    title="Active products"
                                    valueLabel={activeProducts.toLocaleString()}
                                    hint="In your catalog"
                                    onPress={canInventory ? () => navigation.navigate('Inventory') : undefined}
                                />
                            )}
                            <MetricCard
                                icon="triangle-alert"
                                accent={{ main: dashColors.amber, soft: dashColors.amberSoft }}
                                title="Needs attention"
                                valueLabel={attentionCount.toLocaleString()}
                                hint={`${reorderCount} reorder · ${expiringCount} expiring`}
                                onPress={
                                    canReorder
                                        ? () => navigation.navigate('ItemsToReorder', { items: itemsToReorder })
                                        : undefined
                                }
                            />
                        </View>
                    </View>

                    {/* Reorder alerts - urgent, actionable; visible without scrolling */}
                    {canReorder && itemsToReorder.length > 0 && (
                        <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => navigation.navigate('ItemsToReorder', { items: itemsToReorder })}
                            style={[styles.reorderContainer, { backgroundColor: colors.surface }]}>
                            <View style={styles.reorderHeader}>
                                <View>
                                    <AppText label="Items to reorder" variant={1} fontSize={16} color={colors.text} />
                                    <AppText label={`${itemsToReorder.length} below reorder point`} fontSize={12} color={colors.textTertiary} style={{ marginTop: 2 }} />
                                </View>
                                <View style={styles.viewAllButton}>
                                    <AppText label="View all" fontSize={12} color={config.THEME_COLOR} />
                                    <Lucide name="chevron-right" color={config.THEME_COLOR} size={14} style={{ marginLeft: 2 }} />
                                </View>
                            </View>
                            {itemsToReorder.slice(0, 4).map((item, index) => (
                                <View
                                    key={item.key ?? item.id}
                                    style={[styles.reorderRow, { borderBottomColor: index === itemsToReorder.length - 1 ? 'transparent' : colors.borderLight }]}>
                                    <View style={styles.reorderDot} />
                                    <View style={{ flex: 1, marginLeft: 10 }}>
                                        <AppText label={item.name} variant={2} fontSize={14} color={colors.text} numberOfLines={1} />
                                        <AppText label={`${[item.warehouse_name, item.sku].filter((part) => part && part !== '-').join(' · ')} · Current stock: ${item.inventory} (Minimum stock: ${item.minimum})`} fontSize={12} color={colors.textTertiary} style={{ marginTop: 2 }} numberOfLines={1} />
                                    </View>
                                    <Lucide name="chevron-right" size={18} color={colors.border} />
                                </View>
                            ))}
                        </TouchableOpacity>
                    )}

                    {/* Expiring soon - products expiring in next 30 days */}
                    {canExpiring && expiringSoon.length > 0 && (
                        <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => navigation.navigate('ExpiringSoon', { items: expiringSoon })}
                            style={[styles.reorderContainer, { backgroundColor: colors.surface }]}>
                            <View style={styles.reorderHeader}>
                                <View>
                                    <AppText label="Expiring soon" variant={1} fontSize={16} color={colors.text} />
                                    <AppText label={`${expiringSoon.length} in next 30 days`} fontSize={12} color={colors.textTertiary} style={{ marginTop: 2 }} />
                                </View>
                                <View style={styles.viewAllButton}>
                                    <AppText label="View all" fontSize={12} color={config.THEME_COLOR} />
                                    <Lucide name="chevron-right" color={config.THEME_COLOR} size={14} style={{ marginLeft: 2 }} />
                                </View>
                            </View>
                            {expiringSoon.slice(0, 4).map((item, index) => (
                                <View
                                    key={item.id}
                                    style={[styles.reorderRow, { borderBottomColor: index === expiringSoon.length - 1 ? 'transparent' : colors.borderLight }]}>
                                    <View style={[styles.reorderDot, { backgroundColor: item.daysLeft <= 7 ? '#ef4444' : '#f59e0b' }]} />
                                    <View style={{ flex: 1, marginLeft: 10 }}>
                                        <AppText label={item.name} variant={2} fontSize={14} color={colors.text} numberOfLines={1} />
                                        <AppText label={`${item.sku} · Expires ${item.expiryDate} (${item.daysLeft}d)`} fontSize={12} color={colors.textTertiary} style={{ marginTop: 2 }} />
                                    </View>
                                    <Lucide name="chevron-right" size={18} color={colors.border} />
                                </View>
                            ))}
                        </TouchableOpacity>
                    )}

                    {/* Stock valuation - key inventory metric */}
                    {showFinancials && (
                    <View
                        // activeOpacity={0.7}
                        // onPress={() => navigation.navigate('ReportDetail', { reportId: 'stock-valuation', title: 'Stock valuation' })}
                        style={[styles.stockValuationCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <View style={styles.stockValuationHeader}>
                            <View style={styles.stockValuationTitleRow}>
                                <View style={[styles.stockValuationIcon, { backgroundColor: dashColors.tealSoft }]}>
                                    <Lucide name="package" size={20} color={dashColors.teal} />
                                </View>
                                <AppText label="Stock valuation" variant={1} fontSize={16} color={colors.text} />
                            </View>
                        </View>
                        
                        <View style={[styles.stockValuationMain, { borderBottomColor: colors.divider }]}>
                            <AppText label={formatCurrency(metrics.stockValuation?.totalValue ?? 0)} variant={1} fontSize={28} color={dashColors.teal} />
                            <AppText label="Total inventory value" fontSize={13} color={colors.textSecondary} style={{ marginTop: 4 }} />
                        </View>

                        <View style={styles.stockValuationBreakdown}>
                            <View style={styles.stockValuationMetric}>
                                <View style={styles.stockValuationMetricRow}>
                                    <Lucide name="box" size={16} color={colors.textTertiary} />
                                    <AppText label={`${(metrics.products?.totalCount ?? metrics.products?.activeProducts)?.toLocaleString() ?? 0} products`} fontSize={13} color={colors.textSecondary} style={{ marginLeft: 6 }} />
                                </View>
                                {/* <AppText label={formatCurrency(metrics.stockValuation?.))} fontSize={12} color={colors.textTertiary} style={{ marginTop: 2 }} /> */}
                            </View>
                            <View style={[styles.stockValuationDivider, { backgroundColor: colors.divider }]} />
                            <View style={styles.stockValuationMetric}>
                                <View style={styles.stockValuationMetricRow}>
                                    <Lucide name="layers" size={16} color={colors.textTertiary} />
                                    <AppText label={`Avg. ppp: ${formatCurrency(metrics.stockValuation?.averageValuePerProduct ?? 0)}`} fontSize={13} color={colors.textSecondary} style={{ marginLeft: 6 }} />
                                </View>
                                {/* <AppText label={`${((metrics.stockValuation?.averageValuePerProduct ?? 0) / 1000).toFixed(1)}K`} fontSize={12} color={colors.textTertiary} style={{ marginTop: 2 }} /> */}
                            </View>
                        </View>
                    </View>
                    )}

                    {/* Sales activity — rounded coral bars */}
                    {data.length ? (
                        <View style={[styles.chartContainer, { backgroundColor: colors.surface, borderColor: colors.borderLight || colors.border }]}>
                            <View style={styles.chartHeader}>
                                <View>
                                    <AppText label="Sales activity" variant={1} fontSize={16} color={colors.text} />
                                    <AppText label="Revenue by day · last 7 days" fontSize={12} color={colors.textTertiary} style={{ marginTop: 2 }} />
                                </View>
                                <TouchableOpacity
                                    activeOpacity={0.6}
                                    onPress={() => {
                                        if (canDailySales) {
                                            navigation.navigate('DailySales', { navigation });
                                            return;
                                        }
                                        navigation.navigate('FeatureUpgrade', {
                                            headerTitle: 'Daily sales',
                                            featureTitle: 'Daily sales overview',
                                            requiredPlanName: 'Starter',
                                            description:
                                                'The full daily sales chart and history are included from the Basic plan. Your Free plan shows the dashboard snapshot only.',
                                            bullets: [
                                                '7, 14, and 30-day sales trends',
                                                'Custom date ranges',
                                                'Drill into sales by day',
                                            ],
                                        });
                                    }}>
                                    <View style={styles.viewAllButton}>
                                        <AppText label="Daily sales" fontSize={12} color={dashColors.blue} />
                                        <Lucide name="chevron-right" color={dashColors.blue} size={14} style={{ marginLeft: 2 }} />
                                    </View>
                                </TouchableOpacity>
                            </View>
                            <View style={[styles.chartSummary, { backgroundColor: dashColors.coralSoft }]}>
                                <Lucide name="trending-up" color={dashColors.coral} size={14} />
                                <AppText
                                    label={`This week ${formatCurrency(weekSales)}`}
                                    fontSize={12}
                                    color={colors.textSecondary}
                                    style={{ marginLeft: 6 }}
                                />
                            </View>
                            <View style={styles.activityBars}>
                                {barData.map((bar, index) => {
                                    const fillH =
                                        bar.value <= 0
                                            ? 0
                                            : Math.max(2, Math.round((bar.value / barMax) * 140));
                                    const selected = selectedBar === index;
                                    return (
                                        <TouchableOpacity
                                            key={`${bar.label}-${index}`}
                                            activeOpacity={0.75}
                                            accessibilityRole="button"
                                            accessibilityLabel={`${bar.label}, ${formatCurrency(bar.value)}`}
                                            onPress={() => setSelectedBar(selected ? null : index)}
                                            style={styles.activityBarCol}
                                        >
                                            <View style={styles.activityBarValue}>
                                                {selected ? (
                                                    <AppText
                                                        label={formatCurrency(bar.value)}
                                                        fontSize={9}
                                                        variant={1}
                                                        color={dashColors.coral}
                                                        numberOfLines={1}
                                                    />
                                                ) : null}
                                            </View>
                                            <View style={styles.activityBarTrack}>
                                                {fillH > 0 ? (
                                                    <View
                                                        style={[
                                                            styles.activityBarFill,
                                                            {
                                                                height: fillH,
                                                                backgroundColor: dashColors.coral,
                                                                opacity: selectedBar == null || selected ? 1 : 0.45,
                                                            },
                                                        ]}
                                                    />
                                                ) : null}
                                            </View>
                                            <AppText
                                                label={bar.label}
                                                fontSize={10}
                                                variant={selected ? 1 : undefined}
                                                color={selected ? dashColors.coral : colors.textSecondary}
                                                style={{ marginTop: 8 }}
                                                numberOfLines={1}
                                            />
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>
                    ) : (
                        <View style={[styles.chartPlaceholder, { backgroundColor: colors.surfaceSecondary }]}>
                            <Lucide name="chart-column" color={colors.border} size={40} />
                            <AppText label="No sales data available" color={colors.textTertiary} style={{ marginTop: 10 }} />
                        </View>
                    )}

                    {/* Stock analytics ring */}
                    <View style={[styles.stockContainer, { backgroundColor: colors.surface, borderColor: colors.borderLight || colors.border }]}>
                        <View style={styles.stockHeader}>
                            <View>
                                <AppText label="Stock analytics" variant={1} fontSize={16} color={colors.text} />
                                <AppText
                                    label={`${activeProducts.toLocaleString()} active products`}
                                    fontSize={12}
                                    color={colors.textTertiary}
                                    style={{ marginTop: 2 }}
                                />
                            </View>
                            <TouchableOpacity
                                activeOpacity={0.6}
                                disabled={!canInventory}
                                onPress={() => canInventory && navigation.navigate('Inventory')}>
                                <View style={styles.viewAllButton}>
                                    <AppText label="Inventory" fontSize={12} color={dashColors.blue} />
                                    <Lucide name="chevron-right" color={dashColors.blue} size={14} style={{ marginLeft: 2 }} />
                                </View>
                            </TouchableOpacity>
                        </View>
                        <AnalyticsRingChart
                            slices={stockRingSlices}
                            centerValue={`${stockHealthyPct}%`}
                            centerLabel="Healthy"
                            size={Math.min(width - 40, 320)}
                        />
                    </View>

                    {/* Orders overview — soft dual-feel line */}
                    {data.length > 0 ? (
                        <View style={[styles.chartContainer, { backgroundColor: colors.surface, borderColor: colors.borderLight || colors.border }]}>
                            <View style={styles.chartHeader}>
                                <View>
                                    <AppText label="Orders overview" variant={1} fontSize={16} color={colors.text} />
                                    <AppText label="Revenue trend · last 7 days" fontSize={12} color={colors.textTertiary} style={{ marginTop: 2 }} />
                                </View>
                            </View>
                            <LineChart
                                data={data}
                                width={width - 56}
                                height={190}
                                spacing={(width - 56) / 7}
                                initialSpacing={12}
                                endSpacing={12}
                                thickness={3}
                                color={dashColors.coral}
                                startFillColor={dashColors.coral}
                                endFillColor={dashColors.coral}
                                startOpacity={0.28}
                                endOpacity={0.02}
                                areaChart
                                curved
                                isAnimated
                                animationDuration={1000}
                                animateOnDataChange
                                yAxisThickness={0}
                                xAxisThickness={0}
                                hideRules={false}
                                rulesType="dashed"
                                rulesColor={dashColors.grid}
                                noOfSections={4}
                                maxValue={Math.max(...data.map((d) => d.value), 1) * 1.15}
                                yAxisTextStyle={{ fontFamily: 'FiraSans-Regular', fontSize: 10, color: colors.textTertiary }}
                                xAxisLabelTextStyle={{ fontFamily: 'FiraSans-Regular', fontSize: 10, color: colors.textSecondary }}
                                formatYLabel={(label) => {
                                    if (label === '0') return '0';
                                    const num = Number(label);
                                    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}m`;
                                    if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
                                    return String(Math.round(num));
                                }}
                                dataPointsColor={dashColors.coral}
                                dataPointsRadius={4}
                                textColor1="transparent"
                                pointerConfig={{
                                    pointerStripHeight: 150,
                                    pointerStripColor: 'rgba(240, 113, 103, 0.18)',
                                    pointerStripWidth: 2,
                                    pointerColor: dashColors.coral,
                                    radius: 6,
                                    pointerLabelWidth: 130,
                                    pointerLabelHeight: 48,
                                    autoAdjustPointerLabelPosition: true,
                                    pointerLabelComponent: (items) => (
                                        <View style={[styles.pointerLabel, { backgroundColor: dashColors.coral }]}>
                                            <AppText label={items[0].label} color="#fff" fontSize={11} />
                                            <AppText
                                                label={formatCurrency(items[0].value)}
                                                variant={1}
                                                color="#fff"
                                                fontSize={12}
                                                style={{ marginLeft: 6 }}
                                            />
                                        </View>
                                    ),
                                }}
                            />
                        </View>
                    ) : null}

                    {/* Performance money strip */}
                    {showFinancials ? (
                        <View style={[styles.performanceCard, { backgroundColor: colors.surface, borderColor: colors.borderLight || colors.border }]}>
                            <AppText label="Performance" variant={1} fontSize={16} color={colors.text} style={{ marginBottom: 12 }} />
                            <View style={styles.performanceGrid}>
                                {[
                                    { label: 'Sales', value: Number(metrics.sales?.totalRevenue ?? 0), color: dashColors.coral },
                                    { label: 'Purchases', value: Number(metrics.purchases?.totalAmount ?? 0), color: dashColors.blue },
                                    { label: 'Expenses', value: Number(metrics.expenses?.totalAmount ?? 0), color: dashColors.amber },
                                    { label: 'Net profit', value: netProfit, color: dashColors.teal, signed: true },
                                ].map((row) => (
                                    <View key={row.label} style={styles.performanceItem}>
                                        <View style={styles.performanceLabelRow}>
                                            <View style={[styles.performanceDot, { backgroundColor: row.color }]} />
                                            <AppText label={row.label} fontSize={12} color={colors.textTertiary} />
                                        </View>
                                        <AppText
                                            label={formatCurrency(row.value)}
                                            variant={1}
                                            fontSize={16}
                                            color={row.signed && row.value < 0 ? '#ef4444' : colors.text}
                                            style={{ marginTop: 6 }}
                                            numberOfLines={1}
                                        />
                                    </View>
                                ))}
                            </View>
                        </View>
                    ) : null}
                </ScrollView>
            )}
        </SafeAreaView>
    )
}

export default Dashboard;

const styles = StyleSheet.create({
    loadingContainer: {
        flex:1,
        justifyContent:'center',
        alignItems:'center',
        paddingVertical:40
    },
    // Metrics
    metricsContainer: {
        paddingHorizontal: 6,
        paddingBottom: 2,
    },
    metricsRow: {
        flexDirection: 'row',
        marginBottom: 10,
        gap: 0,
    },
    metricCard: {
        flex: 1,
        borderRadius: 16,
        marginHorizontal: 5,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
        minHeight: 118,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
        flexDirection: 'row',
    },
    metricAccentBar: {
        width: 3,
        marginVertical: 12,
        borderTopRightRadius: 3,
        borderBottomRightRadius: 3,
    },
    metricBody: {
        flex: 1,
        paddingVertical: 14,
        paddingHorizontal: 12,
        paddingLeft: 10,
    },
    metricHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 10,
    },
    metricIconContainer: {
        width: 40,
        height: 40,
        borderRadius: 20,
        justifyContent: 'center',
        alignItems: 'center',
    },
    metricValue: {
        marginBottom: 6,
    },
    // Quick actions
    quickActionsContainer: {
        marginHorizontal: 10,
        borderRadius: 16,
        padding: 16,
        marginBottom: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
    },
    quickActionsTitle: { marginBottom: 14 },
    quickActionsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    quickActionBtn: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 14,
        borderRadius: 14,
        marginHorizontal: 4,
    },
    // Stock valuation
    stockValuationCard: {
        marginHorizontal: 10,
        borderRadius: 16,
        padding: 18,
        marginBottom: 10,
        borderWidth: StyleSheet.hairlineWidth,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
    },
    stockValuationHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
    },
    stockValuationTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    stockValuationIcon: {
        width: 36,
        height: 36,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 10,
    },
    stockValuationMain: {
        marginBottom: 16,
        paddingBottom: 16,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    stockValuationBreakdown: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    stockValuationMetric: {
        flex: 1,
    },
    stockValuationMetricRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    stockValuationDivider: {
        width: StyleSheet.hairlineWidth,
        height: 40,
        marginHorizontal: 12,
    },
    // Reorder alerts
    reorderContainer: {
        marginHorizontal: 10,
        borderRadius: 16,
        padding: 16,
        marginBottom: 10,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
    },
    reorderHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 14,
    },
    reorderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
    },
    reorderDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: dashColors.coral,
    },
    // Chart
    chartContainer: {
        marginHorizontal: 10,
        borderRadius: 16,
        padding: 16,
        paddingBottom: 12,
        marginBottom: 10,
        borderWidth: StyleSheet.hairlineWidth,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
    },
    chartHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    chartSummary: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 10,
        paddingVertical: 6,
        paddingHorizontal: 10,
        borderRadius: 10,
        alignSelf: 'flex-start',
    },
    viewAllButton: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    pointerLabel: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 8,
        backgroundColor: dashColors.coral,
        paddingHorizontal: 12,
        paddingVertical: 8,
        minWidth: 100,
    },
    chartPlaceholder: {
        width: width - 20,
        marginLeft: 10,
        height: 220,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 10,
    },
    activityBars: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        height: 198,
        paddingTop: 4,
        paddingHorizontal: 4,
    },
    activityBarCol: {
        flex: 1,
        alignItems: 'center',
        marginHorizontal: 3,
    },
    activityBarValue: {
        height: 16,
        justifyContent: 'flex-end',
        alignItems: 'center',
        marginBottom: 4,
    },
    activityBarTrack: {
        width: '70%',
        maxWidth: 28,
        height: 140,
        borderRadius: 14,
        backgroundColor: 'rgba(148,163,184,0.12)',
        justifyContent: 'flex-end',
        overflow: 'hidden',
    },
    activityBarFill: {
        width: '100%',
        borderRadius: 14,
        minHeight: 8,
    },
    // Stock analytics
    stockContainer: {
        borderRadius: 16,
        marginHorizontal: 10,
        padding: 16,
        marginBottom: 10,
        borderWidth: StyleSheet.hairlineWidth,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
    },
    stockHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    performanceCard: {
        marginHorizontal: 10,
        borderRadius: 16,
        padding: 16,
        marginBottom: 10,
        borderWidth: StyleSheet.hairlineWidth,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
    },
    performanceGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    performanceItem: {
        width: '50%',
        paddingVertical: 10,
        paddingRight: 8,
    },
    performanceLabelRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    performanceDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
    },
});