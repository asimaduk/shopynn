import React, { useCallback, useMemo, useState } from 'react';
import {
    ActivityIndicator,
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
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { purchaseOrders as purchaseOrdersApi } from '../../services/api';
import AppAlert from '../../utils/appAlert';
import { formatCurrency } from '../../utils/format';

const ReceiveAgainstPO = ({ navigation, route }) => {
    const { colors } = useTheme();
    const poId = route.params?.purchaseOrderId || route.params?.item?.id;
    const [po, setPo] = useState(route.params?.item || null);
    const [loading, setLoading] = useState(!!poId);
    const [receiveQty, setReceiveQty] = useState({});
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        if (!poId) return;
        setLoading(true);
        try {
            const data = await purchaseOrdersApi.get(poId);
            if (data) {
                setPo(data);
                const initial = {};
                (data.lines || []).forEach((line) => {
                    const remaining = Math.max(0, Number(line.qty_ordered) - Number(line.qty_received || 0));
                    if (remaining > 0 && line.id) initial[line.id] = String(remaining);
                });
                setReceiveQty(initial);
            }
        } catch (e) {
            AppAlert.alert('Error', e?.response?.data?.message || 'Could not load PO.');
        } finally {
            setLoading(false);
        }
    }, [poId]);

    useFocusEffect(
        useCallback(() => {
            load();
        }, [load]),
    );

    const lines = Array.isArray(po?.lines) ? po.lines : [];

    const receiveLines = useMemo(() => {
        return lines
            .map((line) => {
                const qty = Number(receiveQty[line.id]);
                if (!line.id || !Number.isFinite(qty) || qty <= 0) return null;
                const remaining = Math.max(0, Number(line.qty_ordered) - Number(line.qty_received || 0));
                if (qty > remaining + 1e-6) return { error: line, qty, remaining };
                return { line_id: line.id, product_id: line.product_id, qty };
            })
            .filter(Boolean);
    }, [lines, receiveQty]);

    const handleReceive = async () => {
        const valid = receiveLines.filter((r) => !r.error);
        if (!valid.length) {
            AppAlert.alert('Quantities', 'Enter at least one quantity to receive.');
            return;
        }
        const over = receiveLines.find((r) => r.error);
        if (over) {
            AppAlert.alert('Too much', `Cannot receive ${over.qty}; only ${over.remaining} remaining on that line.`);
            return;
        }

        setSaving(true);
        try {
            const result = await purchaseOrdersApi.receive(poId, {
                lines: valid,
                notes: notes.trim() || undefined,
            });
            const actions = [
                {
                    text: 'View PO',
                    onPress: () =>
                        navigation.replace('PurchaseOrderDetails', {
                            purchaseOrderId: poId,
                            item: result?.purchase_order || po,
                        }),
                },
            ];
            if (result?.purchase_id) {
                actions.push({
                    text: 'View purchase',
                    onPress: () => navigation.navigate('PurchaseDetails', { purchaseId: result.purchase_id }),
                });
            }
            actions.push({ text: 'Done', style: 'cancel' });
            AppAlert.alert('Received', 'Stock was received and a purchase record was created.', actions);
        } catch (e) {
            AppAlert.alert('Error', e?.response?.data?.message || e?.message || 'Receive failed.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
            <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
                <ScreenHeader onPress={() => navigation.goBack()} label="Receive against PO" />
                {loading && !po ? (
                    <View style={styles.centered}>
                        <ActivityIndicator size="large" color={config.THEME_COLOR} />
                    </View>
                ) : (
                    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
                        <AppText
                            label={`Receiving for ${po?.supplier_name || 'PO'} · ${po?.warehouse_name || ''}`}
                            fontSize={13}
                            color={colors.textSecondary}
                            style={{ marginBottom: 12 }}
                        />
                        {lines.map((line) => {
                            const remaining = Math.max(0, Number(line.qty_ordered) - Number(line.qty_received || 0));
                            if (remaining <= 0) return null;
                            return (
                                <View key={line.id} style={[styles.lineCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                    <AppText label={line.product_name || line.product_id} variant={1} fontSize={14} color={colors.text} />
                                    <AppText label={`Remaining ${remaining} · Cost ${formatCurrency(line.unit_cost || 0)}`} fontSize={12} color={colors.textSecondary} style={{ marginTop: 4 }} />
                                    <TextInput
                                        placeholder="Qty to receive"
                                        placeholderTextColor={colors.placeholder}
                                        keyboardType="decimal-pad"
                                        value={receiveQty[line.id] ?? ''}
                                        onChangeText={(t) => setReceiveQty((prev) => ({ ...prev, [line.id]: t.replace(/[^0-9.]/g, '') }))}
                                        style={[styles.qtyInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.inputBackground || colors.background }]}
                                    />
                                </View>
                            );
                        })}
                        <View style={[styles.lineCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                            <AppText label="Notes (optional)" fontSize={12} color={colors.textSecondary} />
                            <TextInput
                                value={notes}
                                onChangeText={setNotes}
                                multiline
                                placeholder="Receipt notes"
                                placeholderTextColor={colors.placeholder}
                                style={[styles.notes, { color: colors.text, borderColor: colors.border }]}
                            />
                        </View>
                    </ScrollView>
                )}
                <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
                    <TouchableOpacity onPress={handleReceive} disabled={saving} style={[styles.saveBtn, { backgroundColor: config.THEME_COLOR, opacity: saving ? 0.6 : 1 }]}>
                        <Lucide name="package-check" color="#fff" size={18} />
                        <AppText label={saving ? 'Receiving…' : 'Confirm receive'} variant={1} color="#fff" style={{ marginLeft: 8 }} />
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        </KeyboardAvoidingView>
    );
};

const styles = StyleSheet.create({
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    lineCard: { padding: 14, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, marginBottom: 10 },
    qtyInput: { marginTop: 10, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
    notes: { marginTop: 8, minHeight: 64, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 10, textAlignVertical: 'top' },
    footer: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
    saveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: 999 },
});

export default ReceiveAgainstPO;