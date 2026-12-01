import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View,
    StyleSheet,
    TouchableOpacity,
    FlatList,
    RefreshControl,
    ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lucide } from '@react-native-vector-icons/lucide';
import AppText from '../../components/text';
import ScreenHeader from '../../components/screen_header';
import useTheme from '../../hooks/useTheme';
import config from '../../config';
import { formatCurrency } from '../../utils/format';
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
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [party, setParty] = useState('customers'); // customers | suppliers
    const [mode, setMode] = useState('group'); // group | detail
    const [groups, setGroups] = useState([]);
    const [items, setItems] = useState([]);
    const [totalOutstanding, setTotalOutstanding] = useState(0);
    const [drill, setDrill] = useState(null);

    const load = useCallback(async () => {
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
    }, [party, mode, drill]);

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
            return groups.reduce(
                (n, g) => n + (Number(g.open_sales || g.open_purchases) || 0),
                0
            );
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

    const renderGroup = ({ item }) => {
        const isCustomer = party === 'customers';
        const name = isCustomer ? item.customer_name : item.supplier_name;
        const phone = isCustomer ? item.customer_phone : item.supplier_phone;
        const open = isCustomer ? item.open_sales : item.open_purchases;
        const credit = Number(item.store_credit_balance) || 0;
        return (
            <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                    setDrill(
                        isCustomer
                            ? { customer_id: item.customer_id, customer_name: name }
                            : { supplier_id: item.supplier_id, supplier_name: name }
                    );
                    setMode('detail');
                    setLoading(true);
                }}
                style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
                <View style={[styles.avatar, { backgroundColor: colors.primaryShade }]}>
                    <AppText
                        label={initialsFromName(name)}
                        fontSize={14}
                        variant={1}
                        color={config.THEME_COLOR}
                    />
                </View>
                <View style={styles.cardBody}>
                    <AppText label={name || '—'} fontSize={15} variant={1} color={colors.text} numberOfLines={1} />
                    <AppText
                        label={`${phone || '—'} · ${open || 0} open`}
                        fontSize={12}
                        color={colors.textTertiary}
                        style={{ marginTop: 3 }}
                        numberOfLines={1}
                    />
                    {isCustomer && credit > 0 ? (
                        <View style={[styles.creditPill, { backgroundColor: colors.surfaceSecondary }]}>
                            <Lucide name="gift" size={11} color={colors.textSecondary} />
                            <AppText
                                label={`Credit ${formatCurrency(credit)}`}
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
                        color={config.THEME_COLOR}
                    />
                    <Lucide name="chevron-right" size={16} color={colors.textTertiary} style={{ marginTop: 4 }} />
                </View>
            </TouchableOpacity>
        );
    };

    const renderItem = ({ item }) => {
        const isCustomer = party === 'customers';
        const partyName = isCustomer ? item.customer : item.supplier;
        return (
            <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                    if (isCustomer) {
                        navigation.navigate('SaleDetails', { item, saleId: item.id });
                    } else {
                        navigation.navigate('PurchaseDetails', { item, purchaseId: item.id });
                    }
                }}
                style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
                <View style={[styles.avatar, { backgroundColor: colors.primaryShade }]}>
                    <Lucide
                        name={isCustomer ? 'receipt' : 'truck'}
                        size={18}
                        color={config.THEME_COLOR}
                    />
                </View>
                <View style={styles.cardBody}>
                    <AppText
                        label={`#${item.invoice_number || item.id}`}
                        fontSize={15}
                        variant={1}
                        color={colors.text}
                        numberOfLines={1}
                    />
                    <AppText
                        label={`${partyName || '—'} · paid ${formatCurrency(Number(item.amount_paid) || 0)}`}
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
                        color={config.THEME_COLOR}
                    />
                    <Lucide name="chevron-right" size={16} color={colors.textTertiary} style={{ marginTop: 4 }} />
                </View>
            </TouchableOpacity>
        );
    };

    const showingGroups = mode === 'group' && !drill;
    const listData = showingGroups ? groups : items;
    const headerLabel = drill
        ? party === 'customers'
            ? drill.customer_name
            : drill.supplier_name
        : 'Balances owed';

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
            <ScreenHeader onPress={handleBack} label={headerLabel} />

            <View style={styles.content}>
                <View style={[styles.hero, { backgroundColor: colors.primaryShade, borderColor: colors.border }]}>
                    <View style={[styles.heroIconWrap, { backgroundColor: colors.surface }]}>
                        <Lucide name="wallet" size={22} color={config.THEME_COLOR} />
                    </View>
                    <View style={{ flex: 1 }}>
                        <AppText label="Total outstanding" fontSize={12} color={colors.textSecondary} />
                        <AppText
                            label={formatCurrency(totalOutstanding)}
                            fontSize={26}
                            variant={1}
                            color={config.THEME_COLOR}
                            style={{ marginTop: 2 }}
                        />
                        <AppText
                            label={
                                drill
                                    ? `${openCount} open for this ${party === 'customers' ? 'customer' : 'supplier'}`
                                    : `${openCount} open · ${listData.length} listed`
                            }
                            fontSize={12}
                            color={colors.textTertiary}
                            style={{ marginTop: 4 }}
                        />
                    </View>
                </View>

                {!drill ? (
                    <>
                        <View style={[styles.segmentTrack, { backgroundColor: colors.surfaceSecondary }]}>
                            {[
                                { key: 'customers', label: 'Customers', icon: 'users' },
                                { key: 'suppliers', label: 'Suppliers', icon: 'truck' },
                            ].map((seg) => {
                                const active = party === seg.key;
                                return (
                                    <TouchableOpacity
                                        key={seg.key}
                                        activeOpacity={0.75}
                                        onPress={() => switchParty(seg.key)}
                                        style={[
                                            styles.segmentBtn,
                                            active && {
                                                backgroundColor: colors.surface,
                                                shadowColor: '#000',
                                                shadowOpacity: 0.06,
                                                shadowRadius: 4,
                                                shadowOffset: { width: 0, height: 1 },
                                                elevation: 1,
                                            },
                                        ]}
                                    >
                                        <Lucide
                                            name={seg.icon}
                                            size={14}
                                            color={active ? config.THEME_COLOR : colors.textTertiary}
                                        />
                                        <AppText
                                            label={seg.label}
                                            fontSize={13}
                                            variant={active ? 1 : 2}
                                            color={active ? colors.text : colors.textSecondary}
                                            style={{ marginLeft: 6 }}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <View style={[styles.segmentTrack, { backgroundColor: colors.surfaceSecondary }]}>
                            {[
                                {
                                    key: 'group',
                                    label: party === 'customers' ? 'By customer' : 'By supplier',
                                    icon: 'users',
                                },
                                {
                                    key: 'detail',
                                    label: party === 'customers' ? 'By sale' : 'By purchase',
                                    icon: 'receipt',
                                },
                            ].map((seg) => {
                                const active = mode === seg.key;
                                return (
                                    <TouchableOpacity
                                        key={seg.key}
                                        activeOpacity={0.75}
                                        onPress={() => {
                                            setMode(seg.key);
                                            setDrill(null);
                                            setLoading(true);
                                        }}
                                        style={[
                                            styles.segmentBtn,
                                            active && {
                                                backgroundColor: colors.surface,
                                                shadowColor: '#000',
                                                shadowOpacity: 0.06,
                                                shadowRadius: 4,
                                                shadowOffset: { width: 0, height: 1 },
                                                elevation: 1,
                                            },
                                        ]}
                                    >
                                        <Lucide
                                            name={seg.icon}
                                            size={14}
                                            color={active ? config.THEME_COLOR : colors.textTertiary}
                                        />
                                        <AppText
                                            label={seg.label}
                                            fontSize={13}
                                            variant={active ? 1 : 2}
                                            color={active ? colors.text : colors.textSecondary}
                                            style={{ marginLeft: 6 }}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </>
                ) : (
                    <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => {
                            setDrill(null);
                            setMode('group');
                            setLoading(true);
                        }}
                        style={styles.backToCustomers}
                    >
                        <Lucide name="arrow-left" size={14} color={config.THEME_COLOR} />
                        <AppText
                            label={party === 'customers' ? 'All customers' : 'All suppliers'}
                            fontSize={13}
                            color={config.THEME_COLOR}
                            style={{ marginLeft: 6 }}
                        />
                    </TouchableOpacity>
                )}

                {loading ? (
                    <View style={styles.center}>
                        <ActivityIndicator size="large" color={config.THEME_COLOR} />
                    </View>
                ) : (
                    <FlatList
                        data={listData}
                        keyExtractor={(item) =>
                            String(item.customer_id || item.supplier_id || item.id)
                        }
                        renderItem={showingGroups ? renderGroup : renderItem}
                        contentContainerStyle={{ paddingBottom: 40, flexGrow: 1 }}
                        refreshControl={
                            <RefreshControl
                                refreshing={refreshing}
                                onRefresh={onRefresh}
                                tintColor={config.THEME_COLOR}
                            />
                        }
                        ListEmptyComponent={
                            <View style={styles.center}>
                                <View
                                    style={[
                                        styles.emptyIcon,
                                        { backgroundColor: colors.surfaceSecondary },
                                    ]}
                                >
                                    <Lucide name="circle-check" size={32} color={colors.textTertiary} />
                                </View>
                                <AppText
                                    label="No outstanding balances"
                                    fontSize={15}
                                    variant={1}
                                    color={colors.text}
                                    style={{ marginTop: 12 }}
                                />
                                <AppText
                                    label={
                                        party === 'customers'
                                            ? 'Credit and partial sales will show here'
                                            : 'Unpaid and partial purchases will show here'
                                    }
                                    fontSize={13}
                                    color={colors.textTertiary}
                                    style={{ marginTop: 4, textAlign: 'center' }}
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
        paddingHorizontal: 14,
        paddingTop: 8,
    },
    hero: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 16,
        borderRadius: 14,
        borderWidth: StyleSheet.hairlineWidth,
        marginBottom: 14,
    },
    heroIconWrap: {
        width: 48,
        height: 48,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
    segmentTrack: {
        flexDirection: 'row',
        borderRadius: 12,
        padding: 4,
        marginBottom: 10,
        gap: 4,
    },
    segmentBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 10,
        borderRadius: 10,
    },
    backToCustomers: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
        paddingVertical: 4,
    },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 14,
        borderRadius: 12,
        borderWidth: StyleSheet.hairlineWidth,
        marginBottom: 10,
        gap: 12,
    },
    avatar: {
        width: 44,
        height: 44,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cardBody: {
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
    emptyIcon: {
        width: 64,
        height: 64,
        borderRadius: 32,
        alignItems: 'center',
        justifyContent: 'center',
    },
    center: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: 48,
        paddingHorizontal: 24,
    },
});

export default OutstandingBalances;
