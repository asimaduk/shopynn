import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useSelector } from 'react-redux';
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { purchaseOrders as purchaseOrdersApi } from '../../services/api';
import { canAccessScreen, hasPermission } from '../../utils/permissions';
import AppAlert from '../../utils/appAlert';
import { formatCurrency } from '../../utils/format';

const PurchaseOrderDetails = ({ navigation, route }) => {
    const { colors } = useTheme();
    const user = useSelector(({ user }) => user);
    const subscriptionFeatures = useSelector(({ appSettings }) => appSettings?.subscriptionFeatures || []);
    const poId = route.params?.purchaseOrderId || route.params?.item?.id;
    const [po, setPo] = useState(route.params?.item || null);
    const [loading, setLoading] = useState(!!poId);
    const [busy, setBusy] = useState(false);

    const canReceive = canAccessScreen(user, 'ReceiveAgainstPO', subscriptionFeatures);
    const canCancel = hasPermission(user, ['purchase_orders.create']);

    const load = useCallback(async () => {
        if (!poId) return;
        setLoading(true);
        try {
            const data = await purchaseOrdersApi.get(poId);
            if (data) setPo(data);
        } catch (e) {
            AppAlert.alert('Error', e?.response?.data?.message || 'Could not load purchase order.');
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
    const status = String(po?.status || '').toLowerCase();
    const estimatedTotal = lines.reduce(
        (sum, l) => sum + Number(l.qty_ordered || 0) * Number(l.unit_cost || 0),
        0,
    );
    const receivedTotal = lines.reduce(
        (sum, l) => sum + Number(l.qty_received || 0) * Number(l.unit_cost || 0),
        0,
    );

    const handleCancel = () => {
        AppAlert.alert('Cancel PO?', 'This cannot be undone if nothing was received.', [
            { text: 'Keep', style: 'cancel' },
            {
                text: 'Cancel PO',
                style: 'destructive',
                onPress: async () => {
                    setBusy(true);
                    try {
                        const updated = await purchaseOrdersApi.cancel(poId);
                        setPo(updated);
                        AppAlert.alert('Cancelled', 'Purchase order cancelled.');
                    } catch (e) {
                        AppAlert.alert('Error', e?.response?.data?.message || e?.message || 'Could not cancel.');
                    } finally {
                        setBusy(false);
                    }
                },
            },
        ]);
    };

    const canReceiveNow = canReceive && status !== 'cancelled' && status !== 'received';

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
            <ScreenHeader onPress={() => navigation.goBack()} label="Purchase order" />
            {loading && !po ? (
                <View style={styles.centered}>
                    <ActivityIndicator size="large" color={config.THEME_COLOR} />
                </View>
            ) : (
                <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
                    <View style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <AppText label={po?.supplier_name || 'No supplier'} variant={1} fontSize={18} color={colors.text} />
                        <AppText label={`Status: ${status || '—'}`} fontSize={13} color={colors.textSecondary} style={{ marginTop: 4, textTransform: 'capitalize' }} />
                        <AppText label={po?.warehouse_name || 'Store'} fontSize={13} color={colors.textSecondary} style={{ marginTop: 2 }} />
                        {po?.expected_date ? (
                            <AppText label={`Expected ${po.expected_date}`} fontSize={12} color={colors.textTertiary} style={{ marginTop: 4 }} />
                        ) : null}
                        {po?.notes ? <AppText label={po.notes} fontSize={12} color={colors.textTertiary} style={{ marginTop: 8 }} /> : null}
                    </View>

                    <View style={[styles.summaryRow, { backgroundColor: colors.surfaceSecondary || colors.surface, borderColor: colors.border }]}>
                        <View style={{ flex: 1 }}>
                            <AppText label="Ordered value" fontSize={11} color={colors.textTertiary} />
                            <AppText label={formatCurrency(estimatedTotal)} variant={1} fontSize={16} color={colors.text} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <AppText label="Received value" fontSize={11} color={colors.textTertiary} />
                            <AppText label={formatCurrency(receivedTotal)} variant={1} fontSize={16} color={colors.text} />
                        </View>
                    </View>

                    <AppText label="Lines" variant={1} fontSize={15} color={colors.text} style={{ marginTop: 16, marginBottom: 8 }} />
                    {lines.map((line) => {
                        const remaining = Math.max(0, Number(line.qty_ordered) - Number(line.qty_received || 0));
                        return (
                            <View key={line.id || `${line.product_id}`} style={[styles.lineCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                <AppText label={line.product_name || line.product_id} variant={1} fontSize={14} color={colors.text} numberOfLines={2} />
                                <AppText
                                    label={`Ordered ${line.qty_ordered} · Received ${line.qty_received || 0} · Remaining ${remaining}`}
                                    fontSize={12}
                                    color={colors.textSecondary}
                                    style={{ marginTop: 4 }}
                                />
                                <AppText label={`Unit cost ${formatCurrency(line.unit_cost || 0)}`} fontSize={12} color={colors.textTertiary} style={{ marginTop: 2 }} />
                            </View>
                        );
                    })}

                    {po?.purchase_id ? (
                        <TouchableOpacity
                            onPress={() => navigation.navigate('PurchaseDetails', { purchaseId: po.purchase_id })}
                            style={[styles.linkRow, { borderColor: colors.border }]}
                        >
                            <Lucide name="package" size={18} color={config.THEME_COLOR} />
                            <AppText label="View linked purchase receipt" color={config.THEME_COLOR} style={{ marginLeft: 8 }} />
                        </TouchableOpacity>
                    ) : null}
                </ScrollView>
            )}

            <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
                {canReceiveNow ? (
                    <TouchableOpacity
                        onPress={() => navigation.navigate('ReceiveAgainstPO', { purchaseOrderId: poId, item: po })}
                        style={[styles.footerBtn, { backgroundColor: config.THEME_COLOR }]}
                    >
                        <Lucide name="package-check" size={18} color="#fff" />
                        <AppText label="Receive stock" variant={1} color="#fff" style={{ marginLeft: 8 }} />
                    </TouchableOpacity>
                ) : null}
                {canCancel && status !== 'cancelled' && status !== 'received' && !lines.some((l) => Number(l.qty_received) > 0) ? (
                    <TouchableOpacity onPress={handleCancel} disabled={busy} style={[styles.footerBtnOutline, { borderColor: colors.error || '#dc2626' }]}>
                        <AppText label="Cancel PO" color={colors.error || '#dc2626'} />
                    </TouchableOpacity>
                ) : null}
            </View>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    banner: { padding: 16, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
    summaryRow: { flexDirection: 'row', marginTop: 12, padding: 14, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, gap: 12 },
    lineCard: { padding: 12, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, marginBottom: 8 },
    linkRow: { flexDirection: 'row', alignItems: 'center', marginTop: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
    footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 16, gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
    footerBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: 999 },
    footerBtnOutline: { alignItems: 'center', paddingVertical: 12, borderRadius: 999, borderWidth: 1 },
});

export default PurchaseOrderDetails;