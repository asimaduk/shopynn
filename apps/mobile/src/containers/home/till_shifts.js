import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    RefreshControl,
    ScrollView,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Lucide } from '@react-native-vector-icons/lucide';
import Toast from 'react-native-toast-message';
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import AppModal from '../../components/app_modal';
import ZReportSummary from '../../components/ZReportSummary';
import useTheme from '../../hooks/useTheme';
import config from '../../config';
import { posShifts as posShiftsApi, normalizePagedList } from '../../services/api';

const FILTERS = [
    { id: '', label: 'All' },
    { id: 'open', label: 'Open' },
    { id: 'closed', label: 'Closed' },
];

const RANGES = [
    { id: '', label: 'All time' },
    { id: 'today', label: 'Today' },
    { id: '7d', label: 'Last 7 days' },
    { id: 'month', label: 'This month' },
];

const PAGE_SIZE = 20;

function money(n) {
    const v = Number(n);
    return Number.isFinite(v) ? `GH₵ ${v.toFixed(2)}` : '—';
}

function ymd(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function rangeBounds(range) {
    if (!range) return {};
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = ymd(today);
    if (range === 'today') return { from: end, to: end };
    if (range === '7d') {
        const start = new Date(today);
        start.setDate(start.getDate() - 6);
        return { from: ymd(start), to: end };
    }
    return { from: ymd(new Date(today.getFullYear(), today.getMonth(), 1)), to: end };
}

function formatWhen(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '—';
    return d.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export default function TillShifts({ navigation }) {
    const { colors } = useTheme();
    const [status, setStatus] = useState('');
    const [range, setRange] = useState('');
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState('');
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const rowsRef = useRef([]);
    const hasMoreRef = useRef(true);
    const loadingMoreRef = useRef(false);
    const requestGen = useRef(0);
    const [report, setReport] = useState(null);
    const [reportOpen, setReportOpen] = useState(false);
    const [reportLoading, setReportLoading] = useState(false);
    const [active, setActive] = useState(null);

    useEffect(() => {
        const timer = setTimeout(() => setQuery(search.trim()), 300);
        return () => clearTimeout(timer);
    }, [search]);

    const load = useCallback(async ({ reset = true } = {}) => {
        const gen = reset ? ++requestGen.current : requestGen.current;
        if (reset) {
            setLoading(true);
            loadingMoreRef.current = false;
        } else {
            if (loadingMoreRef.current || !hasMoreRef.current) return;
            loadingMoreRef.current = true;
            setLoadingMore(true);
        }
        try {
            const offset = reset ? 0 : rowsRef.current.length;
            const params = { limit: PAGE_SIZE, offset, ...rangeBounds(range) };
            if (status) params.status = status;
            if (query) params.q = query;
            const raw = await posShiftsApi.list(params);
            if (gen !== requestGen.current) return;
            const { items, total } = normalizePagedList(raw);
            const list = Array.isArray(items) ? items : [];
            const next = reset ? list : [...rowsRef.current, ...list];
            rowsRef.current = next;
            const more = next.length < total && list.length > 0;
            hasMoreRef.current = more;
            setRows(next);
        } catch (e) {
            if (gen !== requestGen.current) return;
            if (reset && rowsRef.current.length === 0) hasMoreRef.current = false;
            Toast.show({
                type: 'error',
                text1: e?.response?.data?.message || e?.message || 'Could not load till shifts',
            });
        } finally {
            if (gen !== requestGen.current) return;
            setLoading(false);
            setRefreshing(false);
            loadingMoreRef.current = false;
            setLoadingMore(false);
        }
    }, [status, range, query]);

    useFocusEffect(
        useCallback(() => {
            void load({ reset: true });
        }, [load])
    );

    const onRefresh = () => {
        setRefreshing(true);
        void load({ reset: true });
    };

    const onEndReached = () => {
        if (!loading && !refreshing) void load({ reset: false });
    };

    const filtered = Boolean(status || range || query);
    const emptyTitle = filtered ? 'No shifts match' : 'No till shifts yet';

    const openReport = async (shift) => {
        setActive(shift);
        setReport(null);
        setReportOpen(true);
        setReportLoading(true);
        try {
            const next = await posShiftsApi.zReport(shift.id);
            setReport(next);
        } catch (e) {
            setReportOpen(false);
            Toast.show({
                type: 'error',
                text1: e?.response?.data?.message || e?.message || 'Could not load the Z-report',
            });
        } finally {
            setReportLoading(false);
        }
    };

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['bottom']}>
            <ScreenHeader onPress={() => navigation.goBack()} label="Till shifts" />
            <View style={[styles.searchBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Lucide name="search" size={16} color={colors.textSecondary} />
                <TextInput
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Store, register, or person"
                    placeholderTextColor={colors.textSecondary}
                    style={[styles.searchInput, { color: colors.text }]}
                    autoCorrect={false}
                    autoCapitalize="none"
                    returnKeyType="search"
                />
                {search ? (
                    <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                        <Lucide name="x" size={16} color={colors.textSecondary} />
                    </TouchableOpacity>
                ) : null}
            </View>
            <View style={styles.filterBlock}>
                <View style={styles.filters}>
                    {FILTERS.map((f) => {
                        const on = status === f.id;
                        return (
                            <TouchableOpacity
                                key={f.id || 'all'}
                                onPress={() => setStatus(f.id)}
                                style={[
                                    styles.filterChip,
                                    {
                                        backgroundColor: on ? config.THEME_COLOR : colors.surface,
                                        borderColor: on ? config.THEME_COLOR : colors.border,
                                    },
                                ]}
                            >
                                <AppText label={f.label} fontSize={12} variant={1} color={on ? '#fff' : colors.text} />
                            </TouchableOpacity>
                        );
                    })}
                </View>
                <View style={styles.filters}>
                    {RANGES.map((f) => {
                        const on = range === f.id;
                        return (
                            <TouchableOpacity
                                key={f.id || 'all-time'}
                                onPress={() => setRange(f.id)}
                                style={[
                                    styles.filterChip,
                                    {
                                        backgroundColor: on ? config.THEME_COLOR : colors.surface,
                                        borderColor: on ? config.THEME_COLOR : colors.border,
                                    },
                                ]}
                            >
                                <AppText label={f.label} fontSize={12} variant={1} color={on ? '#fff' : colors.text} />
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </View>
            {loading && !refreshing ? (
                <ActivityIndicator style={{ marginTop: 32 }} color={config.THEME_COLOR} />
            ) : (
                <FlatList
                    data={rows}
                    keyExtractor={(item) => String(item.id)}
                    onEndReached={onEndReached}
                    onEndReachedThreshold={0.4}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={config.THEME_COLOR} />
                    }
                    contentContainerStyle={rows.length ? styles.list : styles.emptyWrap}
                    ListFooterComponent={
                        loadingMore ? (
                            <ActivityIndicator style={{ marginVertical: 16 }} color={config.THEME_COLOR} />
                        ) : null
                    }
                    ListEmptyComponent={
                        <View style={[styles.empty, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                            <Lucide name="calculator" size={22} color={colors.textSecondary} />
                            <AppText
                                label={emptyTitle}
                                variant={1}
                                fontSize={15}
                                color={colors.text}
                                style={{ marginTop: 8 }}
                            />
                            {filtered ? null : (
                                <AppText
                                    label="Open a shift on New sale. The Z-report stays here after you close it."
                                    fontSize={12}
                                    color={colors.textSecondary}
                                    style={{ marginTop: 4, textAlign: 'center' }}
                                />
                            )}
                        </View>
                    }
                    renderItem={({ item }) => {
                        const closed = item.status === 'closed';
                        const variance = Number(item.cash_variance);
                        const off = closed && Number.isFinite(variance) && Math.abs(variance) > 0.02;
                        return (
                            <TouchableOpacity
                                activeOpacity={0.7}
                                onPress={() => openReport(item)}
                                style={[styles.item, { backgroundColor: colors.surface, borderColor: colors.border }]}
                            >
                                <View style={{ flex: 1, paddingRight: 8 }}>
                                    <AppText
                                        label={formatWhen(item.opened_at)}
                                        variant={1}
                                        fontSize={14}
                                        color={colors.text}
                                    />
                                    <AppText
                                        label={`${item.warehouse_name || 'Store'} · Register ${item.register_code || '—'}`}
                                        fontSize={12}
                                        color={colors.textSecondary}
                                        style={{ marginTop: 2 }}
                                    />
                                    <AppText
                                        label={String(item.opened_by_name || '').trim() || '—'}
                                        fontSize={12}
                                        color={colors.textTertiary || colors.textSecondary}
                                        style={{ marginTop: 2 }}
                                    />
                                </View>
                                <View style={{ alignItems: 'flex-end' }}>
                                    <View
                                        style={[
                                            styles.pill,
                                            {
                                                backgroundColor: closed ? colors.surfaceSecondary || colors.background : '#dcfce7',
                                                borderColor: closed ? colors.border : '#86efac',
                                            },
                                        ]}
                                    >
                                        <View
                                            style={[
                                                styles.dot,
                                                { backgroundColor: closed ? colors.textSecondary : '#16a34a' },
                                            ]}
                                        />
                                        <AppText
                                            label={closed ? 'Closed' : 'Open'}
                                            fontSize={11}
                                            variant={1}
                                            color={closed ? colors.textSecondary : '#166534'}
                                        />
                                    </View>
                                    <AppText
                                        label={closed ? money(item.cash_variance) : '—'}
                                        variant={1}
                                        fontSize={13}
                                        color={!closed ? colors.textSecondary : off ? '#d97706' : '#16a34a'}
                                        style={{ marginTop: 8 }}
                                    />
                                </View>
                            </TouchableOpacity>
                        );
                    }}
                />
            )}

            <AppModal
                visible={reportOpen}
                title={active?.status === 'open' ? 'Till so far' : 'Z-report'}
                handleClose={() => !reportLoading && setReportOpen(false)}
                onRequestClose={() => !reportLoading && setReportOpen(false)}
            >
                <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ padding: 14 }}>
                    {active?.status === 'open' ? (
                        <AppText
                            label="This shift is still open. Count the drawer from New sale when you close it."
                            fontSize={12}
                            color={colors.textSecondary}
                            style={{ marginBottom: 10 }}
                        />
                    ) : null}
                    {reportLoading || !report ? (
                        <ActivityIndicator style={{ marginVertical: 24 }} color={config.THEME_COLOR} />
                    ) : (
                        <ZReportSummary report={report} />
                    )}
                </ScrollView>
            </AppModal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: 14,
        marginTop: 10,
        borderWidth: 1,
        borderRadius: 8,
        paddingHorizontal: 12,
        height: 40,
        gap: 8,
    },
    searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
    filterBlock: { paddingTop: 10, paddingBottom: 14, gap: 8 },
    filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
    filterChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
    list: { paddingHorizontal: 14, paddingBottom: 24, gap: 8 },
    emptyWrap: { flexGrow: 1, padding: 14 },
    empty: { borderWidth: 1, borderRadius: 12, padding: 20, alignItems: 'center' },
    item: {
        borderWidth: 1,
        borderRadius: 12,
        padding: 12,
        flexDirection: 'row',
        alignItems: 'center',
    },
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: 8,
        height: 22,
        gap: 6,
    },
    dot: { width: 6, height: 6, borderRadius: 3 },
});
