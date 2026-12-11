import React, { useEffect, useRef, useState } from 'react';
import {
    Dimensions,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Lucide } from '@react-native-vector-icons/lucide';
import DateTimePicker from '@react-native-community/datetimepicker';
import { FlashList } from '@shopify/flash-list';
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import AppModal from '../../components/app_modal';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import {
    purchaseOrders as purchaseOrdersApi,
    warehouses as warehousesApi,
    suppliers as suppliersApi,
    normalizeList,
} from '../../services/api';
import AppAlert from '../../utils/appAlert';

const { height } = Dimensions.get('screen');

const toLine = (product, orderQuantity = 1) => {
    const cost = Number(product.actual_cost);
    return {
        ...product,
        unit_price: cost > 0 ? cost : Number(product.unit_price) || 0,
        order_quantity: orderQuantity,
    };
};

const toIsoDate = (date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const startOfToday = () => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
};

const CreatePurchaseOrder = ({ navigation, route }) => {
    const { colors } = useTheme();
    const [stores, setStores] = useState([]);
    const [selectedStore, setSelectedStore] = useState(null);
    const [showStores, setShowStores] = useState(false);
    const [storeSearch, setStoreSearch] = useState('');
    const [suppliers, setSuppliers] = useState([]);
    const [selectedSupplier, setSelectedSupplier] = useState(null);
    const [showSuppliers, setShowSuppliers] = useState(false);
    const [supplierSearch, setSupplierSearch] = useState('');
    const [orders, setOrders] = useState([]);
    const [expectedDate, setExpectedDate] = useState('');
    const [expectedDateValue, setExpectedDateValue] = useState(new Date());
    const [showExpectedPicker, setShowExpectedPicker] = useState(false);
    const [notes, setNotes] = useState('');
    const [poStatus, setPoStatus] = useState('ordered');
    const [showSetQuantity, setShowSetQuantity] = useState(false);
    const [selectedProduct, setSelectedProduct] = useState(null);
    const [quantity, setQuantity] = useState('1');
    const [unitCost, setUnitCost] = useState('');
    const [saving, setSaving] = useState(false);
    const allowLeaveRef = useRef(false);

    useEffect(() => {
        const product = route.params?.selectedProduct;
        if (!product) return;
        const line = toLine(product);
        setSelectedProduct(line);
        setQuantity('1');
        setUnitCost(String(line.unit_price));
        setShowSetQuantity(true);
    }, [route.params?.selectedProduct]);

    useFocusEffect(
        React.useCallback(() => {
            let active = true;
            (async () => {
                try {
                    const rawStores = await warehousesApi.list();
                    const list = normalizeList(rawStores) || [];
                    if (!active) return;
                    setStores(list);
                    if (!selectedStore && list.length > 0) setSelectedStore(list[0]);
                } catch (_) {
                    if (active) setStores([]);
                }
                try {
                    const rawSuppliers = await suppliersApi.list();
                    if (active) setSuppliers(normalizeList(rawSuppliers) || []);
                } catch (_) {
                    if (active) setSuppliers([]);
                }
            })();
            return () => {
                active = false;
            };
        }, [selectedStore]),
    );

    const filteredStores = stores.filter((s) => !storeSearch.trim() || (s.name || '').toLowerCase().includes(storeSearch.toLowerCase()));
    const filteredSuppliers = suppliers.filter((s) => !supplierSearch.trim() || (s.name || '').toLowerCase().includes(supplierSearch.toLowerCase()));

    const handleSingleSelect = (record) => {
        if (!record) return;
        const existing = orders.find((o) => String(o.id) === String(record.id));
        if (existing) {
            setSelectedProduct(existing);
            setQuantity(String(existing.order_quantity || 1));
            setUnitCost(String(existing.unit_price));
            setShowSetQuantity(true);
            return;
        }
        const line = toLine(record);
        setOrders((prev) => [line, ...prev]);
        setSelectedProduct(line);
        setQuantity('1');
        setUnitCost(String(line.unit_price));
        setShowSetQuantity(true);
    };

    const handleMultiSelect = (records) => {
        setOrders((prev) => {
            const next = [...prev];
            records.forEach((rec) => {
                if (!next.find((o) => String(o.id) === String(rec.id))) next.push(toLine(rec));
            });
            return next;
        });
    };

    const handleAddProduct = () => {
        if (!selectedProduct) return;
        const qty = Math.max(1, parseInt(quantity, 10) || 1);
        const cost = parseFloat(unitCost);
        setOrders((prev) => {
            const fnd = prev.find((o) => String(o.id) === String(selectedProduct.id));
            const line = fnd || toLine(selectedProduct);
            const updated = { ...line, order_quantity: qty, unit_price: cost >= 0 ? cost : line.unit_price };
            const rest = prev.filter((o) => String(o.id) !== String(selectedProduct.id));
            return [updated, ...rest];
        });
        setShowSetQuantity(false);
        setSelectedProduct(null);
    };

    const handleSave = async () => {
        if (!selectedStore?.id) {
            AppAlert.alert('Store required', 'Select a store for this purchase order.');
            return;
        }
        if (orders.length === 0) {
            AppAlert.alert('Add items', 'Add at least one product line.');
            return;
        }
        const bad = orders.find((o) => !Number(o.unit_price) || Number(o.unit_price) <= 0);
        if (bad) {
            AppAlert.alert('Unit cost', `Enter a cost greater than zero for “${bad.name || 'product'}”.`);
            return;
        }

        setSaving(true);
        try {
            const created = await purchaseOrdersApi.create({
                warehouse_id: selectedStore.id,
                supplier_id: selectedSupplier?.id || null,
                status: poStatus === 'draft' ? 'draft' : 'ordered',
                expected_date: expectedDate.trim() || null,
                notes: notes.trim() || null,
                lines: orders.map((o) => ({
                    product_id: o.id,
                    qty_ordered: Number(o.order_quantity) || 0,
                    unit_cost: Number(o.unit_price) || 0,
                })),
            });
            allowLeaveRef.current = true;
            AppAlert.alert('Purchase order created', 'Your PO was saved.', [
                {
                    text: 'View PO',
                    onPress: () =>
                        navigation.replace('PurchaseOrderDetails', {
                            purchaseOrderId: created?.id,
                            item: created,
                        }),
                },
                { text: 'Done', onPress: () => navigation.goBack() },
            ]);
        } catch (e) {
            AppAlert.alert('Error', e?.response?.data?.message || e?.message || 'Could not save purchase order.');
        } finally {
            setSaving(false);
        }
    };

  const formatExpected = (iso) => {
        if (!iso) return 'Optional';
        const d = new Date(`${iso}T00:00:00`);
        if (Number.isNaN(d.getTime())) return iso;
        return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    };

    return (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
            <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
                <ScreenHeader onPress={() => navigation.goBack()} label="Create purchase order">
                    <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() =>
                            navigation.navigate('Search', {
                                source_nav: 'purchases',
                                searchOnly: true,
                                multiSelect: true,
                                onMultiSelect: handleMultiSelect,
                                onSelect: handleSingleSelect,
                            })
                        }
                        style={[styles.headerBtn, { backgroundColor: colors.surface, marginRight: 10 }]}
                    >
                        <Lucide name="plus" color={config.THEME_COLOR} size={22} />
                    </TouchableOpacity>
                </ScreenHeader>

                <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
                    <TouchableOpacity onPress={() => setShowStores(true)} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <AppText label="Store *" fontSize={11} color={colors.textTertiary} />
                        <AppText label={selectedStore?.name || 'Select store'} variant={1} fontSize={15} color={colors.text} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setShowSuppliers(true)} style={[styles.card, { marginTop: 10, backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <AppText label="Supplier" fontSize={11} color={colors.textTertiary} />
                        <AppText label={selectedSupplier?.name || 'Optional'} fontSize={15} color={colors.text} />
                    </TouchableOpacity>

                    <View style={[styles.card, { marginTop: 10, backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <AppText label="Status" fontSize={11} color={colors.textTertiary} />
                        <View style={styles.statusRow}>
                            {['draft', 'ordered'].map((s) => (
                                <TouchableOpacity key={s} onPress={() => setPoStatus(s)} style={[styles.statusChip, poStatus === s && { backgroundColor: config.THEME_COLOR }]}>
                                    <AppText label={s} color={poStatus === s ? '#fff' : colors.text} style={{ textTransform: 'capitalize' }} />
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>

                    <TouchableOpacity onPress={() => setShowExpectedPicker(true)} style={[styles.card, { marginTop: 10, backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <AppText label="Expected date" fontSize={11} color={colors.textTertiary} />
                        <AppText label={formatExpected(expectedDate)} fontSize={15} color={colors.text} />
                    </TouchableOpacity>

                    <View style={[styles.card, { marginTop: 10, backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <AppText label="Notes" fontSize={11} color={colors.textTertiary} />
                        <TextInput
                            placeholder="Optional notes for this PO"
                            placeholderTextColor={colors.placeholder}
                            value={notes}
                            onChangeText={setNotes}
                            multiline
                            style={[styles.notesInput, { color: colors.text, borderColor: colors.border }]}
                        />
                    </View>

                    <AppText label={`Lines (${orders.length})`} variant={1} fontSize={15} color={colors.text} style={{ marginTop: 16, marginBottom: 8 }} />
                    {orders.length === 0 ? (
                        <AppText label="Tap + to add products." fontSize={13} color={colors.textTertiary} />
                    ) : (
                        orders.map((o) => (
                            <TouchableOpacity
                                key={String(o.id)}
                                onPress={() => {
                                    setSelectedProduct(o);
                                    setQuantity(String(o.order_quantity));
                                    setUnitCost(String(o.unit_price));
                                    setShowSetQuantity(true);
                                }}
                                style={[styles.lineRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
                            >
                                <View style={{ flex: 1 }}>
                                    <AppText label={o.name} variant={1} fontSize={14} color={colors.text} numberOfLines={1} />
                                    <AppText label={`Qty ${o.order_quantity} · GH₵ ${Number(o.unit_price).toFixed(2)}`} fontSize={12} color={colors.textSecondary} />
                                </View>
                                <TouchableOpacity
                                    onPress={() => setOrders((prev) => prev.filter((x) => String(x.id) !== String(o.id)))}
                                    hitSlop={8}
                                >
                                    <Lucide name="trash-2" size={18} color={colors.error || '#dc2626'} />
                                </TouchableOpacity>
                            </TouchableOpacity>
                        ))
                    )}
                </ScrollView>

                <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: 12 }]}>
                    <TouchableOpacity onPress={handleSave} disabled={saving} style={[styles.saveBtn, { backgroundColor: config.THEME_COLOR, opacity: saving ? 0.6 : 1 }]}>
                        <AppText label={saving ? 'Saving…' : 'Save purchase order'} variant={1} color="#fff" fontSize={15} />
                    </TouchableOpacity>
                </View>

                {showExpectedPicker ? (
                    <DateTimePicker
                        value={expectedDateValue}
                        mode="date"
                        minimumDate={startOfToday()}
                        onChange={(_e, selected) => {
                            if (Platform.OS === 'android') setShowExpectedPicker(false);
                            if (!selected || selected < startOfToday()) return;
                            setExpectedDateValue(selected);
                            setExpectedDate(toIsoDate(selected));
                        }}
                    />
                ) : null}

                <AppModal visible={showStores} handleClose={() => setShowStores(false)} onRequestClose={() => setShowStores(false)} title="Store">
                    <TextInput placeholder="Search…" placeholderTextColor={colors.placeholder} value={storeSearch} onChangeText={setStoreSearch} style={[styles.modalSearch, { color: colors.text, borderColor: colors.border }]} />
                    <FlashList
                        data={filteredStores}
                        estimatedItemSize={48}
                        style={{ maxHeight: height * 0.45 }}
                        keyExtractor={(item) => String(item.id)}
                        renderItem={({ item }) => (
                            <TouchableOpacity
                                onPress={() => {
                                    setSelectedStore(item);
                                    setShowStores(false);
                                }}
                                style={styles.modalRow}
                            >
                                <AppText label={item.name} color={colors.text} />
                            </TouchableOpacity>
                        )}
                    />
                </AppModal>

                <AppModal visible={showSuppliers} handleClose={() => setShowSuppliers(false)} onRequestClose={() => setShowSuppliers(false)} title="Supplier">
                    <TextInput placeholder="Search…" placeholderTextColor={colors.placeholder} value={supplierSearch} onChangeText={setSupplierSearch} style={[styles.modalSearch, { color: colors.text, borderColor: colors.border }]} />
                    <FlashList
                        data={filteredSuppliers}
                        estimatedItemSize={48}
                        style={{ maxHeight: height * 0.45 }}
                        keyExtractor={(item) => String(item.id)}
                        renderItem={({ item }) => (
                            <TouchableOpacity
                                onPress={() => {
                                    setSelectedSupplier(item);
                                    setShowSuppliers(false);
                                }}
                                style={styles.modalRow}
                            >
                                <AppText label={item.name} color={colors.text} />
                            </TouchableOpacity>
                        )}
                    />
                </AppModal>

                <AppModal visible={showSetQuantity} handleClose={() => setShowSetQuantity(false)} onRequestClose={() => setShowSetQuantity(false)} title={selectedProduct?.name || 'Line'}>
                    <AppText label="Quantity" fontSize={12} color={colors.textSecondary} />
                    <TextInput value={quantity} onChangeText={setQuantity} keyboardType="number-pad" style={[styles.modalSearch, { color: colors.text, borderColor: colors.border }]} />
                    <AppText label="Unit cost (GH₵)" fontSize={12} color={colors.textSecondary} style={{ marginTop: 10 }} />
                    <TextInput value={unitCost} onChangeText={setUnitCost} keyboardType="decimal-pad" style={[styles.modalSearch, { color: colors.text, borderColor: colors.border }]} />
                    <TouchableOpacity onPress={handleAddProduct} style={[styles.saveBtn, { backgroundColor: config.THEME_COLOR, marginTop: 14 }]}>
                        <AppText label="Update line" variant={1} color="#fff" />
                    </TouchableOpacity>
                </AppModal>
            </SafeAreaView>
        </KeyboardAvoidingView>
    );
};

const styles = StyleSheet.create({
    headerBtn: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
    card: { padding: 14, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
    statusRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
    statusChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f3f4f6' },
    notesInput: { marginTop: 8, minHeight: 72, textAlignVertical: 'top', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 10 },
    lineRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, marginBottom: 8 },
    footer: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
    saveBtn: { paddingVertical: 14, borderRadius: 999, alignItems: 'center' },
    modalSearch: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8 },
    modalRow: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e5e7eb' },
});

export default CreatePurchaseOrder;