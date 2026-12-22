import React, { useMemo, useState } from 'react';
import {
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
import { useSelector } from 'react-redux';
import { Lucide } from '@react-native-vector-icons/lucide';
import AppText from '../../components/text';
import ScreenHeader from '../../components/screen_header';
import useTheme from '../../hooks/useTheme';
import { inventories as inventoriesApi, warehouses as warehousesApi, normalizeList } from '../../services/api';
import { canAccessScreen } from '../../utils/permissions';
import AppAlert from '../../utils/appAlert';

const REASON_CHIPS = ['Miscount', 'Damaged', 'Expired', 'Found extra'];

const formatQty = (value) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0';
    return Number.isInteger(number) ? String(number) : String(Number(number.toFixed(3)));
};

const CorrectStock = ({ navigation, route }) => {
    const { colors } = useTheme();
    const user = useSelector(({ user }) => user);
    const currentUser = user?.data || user;
    const subscriptionFeatures = useSelector(({ appSettings }) => appSettings?.subscriptionFeatures || []);
    const allowed = canAccessScreen(user, 'CorrectStock', subscriptionFeatures);
    const [stores, setStores] = useState([]);
    const [store, setStore] = useState(null);
    const [product, setProduct] = useState(route?.params?.product || null);
    const [counted, setCounted] = useState('');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    useFocusEffect(
        React.useCallback(() => {
            let active = true;
            warehousesApi.list().then((raw) => {
                if (!active) return;
                const list = normalizeList(raw) || [];
                setStores(list);
                const home = currentUser?.warehouse_id
                    ? list.find((item) => String(item?.id) === String(currentUser.warehouse_id))
                    : null;
                setStore((prev) => prev || home || list[0] || null);
            }).catch(() => {
                if (active) setStores([]);
            });
            return () => {
                active = false;
            };
        }, [currentUser?.warehouse_id])
    );

    const systemQty = Number(
        product?.stores_quantities?.find((row) => String(row.warehouse_id) === String(store?.id))?.quantity_available
        ?? product?.quantity_available
        ?? product?.inventory
        ?? 0
    );
    const countedNumber = counted === '' ? null : Number(counted);
    const variance = product && countedNumber !== null && Number.isFinite(countedNumber)
        ? countedNumber - systemQty
        : null;
    const canSave = Boolean(store?.id && product?.id)
        && countedNumber !== null
        && Number.isFinite(countedNumber)
        && countedNumber >= 0
        && variance !== 0
        && reason.trim().length >= 3
        && !saving;

    const bumpCounted = (delta) => {
        const base = countedNumber !== null && Number.isFinite(countedNumber) ? countedNumber : systemQty;
        const next = Math.max(0, base + delta);
        setCounted(formatQty(next));
    };

    const openProductSearch = () => {
        if (!store?.id) {
            AppAlert.alert('Select store', 'Choose a store before picking a product.');
            return;
        }
        navigation.navigate('Search', {
            source_nav: 'inventory',
            searchOnly: true,
            warehouseId: store.id,
            onSelect: (record) => {
                setProduct(record);
                setCounted('');
            },
        });
    };

    const save = async () => {
        const qty = Number(counted);
        if (!store?.id || !product?.id) {
            AppAlert.alert('Choose product', 'Select a store and a product first.');
            return;
        }
        if (!Number.isFinite(qty) || qty < 0) {
            AppAlert.alert('Counted quantity', 'Enter the quantity you counted.');
            return;
        }
        if (qty === systemQty) {
            AppAlert.alert('No change', 'Counted quantity matches system stock.');
            return;
        }
        if (reason.trim().length < 3) {
            AppAlert.alert('Reason', 'Add a short reason for this correction.');
            return;
        }
        setSaving(true);
        try {
            const result = await inventoriesApi.correct({
                warehouse_id: store.id,
                product_id: product.id,
                counted_quantity: qty,
                reason: reason.trim(),
            });
            AppAlert.alert('Stock corrected', `${result?.product_name || product.name} is now ${result?.counted_quantity ?? qty}.`);
            setProduct(null);
            setCounted('');
            setReason('');
        } catch (error) {
            const message = error?.response?.data?.message || error?.message || 'Could not correct stock.';
            AppAlert.alert('Could not save', String(message));
        } finally {
            setSaving(false);
        }
    };

    const varianceTone = useMemo(() => {
        if (variance === null) return null;
        if (variance === 0) return { label: 'Matches system', color: colors.textSecondary, background: colors.surfaceSecondary };
        if (variance > 0) return { label: `Add ${formatQty(variance)}`, color: colors.success, background: colors.successLight };
        return { label: `Remove ${formatQty(Math.abs(variance))}`, color: colors.error, background: colors.errorLight };
    }, [variance, colors]);

    if (!allowed) {
        return (
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['left', 'right']}>
                <ScreenHeader label="Correct stock" onPress={() => navigation.goBack()} />
                <View style={{ padding: 16 }}>
                    <AppText
                        label="You do not have access to correct stock."
                        variant={2}
                        color={colors.textSecondary}
                        fontSize={14}
                    />
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['left', 'right', 'bottom']}>
            <ScreenHeader label="Correct stock" onPress={() => navigation.goBack()} />
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.content}
                >
                    <View style={[styles.intro, { backgroundColor: colors.primaryShade, borderColor: colors.border }]}>
                        <View style={[styles.introIcon, { backgroundColor: colors.surface }]}>
                            <Lucide name="clipboard-check" size={18} color={colors.primary} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <AppText label="One product, counted quantity" variant={1} fontSize={14} color={colors.text} />
                            <AppText
                                label="Use a stock count when you are checking the whole shop."
                                fontSize={12}
                                color={colors.textSecondary}
                                style={{ marginTop: 3 }}
                            />
                        </View>
                    </View>

                    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <AppText label="Store" variant={1} fontSize={13} color={colors.textSecondary} />
                        <View style={styles.chipRow}>
                            {stores.map((item) => {
                                const selected = store?.id === item.id;
                                return (
                                    <TouchableOpacity
                                        key={item.id}
                                        activeOpacity={0.75}
                                        onPress={() => {
                                            setStore(item);
                                            setProduct(null);
                                            setCounted('');
                                        }}
                                        style={[
                                            styles.storeChip,
                                            {
                                                backgroundColor: selected ? colors.primary : colors.surfaceSecondary,
                                                borderColor: selected ? colors.primary : colors.border,
                                            },
                                        ]}
                                    >
                                        <Lucide name="store" size={14} color={selected ? '#fff' : colors.textSecondary} />
                                        <AppText
                                            label={item.name}
                                            variant={1}
                                            fontSize={13}
                                            color={selected ? '#fff' : colors.text}
                                            style={{ marginLeft: 6 }}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <AppText label="Product" variant={1} fontSize={13} color={colors.textSecondary} style={{ marginTop: 16 }} />
                        <TouchableOpacity
                            activeOpacity={0.75}
                            onPress={openProductSearch}
                            style={[styles.productPicker, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
                        >
                            <View style={[styles.productIcon, { backgroundColor: colors.surface }]}>
                                <Lucide name={product ? 'package' : 'search'} size={18} color={colors.primary} />
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <AppText
                                    label={product?.name || 'Search name or SKU'}
                                    variant={1}
                                    fontSize={15}
                                    color={product ? colors.text : colors.textTertiary}
                                    numberOfLines={2}
                                />
                                <AppText
                                    label={product
                                        ? `${product.sku || 'No SKU'} · tap to change`
                                        : 'Pick the item you counted'}
                                    fontSize={12}
                                    color={colors.textSecondary}
                                    style={{ marginTop: 2 }}
                                />
                            </View>
                            <Lucide name="chevron-right" size={18} color={colors.textTertiary} />
                        </TouchableOpacity>

                        {product ? (
                            <View style={styles.stockRow}>
                                <View style={[styles.stockTile, { backgroundColor: colors.surfaceSecondary }]}>
                                    <AppText label="System stock" fontSize={11} color={colors.textTertiary} />
                                    <AppText label={formatQty(systemQty)} variant={1} fontSize={22} color={colors.text} style={{ marginTop: 2 }} />
                                </View>
                                <View style={[styles.stockTile, { backgroundColor: colors.primaryShade }]}>
                                    <AppText label="Counted" fontSize={11} color={colors.textTertiary} />
                                    <AppText
                                        label={countedNumber === null ? '—' : formatQty(countedNumber)}
                                        variant={1}
                                        fontSize={22}
                                        color={colors.primary}
                                        style={{ marginTop: 2 }}
                                    />
                                </View>
                            </View>
                        ) : null}
                    </View>

                    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, opacity: product ? 1 : 0.55 }]}>
                        <AppText label="Counted quantity" variant={1} fontSize={13} color={colors.textSecondary} />
                        <View style={styles.qtyRow}>
                            <TouchableOpacity
                                activeOpacity={0.75}
                                disabled={!product}
                                onPress={() => bumpCounted(-1)}
                                style={[styles.stepBtn, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
                            >
                                <Lucide name="minus" size={18} color={colors.text} />
                            </TouchableOpacity>
                            <TextInput
                                value={counted}
                                editable={Boolean(product) && !saving}
                                onChangeText={(value) => setCounted(value.replace(/[^\d.]/g, ''))}
                                keyboardType="decimal-pad"
                                placeholder="—"
                                placeholderTextColor={colors.placeholder}
                                style={[styles.qtyInput, { borderColor: colors.border, color: colors.text, backgroundColor: colors.inputBackground }]}
                            />
                            <TouchableOpacity
                                activeOpacity={0.75}
                                disabled={!product}
                                onPress={() => bumpCounted(1)}
                                style={[styles.stepBtn, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
                            >
                                <Lucide name="plus" size={18} color={colors.text} />
                            </TouchableOpacity>
                        </View>
                        {varianceTone ? (
                            <View style={[styles.variance, { backgroundColor: varianceTone.background }]}>
                                <AppText label={varianceTone.label} variant={1} fontSize={13} color={varianceTone.color} />
                                <AppText
                                    label={`${formatQty(systemQty)} → ${formatQty(countedNumber)}`}
                                    fontSize={12}
                                    color={colors.textSecondary}
                                />
                            </View>
                        ) : (
                            <AppText
                                label="Enter what you counted on the shelf."
                                fontSize={12}
                                color={colors.textTertiary}
                                style={{ marginTop: 10 }}
                            />
                        )}

                        <AppText label="Reason" variant={1} fontSize={13} color={colors.textSecondary} style={{ marginTop: 16 }} />
                        <View style={styles.chipRow}>
                            {REASON_CHIPS.map((chip) => {
                                const selected = reason === chip;
                                return (
                                    <TouchableOpacity
                                        key={chip}
                                        activeOpacity={0.75}
                                        disabled={!product}
                                        onPress={() => setReason(chip)}
                                        style={[
                                            styles.reasonChip,
                                            {
                                                backgroundColor: selected ? colors.primaryShade : colors.surfaceSecondary,
                                                borderColor: selected ? colors.primary : colors.border,
                                            },
                                        ]}
                                    >
                                        <AppText
                                            label={chip}
                                            fontSize={12}
                                            variant={selected ? 1 : 2}
                                            color={selected ? colors.primary : colors.textSecondary}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                        <TextInput
                            value={reason}
                            editable={Boolean(product) && !saving}
                            onChangeText={setReason}
                            placeholder="Or type a short reason"
                            placeholderTextColor={colors.placeholder}
                            style={[styles.reasonInput, { borderColor: colors.border, color: colors.text, backgroundColor: colors.inputBackground }]}
                        />
                    </View>
                </ScrollView>

                <View style={[styles.footer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => void save()}
                        disabled={!canSave}
                        style={[styles.saveBtn, { backgroundColor: colors.primary, opacity: canSave ? 1 : 0.45 }]}
                    >
                        <AppText label={saving ? 'Saving…' : 'Save correction'} variant={1} color="#fff" fontSize={16} />
                    </TouchableOpacity>
                </View>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    content: {
        padding: 16,
        paddingBottom: 24,
        gap: 12,
    },
    intro: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderWidth: 1,
        borderRadius: 14,
        padding: 12,
    },
    introIcon: {
        width: 36,
        height: 36,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    card: {
        borderWidth: 1,
        borderRadius: 16,
        padding: 14,
    },
    chipRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 8,
    },
    storeChip: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderRadius: 18,
        paddingHorizontal: 12,
        paddingVertical: 8,
    },
    productPicker: {
        marginTop: 8,
        borderWidth: 1,
        borderRadius: 12,
        padding: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    productIcon: {
        width: 38,
        height: 38,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    stockRow: {
        flexDirection: 'row',
        gap: 8,
        marginTop: 12,
    },
    stockTile: {
        flex: 1,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
    },
    qtyRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 8,
    },
    stepBtn: {
        width: 46,
        height: 46,
        borderRadius: 12,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    qtyInput: {
        flex: 1,
        height: 46,
        borderWidth: 1,
        borderRadius: 12,
        textAlign: 'center',
        fontSize: 20,
        fontFamily: 'FiraSans-SemiBold',
        paddingVertical: 0,
    },
    variance: {
        marginTop: 10,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    reasonChip: {
        borderWidth: 1,
        borderRadius: 16,
        paddingHorizontal: 10,
        paddingVertical: 6,
    },
    reasonInput: {
        marginTop: 10,
        borderWidth: 1,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 12,
        fontSize: 15,
        fontFamily: 'FiraSans-Regular',
    },
    footer: {
        borderTopWidth: 1,
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 10,
    },
    saveBtn: {
        borderRadius: 12,
        paddingVertical: 14,
        alignItems: 'center',
    },
});

export default CorrectStock;
