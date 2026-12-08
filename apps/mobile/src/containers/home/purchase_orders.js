import React, { useCallback, useState } from 'react';
import {
    ActivityIndicator,
    RefreshControl,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Lucide } from '@react-native-vector-icons/lucide';
import { FlashList } from '@shopify/flash-list';
import { useSelector } from 'react-redux';
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import AppModal from '../../components/app_modal';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { purchaseOrders as purchaseOrdersApi, suppliers as suppliersApi, normalizeList } from '../../services/api';
import { canAccessScreen } from '../../utils/permissions';
import PurchaseOrderItem from './purchase_order_item';

const STATUS_FILTERS = ['All', 'draft', 'ordered', 'partial', 'received', 'cancelled'];

const PurchaseOrders = ({ navigation }) => {
    const { colors } = useTheme();
    const insets = useSafeAreaInsets();
    const user = useSelector(({ user }) => user);
    const subscriptionFeatures = useSelector(({ appSettings }) => appSettings?.subscriptionFeatures || []);
    const canCreate = canAccessScreen(user, 'CreatePurchaseOrder', subscriptionFeatures);

    const [data, setData] = useState([]);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('All');
    const [supplierFilter, setSupplierFilter] = useState(null);
    const [filterSuppliers, setFilterSuppliers] = useState([]);
    const [showFilter, setShowFilter] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);

    const loadData = useCallback(async () => {
        setIsLoading(true);
        try {
            const params = {};
            if (statusFilter !== 'All') params.status = statusFilter;
            if (supplierFilter?.id) params.supplier_id = supplierFilter.id;
            const list = await purchaseOrdersApi.list(params);
            setData(Array.isArray(list) ? list : []);
        } catch (_) {
            setData([]);
        } finally {
            setIsLoading(false);
        }
    }, [statusFilter, supplierFilter]);

    useFocusEffect(
        useCallback(() => {
            loadData();
        }, [loadData]),
    );

    useFocusEffect(
        useCallback(() => {
            let active = true;
            suppliersApi
                .list()
                .then((raw) => {
                    if (active) setFilterSuppliers(normalizeList(raw));
                })
                .catch(() => {
                    if (active) setFilterSuppliers([]);
                });
            return () => {
                active = false;
            };
        }, []),
    );

    const onRefresh = async () => {
        setRefreshing(true);
        await loadData();
        setRefreshing(false);
    };

    const q = search.trim().toLowerCase();
    const filteredData = data.filter((item) => {
        if (!q) return true;
        const hay = [
            item?.id,
            item?.supplier_name,
            item?.warehouse_name,
            item?.status,
        ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
        return hay.includes(q);
    });

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
            <ScreenHeader onPress={() => navigation.goBack()} label="Purchase orders">
                {canCreate ? (
                    <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => navigation.navigate('CreatePurchaseOrder')}
                        style={[styles.headerBtn, { backgroundColor: colors.surface, marginRight: 10 }]}
                    >
                        <Lucide name="plus" color={config.THEME_COLOR} size={22} />
                    </TouchableOpacity>
                ) : null}
            </ScreenHeader>

            <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
                <View style={[styles.searchBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <Lucide name="search" size={18} color={colors.textTertiary} />
                    <TextInput
                        placeholder="Search supplier or PO id…"
                        placeholderTextColor={colors.placeholder}
                        value={search}
                        onChangeText={setSearch}
                        style={[styles.searchInput, { color: colors.text }]}
                    />
                    <TouchableOpacity onPress={() => setShowFilter(true)}>
                        <Lucide name="list-filter" size={20} color={config.THEME_COLOR} />
                    </TouchableOpacity>
                </View>
                <AppText
                    label={`${filteredData.length} purchase order${filteredData.length === 1 ? '' : 's'}`}
                    fontSize={13}
                    color={colors.textSecondary}
                    style={{ marginTop: 8, marginBottom: 4 }}
                />
            </View>

            {isLoading && !refreshing ? (
                <View style={styles.loading}>
                    <ActivityIndicator size="large" color={config.THEME_COLOR} />
                </View>
            ) : (
                <FlashList
                    data={filteredData}
                    estimatedItemSize={110}
                    keyExtractor={(item) => String(item.id)}
                    contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={config.THEME_COLOR} />}
                    ListEmptyComponent={
                        <View style={styles.empty}>
                            <Lucide name="file-text" size={48} color={colors.border} />
                            <AppText label="No purchase orders yet" fontSize={16} color={colors.text} style={{ marginTop: 12 }} />
                            <AppText label="Create a PO to order stock before receiving." fontSize={13} color={colors.textTertiary} style={{ marginTop: 6, textAlign: 'center' }} />
                        </View>
                    }
                    renderItem={({ item }) => (
                        <PurchaseOrderItem
                            item={item}
                            onPress={() => navigation.navigate('PurchaseOrderDetails', { purchaseOrderId: item.id, item })}
                        />
                    )}
                />
            )}

            <AppModal visible={showFilter} handleClose={() => setShowFilter(false)} onRequestClose={() => setShowFilter(false)} title="Filter POs">
                <View style={{ padding: 14 }}>
                <AppText label="Status" fontSize={12} color={colors.textSecondary} style={{ marginBottom: 8 }} />
                <View style={styles.chipRow}>
                    {STATUS_FILTERS.map((s) => (
                        <TouchableOpacity
                            key={s}
                            onPress={() => setStatusFilter(s)}
                            style={[
                                styles.chip,
                                {
                                    backgroundColor: statusFilter === s ? config.THEME_COLOR : colors.surfaceSecondary || colors.surface,
                                    borderColor: colors.border,
                                },
                            ]}
                        >
                            <AppText label={s} fontSize={12} color={statusFilter === s ? '#fff' : colors.text} style={{ textTransform: 'capitalize' }} />
                        </TouchableOpacity>
                    ))}
                </View>
                <AppText label="Supplier" fontSize={12} color={colors.textSecondary} style={{ marginTop: 16, marginBottom: 8 }} />
                <TouchableOpacity
                    onPress={() => setSupplierFilter(null)}
                    style={[styles.supplierRow, { borderColor: colors.border, backgroundColor: !supplierFilter ? `${config.THEME_COLOR}18` : colors.surface }]}
                >
                    <AppText label="All suppliers" color={colors.text} />
                </TouchableOpacity>
                {filterSuppliers.slice(0, 20).map((s) => (
                    <TouchableOpacity
                        key={s.id}
                        onPress={() => setSupplierFilter(s)}
                        style={[
                            styles.supplierRow,
                            { borderColor: colors.border, backgroundColor: supplierFilter?.id === s.id ? `${config.THEME_COLOR}18` : colors.surface },
                        ]}
                    >
                        <AppText label={s.name || 'Supplier'} color={colors.text} numberOfLines={1} />
                    </TouchableOpacity>
                ))}
                <TouchableOpacity
                    onPress={() => {
                        setShowFilter(false);
                        loadData();
                    }}
                    style={[styles.applyBtn, { backgroundColor: config.THEME_COLOR }]}
                >
                    <AppText label="Apply filters" variant={1} color="#fff" />
                </TouchableOpacity>
                </View>
            </AppModal>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    headerBtn: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 10,
        paddingHorizontal: 12,
        height: 44,
        borderWidth: StyleSheet.hairlineWidth,
        gap: 8,
    },
    searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
    loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    empty: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 24 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
    supplierRow: { padding: 12, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, marginBottom: 8 },
    applyBtn: { marginTop: 16, paddingVertical: 14, borderRadius: 999, alignItems: 'center' },
});

export default PurchaseOrders;