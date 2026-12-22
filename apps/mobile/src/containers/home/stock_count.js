import React, { useState, useEffect, useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View, TextInput, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lucide } from '@react-native-vector-icons/lucide';
import { FlashList } from '@shopify/flash-list';
import { useSelector } from 'react-redux';
import AppText from '../../components/text';
import config from '../../config';
import ScreenHeader from '../../components/screen_header';
import useTheme from '../../hooks/useTheme';
import AppModal from '../../components/app_modal';
import { products as productsApi, warehouses as warehousesApi, stockCounts as stockCountsApi, normalizeList } from '../../services/api';
import AppAlert from '../../utils/appAlert';
import { canAccessScreen, hasFeature, hasPermission } from '../../utils/permissions';

const StockCount = ({ navigation }) => {
    const { colors } = useTheme();
    const user = useSelector(({ user }) => user);
    const subscriptionFeatures = useSelector(({ appSettings }) => appSettings?.subscriptionFeatures || []);
    const canCountStock = canAccessScreen(user, 'StockCount', subscriptionFeatures);
    const canPickStore =
        hasPermission(user, 'stores.multi_access') && hasFeature(user, 'stores.multi_access', subscriptionFeatures);

    const [items, setItems] = useState([]);
    const [warehouseName, setWarehouseName] = useState('Main store');
    const [warehouseId, setWarehouseId] = useState(null);
    const [warehouses, setWarehouses] = useState([]);
    const [showWarehousePicker, setShowWarehousePicker] = useState(false);
    const [warehouseSearch, setWarehouseSearch] = useState('');
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [referenceNumber, setReferenceNumber] = useState('');
    const [notes, setNotes] = useState('');
    const [search, setSearch] = useState('');
    const [detailsOpen, setDetailsOpen] = useState(false);

    useEffect(() => {
        let mounted = true;
        const loadWarehouses = async () => {
            try {
                const rawWarehouses = await warehousesApi.list();
                const wList = normalizeList(rawWarehouses) || [];
                if (!mounted) return;
                setWarehouses(Array.isArray(wList) ? wList : []);
                if (!warehouseId && Array.isArray(wList) && wList.length > 0) {
                    const home = wList.find((w) => String(w.id) === String(user?.warehouse_id)) || wList[0];
                    setWarehouseName(home.name || 'Main store');
                    setWarehouseId(home.id || null);
                }
            } catch (_) {
                if (!mounted) return;
                setWarehouseName('Main store');
                setWarehouseId(null);
            }
        };
        loadWarehouses();
        return () => {
            mounted = false;
        };
    }, []);

    useEffect(() => {
        if (!warehouseId) return;
        let mounted = true;
        const loadProducts = async () => {
            setLoading(true);
            try {
                const params = warehouseId ? { warehouse_id: warehouseId } : {};
                const rawProducts = await productsApi.list(params);
                const list = normalizeList(rawProducts) || [];
                if (!mounted) return;
                const mapped = Array.isArray(list)
                    ? list.map((p) => {
                          const storeRow = (p.stores_quantities || []).find(
                              (s) => String(s.warehouse_id) === String(warehouseId)
                          );
                          return {
                              id: p.id,
                              name: p.name,
                              sku: p.sku,
                              systemQty: storeRow ? Number(storeRow.quantity_available) || 0 : 0,
                              actualQty: '',
                              inventoryId: storeRow?.id,
                          };
                      })
                    : [];
                setItems(mapped);
            } catch (_) {
                if (!mounted) return;
                setItems([]);
            } finally {
                if (mounted) setLoading(false);
            }
        };
        loadProducts();
        return () => {
            mounted = false;
        };
    }, [warehouseId]);

    const updateActual = (id, value) => {
        setItems((prev) =>
            prev.map((i) =>
                i.id === id ? { ...i, actualQty: value.replace(/[^0-9]/g, '') } : i
            )
        );
    };

    const filteredWarehouses = warehouses.filter(
        (w) =>
            !warehouseSearch.trim() ||
            (w.name && w.name.toLowerCase().includes(warehouseSearch.toLowerCase()))
    );

    const filteredItems = items.filter((item) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
            (item.name && item.name.toLowerCase().includes(q)) ||
            (item.sku && item.sku.toLowerCase().includes(q))
        );
    });

    const uniqueProductTotal = useMemo(
        () => new Set(items.map((i) => i.id).filter(Boolean)).size,
        [items]
    );
    const uniqueProductFiltered = useMemo(
        () => new Set(filteredItems.map((i) => i.id).filter(Boolean)).size,
        [filteredItems]
    );

    const countedCount = useMemo(
        () => items.filter((i) => i.actualQty !== '' && i.actualQty !== null).length,
        [items]
    );

    const detailsFilled = Boolean(referenceNumber.trim() || notes.trim());

    const handleSubmit = () => {
        const withActual = items.filter((i) => i.actualQty !== '' && i.actualQty !== null);
        if (withActual.length === 0) { AppAlert.alert('Required', 'Enter actual count for at least one item.'); return; }
        const uniqueSubmitted = new Set(withActual.map((i) => i.id)).size;
        AppAlert.alert(
            'Stock count',
            `Submit count for ${uniqueSubmitted} unique product${uniqueSubmitted === 1 ? '' : 's'}? Adjustments will be created for variances.`,
            [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Submit',
                onPress: async () => {
                    try {
                        setSubmitting(true);
                        await stockCountsApi.create({
                            warehouse_id: warehouseId || undefined,
                            reference_number: referenceNumber?.trim() || undefined,
                            notes: notes?.trim() || undefined,
                            items: withActual.map((i) => ({
                                product_id: i.id,
                                inventory_id: i.inventoryId,
                                expected_quantity: Number(i.systemQty) || 0,
                                counted_quantity: Number(i.actualQty) || 0,
                            })),
                        });
                        AppAlert.alert('Success', 'Stock count submitted.', [
                            { text: 'OK', onPress: () => navigation.popTo('StockCountHistory') },
                        ]);
                    } catch (err) {
                        const msg =
                            err?.response?.data?.message ||
                            err?.message ||
                            'Failed to submit stock count.';
                        AppAlert.alert('Error', msg);
                    } finally {
                        setSubmitting(false);
                    }
                },
            },
        ]);
    };

    if (!canCountStock) {
        return (
            <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: colors.background }]}>
                <ScreenHeader onPress={() => navigation.goBack()} label="Stock count / Audit" />
                <View style={{ padding: 16 }}>
                    <AppText
                        label="Stock count is included on Business and above."
                        fontSize={14}
                        color={colors.textSecondary}
                    />
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: colors.background }]}>
            <ScreenHeader onPress={() => navigation.goBack()} label="Stock count / Audit" />
            <View style={styles.body}>
                <View style={[styles.toolbar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    {canPickStore && warehouses.length > 1 ? (
                        <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => setShowWarehousePicker(true)}
                            style={[styles.storeChip, { backgroundColor: colors.primaryShade || `${config.THEME_COLOR}12` }]}
                        >
                            <Lucide name="store" size={15} color={config.THEME_COLOR} />
                            <AppText
                                label={warehouseName || 'Select store'}
                                variant={1}
                                fontSize={13}
                                numberOfLines={1}
                                color={config.THEME_COLOR}
                                style={{ flexShrink: 1, marginLeft: 6, marginRight: 2 }}
                            />
                            <Lucide name="chevron-down" size={15} color={config.THEME_COLOR} />
                        </TouchableOpacity>
                    ) : (
                        <View style={styles.storeStatic}>
                            <Lucide name="store" size={14} color={colors.textTertiary} />
                            <AppText
                                label={warehouseName}
                                fontSize={13}
                                numberOfLines={1}
                                color={colors.textSecondary}
                                style={{ marginLeft: 6, flexShrink: 1 }}
                            />
                        </View>
                    )}

                    <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => setDetailsOpen((v) => !v)}
                        style={styles.detailsToggle}
                    >
                        <Lucide name="sliders-horizontal" size={15} color={detailsFilled ? config.THEME_COLOR : colors.textSecondary} />
                        <AppText
                            label={detailsFilled ? 'Details added' : 'Add details'}
                            fontSize={13}
                            color={detailsFilled ? config.THEME_COLOR : colors.textSecondary}
                            style={{ marginLeft: 6 }}
                        />
                        <Lucide
                            name={detailsOpen ? 'chevron-up' : 'chevron-down'}
                            size={15}
                            color={colors.textTertiary}
                            style={{ marginLeft: 2 }}
                        />
                    </TouchableOpacity>
                </View>

                {detailsOpen ? (
                    <View style={[styles.metaCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <View style={styles.metaRow}>
                            <Lucide name="hash" size={16} color={colors.textTertiary} />
                            <TextInput
                                placeholder="Reference number (optional)"
                                placeholderTextColor={colors.placeholder}
                                value={referenceNumber}
                                onChangeText={setReferenceNumber}
                                style={[styles.metaInput, { color: colors.text, borderColor: colors.border }]}
                            />
                        </View>
                        <View style={[styles.metaRow, { marginTop: 8, alignItems: 'flex-start' }]}>
                            <Lucide name="file-text" size={16} color={colors.textTertiary} style={{ marginTop: 10 }} />
                            <TextInput
                                placeholder="Notes (optional)"
                                placeholderTextColor={colors.placeholder}
                                value={notes}
                                onChangeText={setNotes}
                                multiline
                                style={[
                                    styles.metaInput,
                                    styles.metaNotesInput,
                                    { color: colors.text, borderColor: colors.border },
                                ]}
                            />
                        </View>
                    </View>
                ) : null}

                {loading ? (
                    <View style={styles.loadingWrap}>
                        <ActivityIndicator size="large" color={config.THEME_COLOR} />
                        <AppText
                            label="Loading products..."
                            fontSize={14}
                            color={colors.textSecondary}
                            style={{ marginTop: 8 }}
                        />
                    </View>
                ) : (
                    <View style={styles.listSection}>
                        <View style={[styles.searchContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                            <Lucide name="search" color={colors.placeholder} size={18} />
                            <TextInput
                                style={[styles.searchInput, { color: colors.text }]}
                                placeholder="Search products..."
                                placeholderTextColor={colors.placeholder}
                                value={search}
                                onChangeText={setSearch}
                            />
                            {search.length > 0 ? (
                                <TouchableOpacity onPress={() => setSearch('')}>
                                    <Lucide name="x" color={colors.placeholder} size={18} />
                                </TouchableOpacity>
                            ) : null}
                        </View>

                        <View style={styles.countMeta}>
                            <AppText
                                label={
                                    search.trim()
                                        ? `${uniqueProductFiltered} shown · ${uniqueProductTotal} in store`
                                        : `${uniqueProductTotal} product${uniqueProductTotal === 1 ? '' : 's'}`
                                }
                                fontSize={12}
                                color={colors.textTertiary}
                            />
                            <AppText
                                label={`${countedCount} counted`}
                                fontSize={12}
                                color={countedCount > 0 ? config.THEME_COLOR : colors.textTertiary}
                            />
                        </View>

                        <View style={styles.listWrap}>
                            <FlashList
                                data={filteredItems}
                                estimatedItemSize={68}
                                style={styles.list}
                                keyboardShouldPersistTaps="handled"
                                keyboardDismissMode="on-drag"
                                automaticallyAdjustKeyboardInsets
                                keyExtractor={(item) => String(item.id)}
                                contentContainerStyle={styles.listContent}
                                ListEmptyComponent={
                                    <View style={styles.emptyWrap}>
                                        <AppText label="No products match your search." fontSize={14} color={colors.textSecondary} />
                                    </View>
                                }
                                renderItem={({ item }) => (
                                    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                        <View style={{ flex: 1, minWidth: 0 }}>
                                            <AppText label={item.name} variant={1} fontSize={15} color={colors.text} numberOfLines={2} />
                                            <AppText
                                                label={item.sku ? `${item.sku} · System: ${item.systemQty}` : `System: ${item.systemQty}`}
                                                fontSize={12}
                                                color={colors.textSecondary}
                                                style={{ marginTop: 3 }}
                                                numberOfLines={1}
                                            />
                                        </View>
                                        <View style={styles.actualWrap}>
                                            <AppText
                                                label="Actual"
                                                fontSize={11}
                                                color={colors.textSecondary}
                                                style={{ marginBottom: 3 }}
                                            />
                                            <TextInput
                                                placeholder="0"
                                                placeholderTextColor={colors.placeholder}
                                                value={item.actualQty}
                                                onChangeText={(v) => updateActual(item.id, v)}
                                                keyboardType="number-pad"
                                                style={[
                                                    styles.actualInput,
                                                    { color: colors.text, borderColor: colors.border, backgroundColor: colors.background },
                                                ]}
                                            />
                                        </View>
                                    </View>
                                )}
                            />
                        </View>

                        <View style={[styles.submitBar, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
                            <TouchableOpacity
                                activeOpacity={0.8}
                                onPress={handleSubmit}
                                disabled={submitting || items.length === 0}
                                style={[
                                    styles.submitBtn,
                                    (submitting || items.length === 0) && { opacity: 0.7 },
                                ]}
                            >
                                {submitting ? (
                                    <ActivityIndicator size="small" color={colors.textInverse} />
                                ) : (
                                    <AppText
                                        label="Submit stock count"
                                        variant={1}
                                        color={colors.textInverse}
                                        fontSize={16}
                                    />
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                )}
            </View>
            <AppModal
                title="Select store"
                handleClose={() => setShowWarehousePicker(false)}
                onRequestClose={() => setShowWarehousePicker(false)}
                visible={showWarehousePicker}
            >
                <View style={{ padding: 16, paddingBottom: 0 }}>
                    <TextInput
                        placeholder="Search stores..."
                        placeholderTextColor={colors.placeholder}
                        value={warehouseSearch}
                        onChangeText={setWarehouseSearch}
                        style={[
                            styles.modalSearch,
                            { borderColor: colors.border, color: colors.text },
                        ]}
                    />
                    <View style={{ height: 260, marginTop: 10 }}>
                        <FlashList
                            keyboardShouldPersistTaps="handled"
                            data={filteredWarehouses}
                            estimatedItemSize={48}
                            keyExtractor={(item, idx) => item.id || item.name || String(idx)}
                            renderItem={({ item }) => (
                                <TouchableOpacity
                                    activeOpacity={0.7}
                                    onPress={() => {
                                        setWarehouseName(item.name || '');
                                        setWarehouseId(item.id || null);
                                        setShowWarehousePicker(false);
                                        setWarehouseSearch('');
                                    }}
                                    style={[
                                        styles.modalRow,
                                        { borderBottomColor: colors.border },
                                    ]}
                                >
                                    <Lucide
                                        name="store"
                                        size={18}
                                        color={colors.textTertiary}
                                    />
                                    <AppText
                                        label={item.name}
                                        style={{ flex: 1, marginLeft: 12 }}
                                        color={colors.text}
                                    />
                                </TouchableOpacity>
                            )}
                        />
                    </View>
                </View>
            </AppModal>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safe: { flex: 1 },
    body: { flex: 1 },
    listSection: { flex: 1 },
    list: { flex: 1 },
    toolbar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginHorizontal: 16,
        marginTop: 10,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 12,
        borderWidth: 1,
        gap: 8,
    },
    storeChip: {
        flexDirection: 'row',
        alignItems: 'center',
        maxWidth: '58%',
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 999,
    },
    storeStatic: {
        flexDirection: 'row',
        alignItems: 'center',
        flexShrink: 1,
        maxWidth: '58%',
    },
    detailsToggle: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 6,
        paddingHorizontal: 4,
    },
    metaCard: {
        marginHorizontal: 16,
        marginTop: 8,
        borderRadius: 12,
        borderWidth: 1,
        padding: 10,
    },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    metaInput: {
        flex: 1,
        marginLeft: 8,
        height: 40,
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 10,
        fontFamily: 'FiraSans-Regular',
        fontSize: 14,
    },
    metaNotesInput: {
        height: 64,
        textAlignVertical: 'top',
        paddingVertical: 8,
    },
    searchContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: 16,
        marginTop: 10,
        borderRadius: 10,
        borderWidth: 1,
        paddingHorizontal: 10,
        height: 42,
    },
    searchInput: {
        flex: 1,
        marginHorizontal: 8,
        fontFamily: 'FiraSans-Regular',
        fontSize: 14,
    },
    countMeta: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginHorizontal: 20,
        marginTop: 8,
        marginBottom: 4,
    },
    listWrap: { flex: 1, minHeight: 120 },
    listContent: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12 },
    emptyWrap: { alignItems: 'center', paddingTop: 40 },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 12,
        borderRadius: 10,
        borderWidth: 1,
        marginBottom: 8,
    },
    actualWrap: { marginLeft: 12, alignItems: 'center' },
    actualInput: {
        width: 68,
        height: 40,
        borderWidth: 1,
        borderRadius: 8,
        paddingHorizontal: 8,
        fontFamily: 'FiraSans-Regular',
        fontSize: 16,
        textAlign: 'center',
    },
    submitBar: {
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 8,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    submitBtn: {
        height: 50,
        backgroundColor: config.THEME_COLOR,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
    },
    loadingWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    modalSearch: {
        height: 48,
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 14,
        fontFamily: 'FiraSans-Regular',
        fontSize: 15,
    },
    modalRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 14,
        paddingHorizontal: 4,
        borderBottomWidth: 1,
    },
});

export default StockCount;
