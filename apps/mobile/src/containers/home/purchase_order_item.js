import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Lucide } from '@react-native-vector-icons/lucide';
import AppText from '../../components/text';
import config from '../../config';
import useTheme from '../../hooks/useTheme';

const STATUS_STYLE = {
    draft: { bg: '#f3f4f6', color: '#6b7280' },
    ordered: { bg: '#dbeafe', color: '#2563eb' },
    partial: { bg: '#fef3c7', color: '#d97706' },
    received: { bg: '#dcfce7', color: config.GREEN_COLOR || '#16a34a' },
    cancelled: { bg: '#fee2e2', color: '#dc2626' },
};

const PurchaseOrderItem = ({ item, onPress }) => {
    const { colors } = useTheme();
    const status = String(item?.status || 'draft').toLowerCase();
    const badge = STATUS_STYLE[status] || STATUS_STYLE.draft;
    const shortId = item?.id ? String(item.id).slice(0, 8).toUpperCase() : '—';
    const created = item?.created_at ? new Date(item.created_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

    return (
        <TouchableOpacity activeOpacity={0.7} onPress={onPress} style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.header}>
                <AppText label={`PO · ${shortId}`} fontSize={11} color={colors.textTertiary} />
                <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                    <AppText label={status} fontSize={10} color={badge.color} style={{ textTransform: 'capitalize' }} />
                </View>
            </View>
            <AppText label={item?.supplier_name || 'No supplier'} variant={1} fontSize={15} color={colors.text} numberOfLines={1} style={{ marginTop: 6 }} />
            <View style={styles.metaRow}>
                <Lucide name="store" size={12} color={colors.textTertiary} />
                <AppText label={item?.warehouse_name || 'Store'} fontSize={12} color={colors.textSecondary} style={{ marginLeft: 4, flex: 1 }} numberOfLines={1} />
            </View>
            <View style={styles.metaRow}>
                <Lucide name="calendar" size={12} color={colors.textTertiary} />
                <AppText label={created} fontSize={11} color={colors.textTertiary} style={{ marginLeft: 4 }} />
            </View>
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    container: {
        borderRadius: 10,
        padding: 14,
        marginBottom: 10,
        borderWidth: StyleSheet.hairlineWidth,
    },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
    metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
});

export default PurchaseOrderItem;