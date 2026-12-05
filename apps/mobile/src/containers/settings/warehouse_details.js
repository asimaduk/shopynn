import React, { useState } from 'react';
import { View, ScrollView, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { Lucide } from '@react-native-vector-icons/lucide';
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { warehouses as warehousesApi } from '../../services/api';
import { formatPhone } from '../../utils/format';
import { canManageCustomerSignupCodes, hasPermission } from '../../utils/permissions';

const DetailRow = ({ label, value, icon, colors, isLast }) => (
    <View
        style={[
            styles.detailRow,
            !isLast && {
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
            },
        ]}
    >
        <View style={[styles.detailIcon, { backgroundColor: colors.surfaceSecondary || colors.background }]}>
            <Lucide name={icon} size={16} color={colors.textTertiary} />
        </View>
        <View style={styles.detailText}>
            <AppText label={label} fontSize={12} color={colors.textTertiary} />
            <AppText label={value || '—'} fontSize={15} color={colors.text} style={{ marginTop: 3 }} />
        </View>
    </View>
);

const WarehouseDetails = ({ navigation, route }) => {
    const { colors } = useTheme();
    const currentUser = useSelector(({ user }) => user);
    const subscriptionFeatures = useSelector(({ appSettings }) => appSettings?.subscriptionFeatures || []);
    const canCustomerSignupCodes = canManageCustomerSignupCodes(currentUser, subscriptionFeatures);
    const canEdit = hasPermission(currentUser, ['warehouses.update', 'warehouses.view']);

    const { warehouse: paramWarehouse, warehouseId } = route.params || {};
    const [item, setItem] = useState(paramWarehouse || {});
    const [loading, setLoading] = useState(!!(warehouseId || paramWarehouse?.id));

    useFocusEffect(
        React.useCallback(() => {
            const id = warehouseId || paramWarehouse?.id;
            if (!id) return undefined;
            let mounted = true;
            setLoading(true);
            warehousesApi
                .get(id)
                .then((data) => {
                    if (mounted && data) setItem((prev) => ({ ...prev, ...data }));
                })
                .catch(() => {})
                .finally(() => {
                    if (mounted) setLoading(false);
                });
            return () => {
                mounted = false;
            };
        }, [warehouseId, paramWarehouse?.id]),
    );

    const location = item.location || item.address || '';
    const phone = String(item.phone || '').trim();
    const created =
        item.created_at && !Number.isNaN(new Date(item.created_at).getTime())
            ? new Date(item.created_at).toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
              })
            : '';

    const details = [
        { label: 'Location', value: location || '—', icon: 'map-pin' },
        { label: 'Manager', value: item.manager || '—', icon: 'user' },
        { label: 'Phone', value: phone ? formatPhone(phone) : '—', icon: 'phone' },
        ...(canCustomerSignupCodes
            ? [{ label: 'Customer signup code', value: item.reference_code || '—', icon: 'hash' }]
            : []),
        ...(item.printer_type
            ? [{ label: 'Printer', value: String(item.printer_type), icon: 'printer' }]
            : []),
        ...(item.minimum_order_amount != null && Number(item.minimum_order_amount) > 0
            ? [
                  {
                      label: 'Minimum order',
                      value: `GH₵ ${Number(item.minimum_order_amount).toFixed(2)}`,
                      icon: 'wallet',
                  },
              ]
            : []),
        ...(created ? [{ label: 'Created', value: created, icon: 'calendar' }] : []),
        ...(item.notes ? [{ label: 'Notes', value: item.notes, icon: 'sticky-note' }] : []),
    ];

    if (loading && !item?.name) {
        return (
            <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: colors.background }]}>
                <ScreenHeader onPress={() => navigation.goBack()} label="Store details" />
                <View style={styles.centered}>
                    <ActivityIndicator size="large" color={config.THEME_COLOR} />
                    <AppText label="Loading store..." fontSize={14} color={colors.textSecondary} style={{ marginTop: 12 }} />
                </View>
            </SafeAreaView>
        );
    }

    if (!item?.id && !item?.name) {
        return (
            <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: colors.background }]}>
                <ScreenHeader onPress={() => navigation.goBack()} label="Store details" />
                <View style={styles.centered}>
                    <AppText label="Store not found" fontSize={15} color={colors.textSecondary} />
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: colors.background }]}>
            <ScreenHeader onPress={() => navigation.goBack()} label="Store details">
                {canEdit ? (
                    <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => navigation.navigate('EditWarehouse', { warehouse: item })}
                        style={[styles.headerBtn, { backgroundColor: colors.surface }]}
                    >
                        <Lucide name="pencil" color={config.THEME_COLOR} size={18} />
                    </TouchableOpacity>
                ) : null}
            </ScreenHeader>

            <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
                <View style={styles.hero}>
                    <View style={[styles.avatar, { backgroundColor: `${config.THEME_COLOR}18` }]}>
                        <Lucide name="store" size={36} color={config.THEME_COLOR} />
                    </View>
                    <AppText
                        label={item.name || 'Unnamed store'}
                        variant={1}
                        fontSize={22}
                        color={colors.text}
                        style={{ textAlign: 'center' }}
                    />
                    {location ? (
                        <AppText
                            label={location}
                            fontSize={14}
                            color={colors.textSecondary}
                            style={{ textAlign: 'center', marginTop: 6 }}
                        />
                    ) : null}
                </View>

                <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    {details.map((row, index) => (
                        <DetailRow
                            key={row.label}
                            label={row.label}
                            value={row.value}
                            icon={row.icon}
                            colors={colors}
                            isLast={index === details.length - 1}
                        />
                    ))}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safe: { flex: 1 },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    headerBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 8,
    },
    scroll: { padding: 20, paddingBottom: 40 },
    hero: { alignItems: 'center', marginBottom: 20 },
    avatar: {
        width: 80,
        height: 80,
        borderRadius: 40,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 12,
    },
    card: {
        borderRadius: 12,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 16,
        paddingVertical: 4,
    },
    detailRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        paddingVertical: 14,
    },
    detailIcon: {
        width: 34,
        height: 34,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    detailText: { flex: 1, minWidth: 0 },
});

export default WarehouseDetails;
