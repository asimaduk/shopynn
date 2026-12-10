import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Image,
    RefreshControl,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lucide } from '@react-native-vector-icons/lucide';
import Toast from 'react-native-toast-message';
import Clipboard from '@react-native-clipboard/clipboard';
import DateTimePicker from '@react-native-community/datetimepicker';
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import AppModal from '../../components/app_modal';
import VasStatusPill from '../../components/VasStatusPill';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { vas as vasApi, normalizePagedList } from '../../services/api';
import { formatVasServiceLabel, getVasCategoryMeta, getVasServiceBrand } from '../../utils/vasBrands';

const PAGE_SIZE = 30;

const STATUS_FILTERS = [
    { id: '', label: 'All' },
    { id: 'SUCCESS', label: 'Success' },
    { id: 'PENDING', label: 'Pending' },
    { id: 'FAILED', label: 'Failed' },
    { id: 'REFUNDED', label: 'Refunded' },
];

const DATE_PRESETS = [
    { id: 'all_time', label: 'All time' },
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: 'last_7_days', label: 'Last 7 days' },
    { id: 'last_30_days', label: 'Last 30 days' },
    { id: 'custom', label: 'Custom' },
];

function money(n) {
    const v = Number(n);
    return Number.isFinite(v) ? v.toFixed(2) : '0.00';
}

function formatTxTimestamp(iso) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '—';
    return d.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function formatVasDestination(tx) {
    const dest = String(tx?.destination || '').trim();
    const meter = String(tx?.bundle_code || '').trim();
    const code = String(tx?.service_code || '').toUpperCase();
    if (code === 'ECG' && meter) return meter;
    if (code === 'GHANA_WATER' && meter && dest && meter !== dest) return `${meter} (${dest})`;
    return dest || '—';
}

function tokenCopyValue(tx) {
    const raw = String(tx?.token || '').replace(/\D/g, '');
    if (raw) return raw;
    return String(tx?.token_formatted || '').replace(/\D/g, '');
}

function toDateInput(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function startOfDay(d = new Date()) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function clampDate(d, min, max) {
    const t = startOfDay(d).getTime();
    const lo = min ? startOfDay(min).getTime() : Number.NEGATIVE_INFINITY;
    const hi = max ? startOfDay(max).getTime() : Number.POSITIVE_INFINITY;
    return startOfDay(new Date(Math.min(Math.max(t, lo), hi)));
}

function resolveDateBounds(preset, customStart, customEnd) {
    const startOfToday = startOfDay();
    if (preset === 'today') {
        return { from: toDateInput(startOfToday), to: toDateInput(startOfToday) };
    }
    if (preset === 'yesterday') {
        const y = new Date(startOfToday);
        y.setDate(y.getDate() - 1);
        return { from: toDateInput(y), to: toDateInput(y) };
    }
    if (preset === 'last_7_days') {
        const s = new Date(startOfToday);
        s.setDate(s.getDate() - 6);
        return { from: toDateInput(s), to: toDateInput(startOfToday) };
    }
    if (preset === 'last_30_days') {
        const s = new Date(startOfToday);
        s.setDate(s.getDate() - 29);
        return { from: toDateInput(s), to: toDateInput(startOfToday) };
    }
    if (preset === 'custom') {
        const today = startOfToday;
        const fromDate = customStart ? clampDate(customStart, null, today) : null;
        let toDate = customEnd ? clampDate(customEnd, null, today) : null;
        if (fromDate && toDate && toDate.getTime() < fromDate.getTime()) {
            toDate = fromDate;
        }
        return {
            from: fromDate ? toDateInput(fromDate) : undefined,
            to: toDate ? toDateInput(toDate) : undefined,
        };
    }
    return { from: undefined, to: undefined };
}

function BrandMark({ brand, size = 28 }) {
    if (brand.logo) {
        return (
            <Image
                source={brand.logo}
                style={{ width: size, height: size, borderRadius: size * 0.22 }}
                resizeMode="contain"
            />
        );
    }
    return (
        <View
            style={{
                width: size,
                height: size,
                borderRadius: size * 0.28,
                backgroundColor: brand.color,
                alignItems: 'center',
                justifyContent: 'center',
            }}
        >
            <Lucide name={brand.icon || 'zap'} size={Math.round(size * 0.5)} color={brand.text || '#fff'} />
        </View>
    );
}

export default function VasTransactions({ navigation }) {
    const { colors } = useTheme();
    const [catalog, setCatalog] = useState(null);
    const [items, setItems] = useState([]);
    const [total, setTotal] = useState(0);
    const [offset, setOffset] = useState(0);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [busy, setBusy] = useState(false);

    const [qDraft, setQDraft] = useState('');
    const [q, setQ] = useState('');
    const [status, setStatus] = useState('');
    const [category, setCategory] = useState('');
    const [serviceCode, setServiceCode] = useState('');
    const [datePreset, setDatePreset] = useState('all_time');
    const [customStart, setCustomStart] = useState(new Date());
    const [customEnd, setCustomEnd] = useState(new Date());
    const [showFilters, setShowFilters] = useState(false);
    const [showStartPicker, setShowStartPicker] = useState(false);
    const [showEndPicker, setShowEndPicker] = useState(false);
    const [detailTx, setDetailTx] = useState(null);

    const services = useMemo(() => {
        const list = catalog?.services || [];
        if (!category) return list;
        return list.filter((s) => s.category === category);
    }, [catalog, category]);

    const activeFilterCount = useMemo(() => {
        let n = 0;
        if (status) n += 1;
        if (category) n += 1;
        if (serviceCode) n += 1;
        if (datePreset !== 'all_time') n += 1;
        if (q) n += 1;
        return n;
    }, [status, category, serviceCode, datePreset, q]);

    useEffect(() => {
        const t = setTimeout(() => setQ(qDraft.trim()), 350);
        return () => clearTimeout(t);
    }, [qDraft]);

    useEffect(() => {
        vasApi.catalog().then(setCatalog).catch(() => setCatalog(null));
    }, []);

    const buildParams = useCallback(
        (nextOffset = 0) => {
            const bounds = resolveDateBounds(datePreset, customStart, customEnd);
            return {
                limit: PAGE_SIZE,
                offset: nextOffset,
                ...(status ? { status } : {}),
                ...(category ? { category } : {}),
                ...(serviceCode ? { service_code: serviceCode } : {}),
                ...(q ? { q } : {}),
                ...(bounds.from ? { from: bounds.from } : {}),
                ...(bounds.to ? { to: bounds.to } : {}),
            };
        },
        [status, category, serviceCode, q, datePreset, customStart, customEnd]
    );

    const loadPage = useCallback(
        async (nextOffset, { append = false, soft = false } = {}) => {
            if (!append && !soft) setLoading(true);
            if (append) setLoadingMore(true);
            try {
                const raw = await vasApi.transactions(buildParams(nextOffset));
                const page = normalizePagedList(raw);
                setTotal(page.total);
                setOffset(nextOffset + page.items.length);
                setItems((prev) => (append ? [...prev, ...page.items] : page.items));
            } catch (err) {
                Toast.show({
                    type: 'error',
                    text1: err?.response?.data?.message || err?.message || 'Could not load transactions',
                });
            } finally {
                setLoading(false);
                setLoadingMore(false);
                setRefreshing(false);
            }
        },
        [buildParams]
    );

    const dateKey =
        datePreset === 'custom'
            ? `${toDateInput(customStart)}_${toDateInput(customEnd)}`
            : datePreset;

    useEffect(() => {
        setItems([]);
        setOffset(0);
        void loadPage(0, { append: false });
        // Intentionally keyed by filter values (dateKey covers custom range).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, category, serviceCode, q, dateKey]);

    const onRefresh = () => {
        setRefreshing(true);
        void loadPage(0, { append: false, soft: true });
    };

    const openDetail = async (tx) => {
        setDetailTx(tx);
        try {
            const fresh = await vasApi.transaction(tx.id);
            setDetailTx(fresh);
        } catch {
            // keep snapshot
        }
    };

    const copyToken = (tx) => {
        const value = tokenCopyValue(tx);
        if (!value) {
            Toast.show({ type: 'error', text1: 'No token to copy' });
            return;
        }
        Clipboard.setString(value);
        Toast.show({ type: 'success', text1: 'Token copied' });
    };

    const handleRefreshStatus = async (id) => {
        setBusy(true);
        try {
            const result = await vasApi.status(id);
            const tx = result?.transaction;
            if (tx) {
                setDetailTx((prev) => (prev?.id === tx.id ? tx : prev));
                setItems((list) => list.map((row) => (row.id === tx.id ? { ...row, ...tx } : row)));
            }
            if (result?.stillPending || tx?.status === 'PENDING') {
                Toast.show({ type: 'info', text1: 'Still pending — do not re-vend' });
            } else if (tx?.status === 'SUCCESS') {
                Toast.show({ type: 'success', text1: 'Transaction successful' });
            } else if (tx?.status === 'FAILED') {
                Toast.show({
                    type: 'error',
                    text1: tx.failure_message || 'Failed; wallet refunded',
                });
            }
        } catch (err) {
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Status check failed',
            });
        } finally {
            setBusy(false);
        }
    };

    const clearFilters = () => {
        setQDraft('');
        setQ('');
        setStatus('');
        setCategory('');
        setServiceCode('');
        setDatePreset('all_time');
        setShowFilters(false);
    };

    const renderItem = ({ item: tx }) => {
        const brand = getVasServiceBrand(tx.service_code);
        return (
            <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => void openDetail(tx)}
                style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}
            >
                <BrandMark brand={brand} size={30} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                    <View style={styles.titleRow}>
                        <AppText
                            label={brand.short}
                            fontSize={13}
                            variant={1}
                            color={colors.text}
                            numberOfLines={1}
                            style={{ flexShrink: 1 }}
                        />
                        <VasStatusPill status={tx.status} />
                    </View>
                    <AppText
                        label={formatVasDestination(tx)}
                        fontSize={12}
                        color={colors.textSecondary}
                        numberOfLines={1}
                    />
                    <View style={styles.metaRow}>
                        <AppText label={`GHS ${money(tx.amount)}`} fontSize={12} variant={1} color={colors.text} />
                        <AppText
                            label={formatTxTimestamp(tx.created_at)}
                            fontSize={11}
                            color={colors.textSecondary}
                        />
                    </View>
                </View>
                <Lucide name="chevron-right" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['bottom', 'left', 'right']}>
            <ScreenHeader onPress={() => navigation.goBack()} label="VAS transactions">
                <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Filters"
                    onPress={() => setShowFilters(true)}
                    style={[styles.filterChip, { borderColor: colors.border, backgroundColor: colors.surface }]}
                >
                    <Lucide name="sliders-horizontal" size={16} color={config.THEME_COLOR} />
                    <AppText
                        label={activeFilterCount ? `Filters (${activeFilterCount})` : 'Filters'}
                        fontSize={12}
                        variant={1}
                        color={colors.text}
                        style={{ marginLeft: 6 }}
                    />
                </TouchableOpacity>
            </ScreenHeader>

            <View style={[styles.searchWrap, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Lucide name="search" size={16} color={colors.textSecondary} />
                <TextInput
                    value={qDraft}
                    onChangeText={setQDraft}
                    placeholder="Search destination, ref, token…"
                    placeholderTextColor={colors.textSecondary}
                    style={[styles.searchInput, { color: colors.text }]}
                    autoCapitalize="none"
                    autoCorrect={false}
                />
                {qDraft ? (
                    <TouchableOpacity onPress={() => setQDraft('')}>
                        <Lucide name="x" size={16} color={colors.textSecondary} />
                    </TouchableOpacity>
                ) : null}
            </View>

            <View style={styles.statusRow}>
                {STATUS_FILTERS.map((opt) => {
                    const on = status === opt.id;
                    return (
                        <TouchableOpacity
                            key={opt.id || 'all'}
                            onPress={() => setStatus(opt.id)}
                            style={[
                                styles.statusChip,
                                {
                                    backgroundColor: on ? config.THEME_COLOR : colors.surface,
                                    borderColor: on ? config.THEME_COLOR : colors.border,
                                },
                            ]}
                        >
                            <AppText
                                label={opt.label}
                                fontSize={12}
                                variant={1}
                                color={on ? '#fff' : colors.textSecondary}
                            />
                        </TouchableOpacity>
                    );
                })}
            </View>

            <AppText
                label={`${total.toLocaleString()} transaction${total === 1 ? '' : 's'}`}
                fontSize={11}
                color={colors.textSecondary}
                style={{ marginHorizontal: 16, marginBottom: 6 }}
            />

            {loading ? (
                <View style={styles.center}>
                    <ActivityIndicator color={config.THEME_COLOR} />
                </View>
            ) : (
                <FlatList
                    data={items}
                    keyExtractor={(item) => item.id}
                    renderItem={renderItem}
                    contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={config.THEME_COLOR} />
                    }
                    onEndReachedThreshold={0.4}
                    onEndReached={() => {
                        if (!loadingMore && !loading && items.length < total) {
                            void loadPage(offset, { append: true });
                        }
                    }}
                    ListEmptyComponent={
                        <View style={styles.center}>
                            <AppText label="No transactions match these filters." color={colors.textSecondary} />
                        </View>
                    }
                    ListFooterComponent={
                        loadingMore ? (
                            <ActivityIndicator style={{ marginVertical: 12 }} color={config.THEME_COLOR} />
                        ) : null
                    }
                />
            )}

            <AppModal
                visible={showFilters}
                title="Filter transactions"
                handleClose={() => setShowFilters(false)}
                onRequestClose={() => setShowFilters(false)}
            >
                <View style={styles.filterBody}>
                    <AppText label="Category" fontSize={11} color={colors.textSecondary} style={styles.label} />
                    <View style={styles.wrapChips}>
                        <TouchableOpacity
                            onPress={() => {
                                setCategory('');
                                setServiceCode('');
                            }}
                            style={[
                                styles.optionChip,
                                {
                                    backgroundColor: !category ? config.THEME_COLOR : colors.background,
                                    borderColor: colors.border,
                                },
                            ]}
                        >
                            <AppText label="All" fontSize={12} color={!category ? '#fff' : colors.text} />
                        </TouchableOpacity>
                        {(catalog?.categories || []).map((c) => {
                            const on = category === c.code;
                            const meta = getVasCategoryMeta(c.code);
                            return (
                                <TouchableOpacity
                                    key={c.code}
                                    onPress={() => {
                                        setCategory(c.code);
                                        setServiceCode('');
                                    }}
                                    style={[
                                        styles.optionChip,
                                        {
                                            backgroundColor: on ? config.THEME_COLOR : colors.background,
                                            borderColor: colors.border,
                                        },
                                    ]}
                                >
                                    <AppText
                                        label={meta.label || c.label}
                                        fontSize={12}
                                        color={on ? '#fff' : colors.text}
                                    />
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    <AppText label="Service" fontSize={11} color={colors.textSecondary} style={styles.label} />
                    <View style={styles.wrapChips}>
                        <TouchableOpacity
                            onPress={() => setServiceCode('')}
                            style={[
                                styles.optionChip,
                                {
                                    backgroundColor: !serviceCode ? config.THEME_COLOR : colors.background,
                                    borderColor: colors.border,
                                },
                            ]}
                        >
                            <AppText label="All" fontSize={12} color={!serviceCode ? '#fff' : colors.text} />
                        </TouchableOpacity>
                        {services.map((s) => {
                            const on = serviceCode === s.code;
                            return (
                                <TouchableOpacity
                                    key={s.code}
                                    onPress={() => setServiceCode(s.code)}
                                    style={[
                                        styles.optionChip,
                                        {
                                            backgroundColor: on ? config.THEME_COLOR : colors.background,
                                            borderColor: colors.border,
                                        },
                                    ]}
                                >
                                    <AppText label={s.label} fontSize={12} color={on ? '#fff' : colors.text} />
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    <AppText label="Date range" fontSize={11} color={colors.textSecondary} style={styles.label} />
                    <View style={styles.wrapChips}>
                        {DATE_PRESETS.map((p) => {
                            const on = datePreset === p.id;
                            return (
                                <TouchableOpacity
                                    key={p.id}
                                    onPress={() => setDatePreset(p.id)}
                                    style={[
                                        styles.optionChip,
                                        {
                                            backgroundColor: on ? config.THEME_COLOR : colors.background,
                                            borderColor: colors.border,
                                        },
                                    ]}
                                >
                                    <AppText label={p.label} fontSize={12} color={on ? '#fff' : colors.text} />
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {datePreset === 'custom' ? (
                        <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                            <TouchableOpacity
                                style={[styles.dateBtn, { borderColor: colors.border, flex: 1 }]}
                                onPress={() => setShowStartPicker(true)}
                            >
                                <AppText label="From" fontSize={10} color={colors.textSecondary} />
                                <AppText label={toDateInput(customStart)} fontSize={13} color={colors.text} />
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.dateBtn, { borderColor: colors.border, flex: 1 }]}
                                onPress={() => setShowEndPicker(true)}
                            >
                                <AppText label="To" fontSize={10} color={colors.textSecondary} />
                                <AppText label={toDateInput(customEnd)} fontSize={13} color={colors.text} />
                            </TouchableOpacity>
                        </View>
                    ) : null}

                    {showStartPicker ? (
                        <DateTimePicker
                            value={clampDate(customStart, null, startOfDay())}
                            mode="date"
                            maximumDate={
                                customEnd.getTime() < startOfDay().getTime()
                                    ? startOfDay(customEnd)
                                    : startOfDay()
                            }
                            onChange={(_e, date) => {
                                setShowStartPicker(false);
                                if (!date) return;
                                const nextStart = clampDate(
                                    date,
                                    null,
                                    customEnd.getTime() < startOfDay().getTime()
                                        ? startOfDay(customEnd)
                                        : startOfDay()
                                );
                                setCustomStart(nextStart);
                                if (customEnd.getTime() < nextStart.getTime()) {
                                    setCustomEnd(nextStart);
                                }
                            }}
                        />
                    ) : null}
                    {showEndPicker ? (
                        <DateTimePicker
                            value={clampDate(customEnd, customStart, startOfDay())}
                            mode="date"
                            minimumDate={startOfDay(customStart)}
                            maximumDate={startOfDay()}
                            onChange={(_e, date) => {
                                setShowEndPicker(false);
                                if (!date) return;
                                const nextEnd = clampDate(date, customStart, startOfDay());
                                setCustomEnd(nextEnd);
                                if (customStart.getTime() > nextEnd.getTime()) {
                                    setCustomStart(nextEnd);
                                }
                            }}
                        />
                    ) : null}

                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                        <TouchableOpacity
                            style={[styles.ghostBtn, { borderColor: colors.border, flex: 1 }]}
                            onPress={clearFilters}
                        >
                            <AppText label="Clear" variant={1} color={colors.text} fontSize={13} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.primaryBtn, { backgroundColor: config.THEME_COLOR, flex: 1 }]}
                            onPress={() => setShowFilters(false)}
                        >
                            <AppText label="Apply" variant={1} color="#fff" fontSize={13} />
                        </TouchableOpacity>
                    </View>
                </View>
            </AppModal>

            <AppModal
                visible={Boolean(detailTx)}
                title="Transaction details"
                handleClose={() => setDetailTx(null)}
                onRequestClose={() => setDetailTx(null)}
            >
                {detailTx ? (
                    <View style={styles.filterBody}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                            <BrandMark brand={getVasServiceBrand(detailTx.service_code)} size={40} />
                            <View style={{ flex: 1, marginLeft: 10 }}>
                                <AppText
                                    label={formatVasServiceLabel(detailTx.service_code)}
                                    variant={1}
                                    fontSize={15}
                                    color={colors.text}
                                />
                                <AppText
                                    label={getVasServiceBrand(detailTx.service_code).short}
                                    fontSize={11}
                                    color={colors.textSecondary}
                                />
                            </View>
                            <VasStatusPill status={detailTx.status} />
                        </View>

                        {[
                            ['Destination', formatVasDestination(detailTx)],
                            ['Customer', detailTx.customer_name || '—'],
                            ...(detailTx.bundle_display || detailTx.bundle_code
                                ? [['Bundle', detailTx.bundle_display || detailTx.bundle_code]]
                                : []),
                            ['Amount', `GHS ${money(detailTx.amount)}`],
                            ['Commission', `GHS ${money(detailTx.commission_amount)}`],
                            ['Net debit', `GHS ${money(detailTx.net_debit)}`],
                            ['Reference', detailTx.client_reference],
                            ['Created', formatTxTimestamp(detailTx.created_at)],
                            ...(detailTx.status === 'REFUNDED'
                                ? [
                                      ['Refunded', formatTxTimestamp(detailTx.refunded_at)],
                                      ['Refund note', detailTx.refund_note || '—'],
                                  ]
                                : []),
                        ]
                            .filter((row) => {
                                const code = String(detailTx.service_code || '').toUpperCase();
                                if (
                                    row[0] === 'Bundle' &&
                                    (code === 'ECG' || code === 'GHANA_WATER')
                                ) {
                                    return false;
                                }
                                return true;
                            })
                            .map(([label, value]) => (
                            <View key={label} style={[styles.detailRow, { borderBottomColor: colors.border }]}>
                                <AppText label={label} fontSize={12} color={colors.textSecondary} />
                                <AppText
                                    label={String(value)}
                                    fontSize={12}
                                    variant={1}
                                    color={colors.text}
                                    style={{ textAlign: 'right', flex: 1, marginLeft: 12 }}
                                />
                            </View>
                        ))}

                        {detailTx.token_formatted ? (
                            <TouchableOpacity
                                onPress={() => copyToken(detailTx)}
                                style={styles.tokenCard}
                                activeOpacity={0.7}
                            >
                                <AppText label="ECG token · tap to copy" fontSize={11} color="#047857" />
                                <AppText
                                    label={detailTx.token_formatted}
                                    fontSize={18}
                                    variant={1}
                                    color="#065f46"
                                    style={{ letterSpacing: 1, marginTop: 4 }}
                                />
                            </TouchableOpacity>
                        ) : null}

                        {detailTx.status === 'REFUNDED' ? (
                            <AppText
                                label={
                                    detailTx.refund_note
                                        ? `This vend was refunded by Shopynn support: ${detailTx.refund_note}`
                                        : 'This vend was refunded by Shopynn support.'
                                }
                                fontSize={12}
                                color="#1D4ED8"
                                style={{ marginTop: 8 }}
                            />
                        ) : null}

                        {detailTx.failure_message && detailTx.status !== 'REFUNDED' ? (
                            <AppText
                                label={detailTx.failure_message}
                                fontSize={12}
                                color="#dc2626"
                                style={{ marginTop: 8 }}
                            />
                        ) : null}

                        {detailTx.status === 'PENDING' ? (
                            <TouchableOpacity
                                style={[styles.primaryBtn, { backgroundColor: '#c2410c', marginTop: 12 }]}
                                onPress={() => void handleRefreshStatus(detailTx.id)}
                                disabled={busy}
                            >
                                {busy ? (
                                    <ActivityIndicator color="#fff" />
                                ) : (
                                    <AppText label="Refresh status" color="#fff" variant={1} fontSize={14} />
                                )}
                            </TouchableOpacity>
                        ) : null}
                    </View>
                ) : null}
            </AppModal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    filterChip: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 20,
        paddingHorizontal: 10,
        paddingVertical: 6,
        marginRight: 8,
    },
    searchWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: 16,
        marginTop: 8,
        marginBottom: 8,
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 8,
        gap: 8,
    },
    searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
    statusRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        paddingHorizontal: 16,
        marginBottom: 8,
    },
    statusChip: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 6,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 8,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 4,
        gap: 8,
    },
    statusPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
    filterBody: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10 },
    label: { marginBottom: 6, marginTop: 8 },
    wrapChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    optionChip: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 7,
    },
    dateBtn: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 8,
    },
    ghostBtn: {
        borderWidth: 1,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
    },
    primaryBtn: {
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
    },
    detailRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 8,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    tokenCard: {
        marginTop: 12,
        backgroundColor: '#ecfdf5',
        borderWidth: 1,
        borderColor: '#6ee7b7',
        borderRadius: 12,
        padding: 12,
    },
});
