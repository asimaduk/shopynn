import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View,
    StyleSheet,
    TouchableOpacity,
    FlatList,
    ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lucide } from '@react-native-vector-icons/lucide';
import AppText from '../../components/text';
import ScreenHeader from '../../components/screen_header';
import useTheme from '../../hooks/useTheme';
import config from '../../config';
import { useSelector } from 'react-redux';
import { formatCurrency } from '../../utils/format';
import { hasPermission } from '../../utils/permissions';
import { sales as salesApi, purchases as purchasesApi } from '../../services/api';

const initialsFromName = (name) => {
    const parts = String(name || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
};

/**
 * Outstanding balances — Customers (AR) | Suppliers (AP).
 */
const OutstandingBalances = ({ navigation }) => {
    const { colors } = useTheme();
    const user = useSelector(({ user }) => user);
    const canCustomers = hasPermission(user, 'sales.view');
    const canSuppliers = hasPermission(user, 'purchases.view');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [party, setParty] = useState('customers'); // customers | suppliers
    const [mode, setMode] = useState('group'); // group | detail
    const [groups, setGroups] = useState([]);
    const [items, setItems] = useState([]);
    const [totalOutstanding, setTotalOutstanding] = useState(0);
    const [drill, setDrill] = useState(null);

    const isCustomers = party === 'customers';

    const load = useCallback(async () => {
        const allowed = party === 'suppliers' ? canSuppliers : canCustomers;
        if (!allowed) {
            setGroups([]);
            setItems([]);
            setTotalOutstanding(0);
            setLoading(false);
            setRefreshing(false);
            return;
        }
        try {
            if (party === 'customers') {
                if (mode === 'group' && !drill) {
                    const data = await salesApi.outstanding({ group_by: 'customer' });
                    setGroups(Array.isArray(data?.customers) ? data.customers : []);
                    setTotalOutstanding(Number(data?.total_outstanding) || 0);
                    setItems([]);
                } else {
                    const params = drill?.customer_id ? { customer_id: drill.customer_id } : {};
                    const data = await salesApi.outstanding(params);
                    setItems(Array.isArray(data?.items) ? data.items : []);
                    setTotalOutstanding(Number(data?.total_outstanding) || 0);
                    if (!drill) setGroups([]);
                }
            } else if (mode === 'group' && !drill) {
                const data = await purchasesApi.outstanding({ group_by: 'supplier' });
                setGroups(Array.isArray(data?.suppliers) ? data.suppliers : []);
                setTotalOutstanding(Number(data?.total_outstanding) || 0);
                setItems([]);
            } else {
                const params = drill?.supplier_id ? { supplier_id: drill.supplier_id } : {};
                const data = await purchasesApi.outstanding(params);
                setItems(Array.isArray(data?.items) ? data.items : []);
                setTotalOutstanding(Number(data?.total_outstanding) || 0);
                if (!drill) setGroups([]);
            }
        } catch (_) {
            setGroups([]);
            setItems([]);
            setTotalOutstanding(0);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [party, mode, drill, canCustomers, canSuppliers]);

    useEffect(() => {
        if (party === 'suppliers' && !canSuppliers && canCustomers) setParty('customers');
        else if (party === 'customers' && !canCustomers && canSuppliers) setParty('suppliers');
    }, [party, canCustomers, canSuppliers]);

    useEffect(() => {
        setLoading(true);
        load();
    }, [load]);

    const onRefresh = () => {
        setRefreshing(true);
        load();
    };

    const openCount = useMemo(() => {
        if (mode === 'group' && !drill) {
            return groups.reduce((n, g) => n + (Number(g.open_sales || g.open_purchases) || 0), 0);
        }
        return items.length;
    }, [mode, drill, groups, items]);

    const handleBack = () => {
        if (drill) {
            setDrill(null);
            setMode('group');
            setLoading(true);
            return;
        }
        navigation.goBack();
    };

    const switchParty = (next) => {
        if (next === party) return;
        setParty(next);
        setMode('group');
        setDrill(null);
        setGroups([]);
        setItems([]);
        setLoading(true);
    };

    const setViewMode = (next) => {
        if (next === mode && !drill) return;
        setMode(next);
        setDrill(null);
        setLoading(true);
    };

    const renderGroup = ({ item }) => {
        const name = isCustomers ? item.customer_name : item.supplier_name;
        const phone = isCustomers ? item.customer_phone : item.supplier_phone;
        const open = isCustomers ? item.open_sales : item.open_purchases;
        const credit = Number(item.store_credit_balance) || 0;
        return (
            <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                    setDrill(
                        isCustomers
                            ? { customer_id: item.customer_id, customer_name: name }
                            : { supplier_id: item.supplier_id, supplier_name: name }
                    );
                    setMode('detail');
                    setLoading(true);
                }}
                style={[styles.row, { borderBottomColor: colors.borderLight || colors.border }]}
            >
                <View style={[styles.avatar, { backgroundColor: `${config.THEME_COLOR}14` }]}>
                    <AppText
                        label={initialsFromName(name)}
                        fontSize={13}
                        variant={1}
                        color={config.THEME_COLOR}
                    />
                </View>
                <View style={styles.rowBody}>
                    <AppText label={name || '—'} fontSize={15} variant={1} color={colors.text} numberOfLines={1} />
                    <AppText
                        label={[phone || null, `${open || 0} open`].filter(Boolean).join(' · ')}
                        fontSize={12}
                        color={colors.textTertiary}
                        style={{ marginTop: 3 }}
                        numberOfLines={1}
                    />
                    {isCustomers && credit > 0 ? (
                        <View style={[styles.creditPill, { backgroundColor: colors.surfaceSecondary }]}>
                            <Lucide name="gift" size={11} color={colors.textSecondary} />
                            <AppText
                                label={`Store credit ${formatCurrency(credit)}`}
                                fontSize={11}
                                color={colors.textSecondary}
                                style={{ marginLeft: 4 }}
                            />
                        </View>
                    ) : null}
                </View>
                <View style={styles.amountCol}>
                    <AppText
                        label={formatCurrency(Number(item.balance_due) || 0)}
                        fontSize={15}
                        variant={1}
                        color={colors.text}
                        style={{ fontVariant: ['tabular-nums'] }}
                    />
                    <Lucide name="chevron-right" size={16} color={colors.textTertiary} style={{ marginTop: 2 }} />
                </View>
            </TouchableOpacity>
        );
    };

    const renderItem = ({ item }) => {
        const partyName = isCustomers ? item.customer : item.supplier;
        const paid = Number(item.amount_paid) || 0;
        const total = Number(item.total_amount ?? item.amount) || 0;
        // When drilled into one party, don't repeat their name on every row.
        const subtitle = drill
            ? paid > 0
                ? `Paid ${formatCurrency(paid)}${total > 0 ? ` of ${formatCurrency(total)}` : ''}`
                : total > 0
                  ? `Unpaid · ${formatCurrency(total)} total`
                  : 'Nothing paid yet'
            : `${partyName || '—'} · ${paid > 0 ? `paid ${formatCurrency(paid)}` : 'unpaid'}`;
        return (
            <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                    if (isCustomers) {
                        navigation.navigate('SaleDetails', { item, saleId: item.id });
                    } else {
                        navigation.navigate('PurchaseDetails', { item, purchaseId: item.id });
                    }
                }}
                style={[styles.row, { borderBottomColor: colors.borderLight || colors.border }]}
            >
                <View style={[styles.avatar, { backgroundColor: colors.surfaceSecondary }]}>
                    <Lucide name={isCustomers ? 'receipt' : 'file-text'} size={16} color={colors.textSecondary} />
                </View>
                <View style={styles.rowBody}>
                    <AppText
                        label={`#${item.invoice_number || item.id}`}
                        fontSize={15}
                        variant={1}
                        color={colors.text}
                        numberOfLines={1}
                    />
                    <AppText
                        label={subtitle}
                        fontSize={12}
                        color={colors.textTertiary}
                        style={{ marginTop: 3 }}
                        numberOfLines={1}
                    />
                </View>
                <View style={styles.amountCol}>
                    <AppText
                        label={formatCurrency(Number(item.balance_due) || 0)}
                        fontSize={15}
                        variant={1}
                        color={colors.text}
                        style={{ fontVariant: ['tabular-nums'] }}
                    />
                    <Lucide name="chevron-right" size={16} color={colors.textTertiary} style={{ marginTop: 2 }} />
                </View>
            </TouchableOpacity>
        );
    };

    const showingGroups = mode === 'group' && !drill;
    const listData = showingGroups ? groups : items;
    const headerLabel = drill
        ? isCustomers
            ? drill.customer_name
            : drill.supplier_name
        : 'Balances owed';

    const heroEyebrow = isCustomers ? 'Customers owe you' : 'You owe suppliers';
    const listTitle = drill
        ? isCustomers
            ? 'Open sales'
            : 'Open purchases'
        : showingGroups
          ? isCustomers
              ? 'By customer'
              : 'By supplier'
          : isCustomers
            ? 'By sale'
            : 'By purchase';

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
            <ScreenHeader onPress={handleBack} label={headerLabel} />

            <View style={styles.content}>
                {/* Amount-first summary */}
                <View style={styles.hero}>
                    <AppText label={heroEyebrow} fontSize={13} color={colors.textSecondary} />
                    <AppText
                        label={formatCurrency(totalOutstanding)}
                        fontSize={34}
                        variant={1}
                        color={colors.text}
                        style={{ marginTop: 4, fontVariant: ['tabular-nums'] }}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                    />
                    <View style={styles.metaRow}>
                        <View style={[styles.metaChip, { backgroundColor: colors.surfaceSecondary }]}>
                            <Lucide name="layers" size={12} color={colors.textSecondary} />
                            <AppText
                                label={`${openCount} open`}
                                fontSize={12}
                                color={colors.textSecondary}
                                style={{ marginLeft: 5 }}
                            />
                        </View>
                        {!drill ? (
                            <View style={[styles.metaChip, { backgroundColor: colors.surfaceSecondary }]}>
                                <Lucide
                                    name={isCustomers ? 'users' : 'truck'}
                                    size={12}
                                    color={colors.textSecondary}
                                />
                                <AppText
                                    label={`${listData.length} ${showingGroups ? (isCustomers ? 'customers' : 'suppliers') : isCustomers ? 'sales' : 'purchases'}`}
                                    fontSize={12}
                                    color={colors.textSecondary}
                                    style={{ marginLeft: 5 }}
                                />
                            </View>
                        ) : null}
                    </View>
                </View>

                {!drill ? (
                    <View style={styles.controls}>
                        {/* Primary: who */}
                        {canCustomers && canSuppliers ? (
                        <View style={[styles.partyTrack, { backgroundColor: colors.surfaceSecondary }]}>
                            {[
                                { key: 'customers', label: 'Customers' },
                                { key: 'suppliers', label: 'Suppliers' },
                            ].map((seg) => {
                                const active = party === seg.key;
                                return (
                                    <TouchableOpacity
                                        key={seg.key}
                                        activeOpacity={0.8}
                                        onPress={() => switchParty(seg.key)}
                                        style={[
                                            styles.partyBtn,
                                            active && { backgroundColor: colors.surface },
                                        ]}
                                    >
                                        <AppText
                                            label={seg.label}
                                            fontSize={14}
                                            variant={1}
                                            color={active ? colors.text : colors.textTertiary}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                        ) : null}

                        {/* Secondary: how to browse — text tabs, not a second fat segment */}
                        <View style={styles.viewTabs}>
                            {[
                                {
                                    key: 'group',
                                    label: isCustomers ? 'People' : 'Vendors',
                                },
                                {
                                    key: 'detail',
                                    label: isCustomers ? 'Sales' : 'Purchases',
                                },
                            ].map((tab) => {
                                const active = mode === tab.key;
                                return (
                                    <TouchableOpacity
                                        key={tab.key}
                                        activeOpacity={0.7}
                                        onPress={() => setViewMode(tab.key)}
                                        style={styles.viewTab}
                                    >
                                        <AppText
                                            label={tab.label}
                                            fontSize={13}
                                            variant={active ? 1 : 2}
                                            color={active ? config.THEME_COLOR : colors.textTertiary}
                                        />
                                        <View
                                            style={[
                                                styles.viewTabUnderline,
                                                {
                                                    backgroundColor: active
                                                        ? config.THEME_COLOR
                                                        : 'transparent',
                                                },
                                            ]}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </View>
                ) : (
                    <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => {
                            setDrill(null);
                            setMode('group');
                            setLoading(true);
                        }}
                        style={styles.drillBack}
                    >
                        <Lucide name="arrow-left" size={14} color={config.THEME_COLOR} />
                        <AppText
                            label={isCustomers ? 'All customers' : 'All suppliers'}
                            fontSize={13}
                            variant={1}
                            color={config.THEME_COLOR}
                            style={{ marginLeft: 6 }}
                        />
                    </TouchableOpacity>
                )}

                <AppText
                    label={listTitle}
                    fontSize={12}
                    color={colors.textTertiary}
                    style={styles.listLabel}
                />

                {loading ? (
                    <View style={styles.center}>
                        <ActivityIndicator size="large" color={config.THEME_COLOR} />
                    </View>
                ) : (
                    <FlatList
                        style={[
                            styles.listPanel,
                            { backgroundColor: colors.surface, borderColor: colors.border },
                        ]}
                        data={listData}
                        keyExtractor={(item) =>
                            String(item.customer_id || item.supplier_id || item.id)
                        }
                        renderItem={showingGroups ? renderGroup : renderItem}
                        contentContainerStyle={{ flexGrow: 1, paddingBottom: 8 }}
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        ListEmptyComponent={
                            <View style={styles.empty}>
                                <View
                                    style={[
                                        styles.emptyIcon,
                                        { backgroundColor: `${config.THEME_COLOR}12` },
                                    ]}
                                >
                                    <Lucide name="wallet" size={28} color={config.THEME_COLOR} />
                                </View>
                                <AppText
                                    label="You're all caught up"
                                    fontSize={17}
                                    variant={1}
                                    color={colors.text}
                                    style={{ marginTop: 14 }}
                                />
                                <AppText
                                    label={
                                        isCustomers
                                            ? 'Credit and partial sales will appear here when customers still owe a balance.'
                                            : 'Unpaid and partial purchases will appear here when you still owe suppliers.'
                                    }
                                    fontSize={13}
                                    color={colors.textTertiary}
                                    style={{
                                        marginTop: 6,
                                        textAlign: 'center',
                                        lineHeight: 19,
                                        maxWidth: 280,
                                    }}
                                />
                            </View>
                        }
                    />
                )}
            </View>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    content: {
        flex: 1,
        paddingHorizontal: 16,
        paddingTop: 4,
    },
    hero: {
        paddingTop: 8,
        paddingBottom: 18,
    },
    metaRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 12,
    },
    metaChip: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
    },
    controls: {
        marginBottom: 4,
    },
    partyTrack: {
        flexDirection: 'row',
        borderRadius: 12,
        padding: 3,
        gap: 3,
    },
    partyBtn: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 11,
        borderRadius: 10,
    },
    viewTabs: {
        flexDirection: 'row',
        gap: 20,
        marginTop: 14,
        marginBottom: 2,
        paddingHorizontal: 2,
    },
    viewTab: {
        paddingBottom: 8,
    },
    viewTabUnderline: {
        height: 2,
        borderRadius: 1,
        marginTop: 6,
    },
    drillBack: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 8,
        marginBottom: 4,
    },
    listLabel: {
        marginTop: 10,
        marginBottom: 8,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
    },
    listPanel: {
        flex: 1,
        borderRadius: 14,
        borderWidth: StyleSheet.hairlineWidth,
        marginBottom: 12,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
        paddingVertical: 14,
        borderBottomWidth: StyleSheet.hairlineWidth,
        gap: 12,
    },
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rowBody: {
        flex: 1,
        minWidth: 0,
    },
    amountCol: {
        alignItems: 'flex-end',
    },
    creditPill: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        marginTop: 6,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
    },
    empty: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 28,
        paddingVertical: 56,
    },
    emptyIcon: {
        width: 64,
        height: 64,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    center: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: 48,
    },
});

export default OutstandingBalances;
