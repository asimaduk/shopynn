import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    RefreshControl,
    ScrollView,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lucide } from '@react-native-vector-icons/lucide';
import Toast from 'react-native-toast-message';
import { useSelector } from 'react-redux';
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import VasStatusPill from '../../components/VasStatusPill';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { vas as vasApi } from '../../services/api';
import { formatVasLedgerType, formatVasServiceLabel } from '../../utils/vasBrands';
import { canAccessScreen, hasFeature, hasPermission } from '../../utils/permissions';

const PAGE_SIZE = 10;
const FLOAT = { accent: '#0F766E', soft: '#CCFBF1', ink: '#115E59' };
const COMMISSION = { accent: '#B45309', soft: '#FEF3C7', ink: '#92400E' };
const LEDGER = { accent: '#475569', soft: '#F1F5F9', ink: '#334155' };

const HISTORY_TABS = [
    { key: 'earnings', label: 'Earnings', icon: 'coins' },
    { key: 'deposits', label: 'Deposits', icon: 'arrow-down-to-line' },
    { key: 'withdrawals', label: 'Withdrawals', icon: 'banknote' },
    { key: 'ledger', label: 'Ledger', icon: 'list' },
];

function money(n) {
    const v = Number(n);
    return Number.isFinite(v) ? v.toFixed(2) : '0.00';
}

function formatWhen(iso) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '—';
    return d.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function idempotencyKey() {
    return `tofloat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function emptyPage() {
    return { items: [], total: 0, loadingMore: false };
}

function BalanceHero({ tone, icon, title, amount, children, action }) {
    return (
        <View style={[styles.hero, { borderColor: `${tone.accent}33` }]}>
            <View style={[styles.heroBar, { backgroundColor: tone.accent }]} />
            <View style={[styles.heroBody, { backgroundColor: tone.soft }]}>
                <View style={styles.heroTop}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                        <AppText
                            label={title}
                            fontSize={11}
                            variant={1}
                            color={tone.ink}
                            style={styles.heroEyebrow}
                        />
                        <AppText
                            label={`GHS ${money(amount)}`}
                            fontSize={26}
                            variant={1}
                            color={tone.ink}
                        />
                        {children}
                    </View>
                    <View style={[styles.heroIcon, { backgroundColor: tone.accent }]}>
                        <Lucide name={icon} size={20} color="#fff" />
                    </View>
                </View>
                {action}
            </View>
        </View>
    );
}

function SectionShell({ icon, soft, accent, title, subtitle, children }) {
    return (
        <View style={[styles.section, { borderColor: '#e2e8f0', backgroundColor: '#fff' }]}>
            <View style={styles.sectionHeader}>
                <View style={[styles.sectionIcon, { backgroundColor: soft }]}>
                    <Lucide name={icon} size={16} color={accent} />
                </View>
                <View style={{ flex: 1 }}>
                    <AppText label={title} fontSize={15} variant={1} color="#0f172a" />
                    {subtitle ? (
                        <AppText
                            label={subtitle}
                            fontSize={12}
                            color="#64748b"
                            style={{ marginTop: 2 }}
                        />
                    ) : null}
                </View>
            </View>
            {children}
        </View>
    );
}

function EmptyBlock({ icon, label, colors }) {
    return (
        <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.surface }]}>
                <Lucide name={icon} size={20} color={colors.textSecondary} />
            </View>
            <AppText label={label} fontSize={13} color={colors.textSecondary} />
        </View>
    );
}

function ListFooter({ count, total, loadingMore, onMore, colors }) {
    if (count === 0) return null;
    const hasMore = count < total;
    return (
        <View style={styles.listFooter}>
            <AppText
                label={`Showing ${count} of ${total}`}
                fontSize={11}
                color={colors.textSecondary}
            />
            {loadingMore ? (
                <ActivityIndicator style={{ marginTop: 10 }} color={config.THEME_COLOR} />
            ) : hasMore ? (
                <TouchableOpacity
                    accessibilityRole="button"
                    onPress={onMore}
                    style={[styles.loadMoreBtn, { borderColor: colors.border }]}
                >
                    <AppText label="Load more" fontSize={13} variant={1} color={config.THEME_COLOR} />
                </TouchableOpacity>
            ) : null}
        </View>
    );
}

export default function VasWallet({ navigation }) {
    const { colors } = useTheme();
    const currentUser = useSelector((s) => s.user?.user);
    const subscriptionFeatures = useSelector((s) => s.subscription?.features);
    const canView = canAccessScreen(currentUser, 'VasWallet', subscriptionFeatures);
    const canDeposit =
        hasPermission(currentUser, 'vas.wallet.deposit') &&
        hasFeature(currentUser, 'vas.wallet.deposit', subscriptionFeatures);
    const canToFloat =
        hasPermission(currentUser, 'vas.commission.to_float') &&
        hasFeature(currentUser, 'vas.commission.to_float', subscriptionFeatures);
    const canWithdraw =
        hasPermission(currentUser, 'vas.commission.withdraw') &&
        hasFeature(currentUser, 'vas.commission.withdraw', subscriptionFeatures);

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [wallet, setWallet] = useState(null);
    const [summary, setSummary] = useState(null);

    const [earnings, setEarnings] = useState(emptyPage);
    const [withdrawals, setWithdrawals] = useState(emptyPage);
    const [deposits, setDeposits] = useState(emptyPage);
    const [ledger, setLedger] = useState(emptyPage);
    const [historyTab, setHistoryTab] = useState('ledger');

    const [depositAmount, setDepositAmount] = useState('');
    const [depositNote, setDepositNote] = useState('');
    const [commissionAmount, setCommissionAmount] = useState('');
    const [commissionNote, setCommissionNote] = useState('');
    const [payoutHint, setPayoutHint] = useState('');

    const availableCommission = useMemo(() => {
        const fromSummary = Number(summary?.available);
        if (Number.isFinite(fromSummary)) return fromSummary;
        const fromWallet = Number(wallet?.commission_balance);
        return Number.isFinite(fromWallet) ? fromWallet : 0;
    }, [summary, wallet]);

    const loadBalances = useCallback(async () => {
        const [wal, sum] = await Promise.all([
            vasApi.wallet().catch(() => null),
            vasApi.commissionSummary().catch(() => null),
        ]);
        setWallet(wal);
        setSummary(sum);
    }, []);

    const loadList = useCallback(async (key, offset = 0, { append = false } = {}) => {
        const setter =
            key === 'earnings'
                ? setEarnings
                : key === 'withdrawals'
                  ? setWithdrawals
                  : key === 'deposits'
                    ? setDeposits
                    : setLedger;
        const fetcher =
            key === 'earnings'
                ? vasApi.commissionEarnings
                : key === 'withdrawals'
                  ? vasApi.commissionWithdrawals
                  : key === 'deposits'
                    ? vasApi.depositRequests
                    : vasApi.ledger;

        if (append) {
            setter((prev) => ({ ...prev, loadingMore: true }));
        }

        try {
            const page = await fetcher({ limit: PAGE_SIZE, offset });
            const items = page?.items || [];
            const total = Number.isFinite(Number(page?.total)) ? Number(page.total) : items.length;
            setter((prev) => ({
                items: append ? [...prev.items, ...items] : items,
                total,
                loadingMore: false,
            }));
        } catch (err) {
            setter((prev) => ({ ...prev, loadingMore: false }));
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Could not load list',
            });
        }
    }, []);

    const load = useCallback(async () => {
        if (!canView) return;
        const jobs = [loadBalances(), loadList('earnings', 0), loadList('ledger', 0)];
        if (canDeposit) jobs.push(loadList('deposits', 0));
        if (canWithdraw) jobs.push(loadList('withdrawals', 0));
        await Promise.all(jobs);
    }, [canView, canDeposit, canWithdraw, loadBalances, loadList]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true);
            await load();
            if (!cancelled) setLoading(false);
        })();
        return () => {
            cancelled = true;
        };
    }, [load]);

    const onRefresh = async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
    };

    const submitDeposit = async () => {
        const amt = Number(depositAmount);
        if (!(amt > 0)) {
            Toast.show({ type: 'error', text1: 'Enter a valid amount' });
            return;
        }
        setBusy(true);
        try {
            await vasApi.createDepositRequest({
                amount: amt,
                note: depositNote || undefined,
            });
            Toast.show({
                type: 'success',
                text1: 'Deposit request submitted',
                text2: 'Float credits after platform approval.',
            });
            setDepositAmount('');
            setDepositNote('');
            setHistoryTab('deposits');
            await Promise.all([loadBalances(), loadList('deposits', 0), loadList('ledger', 0)]);
        } catch (err) {
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Deposit request failed',
            });
        } finally {
            setBusy(false);
        }
    };

    const parseCommissionAmount = () => {
        const amt = Number(commissionAmount);
        if (!(amt > 0)) {
            Toast.show({ type: 'error', text1: 'Enter a valid commission amount' });
            return null;
        }
        if (amt - availableCommission > 0.001) {
            Toast.show({
                type: 'error',
                text1: `Max available is GHS ${money(availableCommission)}`,
            });
            return null;
        }
        return amt;
    };

    const submitToFloat = async () => {
        const amt = parseCommissionAmount();
        if (amt == null) return;
        setBusy(true);
        try {
            const result = await vasApi.commissionToFloat({
                amount: amt,
                note: commissionNote || undefined,
                idempotency_key: idempotencyKey(),
            });
            Toast.show({
                type: 'success',
                text1: result?.replayed
                    ? `Already applied: GHS ${money(result.transferred)}`
                    : `GHS ${money(result?.transferred ?? amt)} added to float`,
            });
            setCommissionAmount('');
            setCommissionNote('');
            setHistoryTab('ledger');
            await Promise.all([loadBalances(), loadList('ledger', 0)]);
        } catch (err) {
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Transfer failed',
            });
        } finally {
            setBusy(false);
        }
    };

    const submitWithdraw = async () => {
        const amt = parseCommissionAmount();
        if (amt == null) return;
        setBusy(true);
        try {
            await vasApi.createCommissionWithdrawal({
                amount: amt,
                note: commissionNote || undefined,
                payout_hint: payoutHint || undefined,
            });
            Toast.show({
                type: 'success',
                text1: 'Withdrawal requested',
                text2: 'Shopynn will pay out after review.',
            });
            setCommissionAmount('');
            setCommissionNote('');
            setPayoutHint('');
            setHistoryTab('withdrawals');
            await Promise.all([loadBalances(), loadList('withdrawals', 0), loadList('ledger', 0)]);
        } catch (err) {
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Request failed',
            });
        } finally {
            setBusy(false);
        }
    };

    const historyTabs = useMemo(
        () =>
            HISTORY_TABS.filter((tab) => {
                if (tab.key === 'deposits') return canDeposit;
                if (tab.key === 'withdrawals') return canWithdraw;
                return true;
            }),
        [canDeposit, canWithdraw]
    );

    useEffect(() => {
        if (!historyTabs.some((t) => t.key === historyTab)) {
            setHistoryTab(historyTabs[0]?.key || 'ledger');
        }
    }, [historyTabs, historyTab]);

    const activePage =
        historyTab === 'earnings'
            ? earnings
            : historyTab === 'withdrawals'
              ? withdrawals
              : historyTab === 'deposits'
                ? deposits
                : ledger;

    const loadMoreActive = () => {
        void loadList(historyTab, activePage.items.length, { append: true });
    };

    if (!canView) {
        return (
            <SafeAreaView
                style={[styles.safe, { backgroundColor: colors.background }]}
                edges={['bottom', 'left', 'right']}
            >
                <ScreenHeader label="VAS float" onPress={() => navigation.goBack()} />
                <View style={styles.center}>
                    <AppText
                        label="VAS float is not available on your role or plan. Upgrade to Solo or ask an owner."
                        color={colors.textSecondary}
                        style={{ textAlign: 'center', paddingHorizontal: 24 }}
                    />
                </View>
            </SafeAreaView>
        );
    }

    const inputStyle = [
        styles.input,
        { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
    ];

    return (
        <SafeAreaView
            style={[styles.safe, { backgroundColor: colors.background }]}
            edges={['bottom', 'left', 'right']}
        >
            <ScreenHeader label="VAS float" onPress={() => navigation.goBack()}>
                <TouchableOpacity
                    onPress={() => navigation.navigate('QuickVend')}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={{ paddingHorizontal: 14 }}
                >
                    <AppText label="Vend" fontSize={13} variant={1} color={config.THEME_COLOR} />
                </TouchableOpacity>
            </ScreenHeader>

            {loading ? (
                <View style={styles.center}>
                    <ActivityIndicator color={config.THEME_COLOR} />
                </View>
            ) : (
                <ScrollView
                    contentContainerStyle={styles.pad}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={onRefresh}
                            tintColor={config.THEME_COLOR}
                        />
                    }
                    keyboardShouldPersistTaps="handled"
                >
                    <AppText
                        label="Top up float for Quick Vend, track commission, and move or withdraw earnings."
                        fontSize={13}
                        color={colors.textSecondary}
                        style={{ marginBottom: 4 }}
                    />

                    <BalanceHero
                        tone={FLOAT}
                        icon="wallet"
                        title="AVAILABLE FLOAT"
                        amount={wallet?.balance}
                    >
                        <AppText
                            label="Debited when you confirm a vend"
                            fontSize={12}
                            color={FLOAT.ink}
                            style={{ marginTop: 4, opacity: 0.75 }}
                        />
                    </BalanceHero>

                    <BalanceHero
                        tone={COMMISSION}
                        icon="banknote"
                        title="AVAILABLE COMMISSION"
                        amount={availableCommission}
                    >
                        <View style={styles.statRow}>
                            <View style={[styles.statChip, { backgroundColor: '#fff' }]}>
                                <AppText
                                    label={`Earned ${money(summary?.lifetime_earned)}`}
                                    fontSize={11}
                                    variant={1}
                                    color={COMMISSION.ink}
                                />
                            </View>
                            <View style={[styles.statChip, { borderColor: `${COMMISSION.accent}55`, borderWidth: StyleSheet.hairlineWidth }]}>
                                <AppText
                                    label={`Out ${money(summary?.withdrawn_total)}`}
                                    fontSize={11}
                                    color={COMMISSION.ink}
                                />
                            </View>
                            <View style={[styles.statChip, { borderColor: `${COMMISSION.accent}55`, borderWidth: StyleSheet.hairlineWidth }]}>
                                <AppText
                                    label={`To float ${money(summary?.to_float_total)}`}
                                    fontSize={11}
                                    color={COMMISSION.ink}
                                />
                            </View>
                        </View>
                    </BalanceHero>

                    {canDeposit ? (
                        <SectionShell
                            icon="plus"
                            soft={`${config.THEME_COLOR}18`}
                            accent={config.THEME_COLOR}
                            title="Top up float"
                            subtitle="Request a MoMo/bank top-up. Credits after platform approval."
                        >
                            <AppText label="Amount (GHS)" fontSize={11} color={colors.textSecondary} />
                            <TextInput
                                value={depositAmount}
                                onChangeText={setDepositAmount}
                                keyboardType="decimal-pad"
                                placeholder="0.00"
                                placeholderTextColor={colors.textSecondary}
                                style={inputStyle}
                            />
                            <AppText label="Note / MoMo ref" fontSize={11} color={colors.textSecondary} />
                            <TextInput
                                value={depositNote}
                                onChangeText={setDepositNote}
                                placeholder="Optional"
                                placeholderTextColor={colors.textSecondary}
                                style={inputStyle}
                            />
                            <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel="Submit float top-up request"
                                style={[
                                    styles.primaryBtn,
                                    { backgroundColor: config.THEME_COLOR, opacity: busy ? 0.6 : 1 },
                                ]}
                                disabled={busy}
                                onPress={() => void submitDeposit()}
                            >
                                {busy ? (
                                    <ActivityIndicator color="#fff" />
                                ) : (
                                    <AppText label="Submit request" color="#fff" variant={1} fontSize={14} />
                                )}
                            </TouchableOpacity>
                        </SectionShell>
                    ) : null}

                    {canToFloat || canWithdraw ? (
                        <SectionShell
                            icon="arrow-left-right"
                            soft={COMMISSION.soft}
                            accent={COMMISSION.accent}
                            title="Use commission"
                            subtitle="Move earnings into float (step-up via SMS/email) or request MoMo/bank payout."
                        >
                            <AppText label="Amount (GHS)" fontSize={11} color={colors.textSecondary} />
                            <TextInput
                                value={commissionAmount}
                                onChangeText={setCommissionAmount}
                                keyboardType="decimal-pad"
                                placeholder="0.00"
                                placeholderTextColor={colors.textSecondary}
                                style={inputStyle}
                            />
                            <AppText
                                label={
                                    availableCommission > 0
                                        ? `Up to GHS ${money(availableCommission)}`
                                        : 'No commission available'
                                }
                                fontSize={11}
                                color={colors.textSecondary}
                                style={{ marginBottom: 8 }}
                            />
                            <AppText label="Note" fontSize={11} color={colors.textSecondary} />
                            <TextInput
                                value={commissionNote}
                                onChangeText={setCommissionNote}
                                placeholder="Optional"
                                placeholderTextColor={colors.textSecondary}
                                style={inputStyle}
                            />
                            {canWithdraw ? (
                                <>
                                    <AppText
                                        label="Payout hint (MoMo / bank)"
                                        fontSize={11}
                                        color={colors.textSecondary}
                                    />
                                    <TextInput
                                        value={payoutHint}
                                        onChangeText={setPayoutHint}
                                        placeholder="Optional"
                                        placeholderTextColor={colors.textSecondary}
                                        style={inputStyle}
                                    />
                                </>
                            ) : null}
                            <View style={styles.actionRow}>
                                {canToFloat ? (
                                    <TouchableOpacity
                                        style={[
                                            styles.primaryBtn,
                                            styles.flexBtn,
                                            {
                                                backgroundColor: FLOAT.accent,
                                                opacity: busy || availableCommission <= 0 ? 0.5 : 1,
                                            },
                                        ]}
                                        disabled={busy || availableCommission <= 0}
                                        onPress={() => void submitToFloat()}
                                    >
                                        <AppText label="Add to float" color="#fff" variant={1} fontSize={13} />
                                    </TouchableOpacity>
                                ) : null}
                                {canWithdraw ? (
                                    <TouchableOpacity
                                        style={[
                                            styles.outlineBtn,
                                            styles.flexBtn,
                                            {
                                                borderColor: COMMISSION.accent,
                                                opacity: busy || availableCommission <= 0 ? 0.5 : 1,
                                            },
                                        ]}
                                        disabled={busy || availableCommission <= 0}
                                        onPress={() => void submitWithdraw()}
                                    >
                                        <AppText
                                            label="Withdraw"
                                            color={COMMISSION.accent}
                                            variant={1}
                                            fontSize={13}
                                        />
                                    </TouchableOpacity>
                                ) : null}
                            </View>
                            <TouchableOpacity
                                disabled={availableCommission <= 0}
                                onPress={() => setCommissionAmount(money(availableCommission))}
                                style={{ marginTop: 8 }}
                            >
                                <AppText
                                    label="Use available"
                                    fontSize={12}
                                    variant={1}
                                    color={availableCommission > 0 ? COMMISSION.accent : colors.textSecondary}
                                />
                            </TouchableOpacity>
                        </SectionShell>
                    ) : null}

                    <SectionShell
                        icon="history"
                        soft={LEDGER.soft}
                        accent={LEDGER.accent}
                        title="Activity"
                        subtitle="Earnings, deposits, withdrawals, and ledger"
                    >
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.tabsRow}
                        >
                            {historyTabs.map((tab) => {
                                const on = historyTab === tab.key;
                                return (
                                    <TouchableOpacity
                                        key={tab.key}
                                        onPress={() => setHistoryTab(tab.key)}
                                        style={[
                                            styles.tabChip,
                                            {
                                                backgroundColor: on ? config.THEME_COLOR : colors.surface,
                                                borderColor: on ? config.THEME_COLOR : colors.border,
                                            },
                                        ]}
                                    >
                                        <Lucide
                                            name={tab.icon}
                                            size={13}
                                            color={on ? '#fff' : colors.textSecondary}
                                        />
                                        <AppText
                                            label={tab.label}
                                            fontSize={12}
                                            variant={1}
                                            color={on ? '#fff' : colors.text}
                                            style={{ marginLeft: 5 }}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>

                        {historyTab === 'earnings' ? (
                            earnings.items.length === 0 ? (
                                <EmptyBlock icon="coins" label="No earnings yet." colors={colors} />
                            ) : (
                                <>
                                    {earnings.items.map((tx) => (
                                        <View
                                            key={tx.id}
                                            style={[styles.listRow, { borderBottomColor: colors.border }]}
                                        >
                                            <View style={{ flex: 1 }}>
                                                <AppText
                                                    label={formatVasServiceLabel(tx.service_code)}
                                                    fontSize={13}
                                                    variant={1}
                                                    color={colors.text}
                                                />
                                                <AppText
                                                    label={formatWhen(tx.created_at)}
                                                    fontSize={11}
                                                    color={colors.textSecondary}
                                                />
                                            </View>
                                            <AppText
                                                label={`GHS ${money(tx.commission_amount)}`}
                                                fontSize={13}
                                                variant={1}
                                                color={COMMISSION.ink}
                                            />
                                        </View>
                                    ))}
                                    <ListFooter
                                        count={earnings.items.length}
                                        total={earnings.total}
                                        loadingMore={earnings.loadingMore}
                                        onMore={loadMoreActive}
                                        colors={colors}
                                    />
                                </>
                            )
                        ) : null}

                        {historyTab === 'withdrawals' ? (
                            withdrawals.items.length === 0 ? (
                                <EmptyBlock
                                    icon="banknote"
                                    label="No withdrawal requests."
                                    colors={colors}
                                />
                            ) : (
                                <>
                                    {withdrawals.items.map((w) => (
                                        <View
                                            key={w.id}
                                            style={[styles.listRow, { borderBottomColor: colors.border }]}
                                        >
                                            <View style={{ flex: 1 }}>
                                                <AppText
                                                    label={`GHS ${money(w.amount)}`}
                                                    fontSize={13}
                                                    variant={1}
                                                    color={colors.text}
                                                />
                                                <AppText
                                                    label={formatWhen(w.created_at)}
                                                    fontSize={11}
                                                    color={colors.textSecondary}
                                                />
                                            </View>
                                            <VasStatusPill status={w.status} />
                                        </View>
                                    ))}
                                    <ListFooter
                                        count={withdrawals.items.length}
                                        total={withdrawals.total}
                                        loadingMore={withdrawals.loadingMore}
                                        onMore={loadMoreActive}
                                        colors={colors}
                                    />
                                </>
                            )
                        ) : null}

                        {historyTab === 'deposits' ? (
                            deposits.items.length === 0 ? (
                                <EmptyBlock
                                    icon="arrow-down-to-line"
                                    label="No deposit requests."
                                    colors={colors}
                                />
                            ) : (
                                <>
                                    {deposits.items.map((d) => (
                                        <View
                                            key={d.id}
                                            style={[styles.listRow, { borderBottomColor: colors.border }]}
                                        >
                                            <View style={{ flex: 1 }}>
                                                <AppText
                                                    label={`GHS ${money(d.amount)}`}
                                                    fontSize={13}
                                                    variant={1}
                                                    color={colors.text}
                                                />
                                                <AppText
                                                    label={formatWhen(d.created_at)}
                                                    fontSize={11}
                                                    color={colors.textSecondary}
                                                />
                                            </View>
                                            <VasStatusPill status={d.status} />
                                        </View>
                                    ))}
                                    <ListFooter
                                        count={deposits.items.length}
                                        total={deposits.total}
                                        loadingMore={deposits.loadingMore}
                                        onMore={loadMoreActive}
                                        colors={colors}
                                    />
                                </>
                            )
                        ) : null}

                        {historyTab === 'ledger' ? (
                            ledger.items.length === 0 ? (
                                <EmptyBlock icon="list" label="No ledger entries." colors={colors} />
                            ) : (
                                <>
                                    {ledger.items.map((e) => {
                                        const amt = Number(e.amount);
                                        const credit = amt >= 0;
                                        return (
                                            <View
                                                key={e.id}
                                                style={[styles.listRow, { borderBottomColor: colors.border }]}
                                            >
                                                <View style={{ flex: 1 }}>
                                                    <AppText
                                                        label={formatVasLedgerType(e.entry_type)}
                                                        fontSize={13}
                                                        variant={1}
                                                        color={colors.text}
                                                    />
                                                    <AppText
                                                        label={formatWhen(e.created_at)}
                                                        fontSize={11}
                                                        color={colors.textSecondary}
                                                    />
                                                </View>
                                                <AppText
                                                    label={`${credit ? '+' : ''}${money(amt)}`}
                                                    fontSize={13}
                                                    variant={1}
                                                    color={credit ? FLOAT.accent : '#B91C1C'}
                                                />
                                            </View>
                                        );
                                    })}
                                    <ListFooter
                                        count={ledger.items.length}
                                        total={ledger.total}
                                        loadingMore={ledger.loadingMore}
                                        onMore={loadMoreActive}
                                        colors={colors}
                                    />
                                </>
                            )
                        ) : null}
                    </SectionShell>

                    <TouchableOpacity
                        style={[styles.outlineBtn, { borderColor: colors.border, marginBottom: 24 }]}
                        onPress={() => navigation.navigate('VasTransactions')}
                    >
                        <Lucide name="list" size={16} color={colors.text} />
                        <AppText
                            label="  All VAS transactions"
                            fontSize={13}
                            variant={1}
                            color={colors.text}
                        />
                    </TouchableOpacity>
                </ScrollView>
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    pad: { padding: 16, paddingBottom: 40, gap: 12 },
    hero: {
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    heroBar: { height: 4 },
    heroBody: { padding: 14 },
    heroTop: { flexDirection: 'row', alignItems: 'flex-start' },
    heroEyebrow: { letterSpacing: 0.6, marginBottom: 6 },
    heroIcon: {
        width: 44,
        height: 44,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
    statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
    statChip: {
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 4,
        backgroundColor: 'transparent',
    },
    section: {
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        padding: 14,
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        marginBottom: 12,
    },
    sectionIcon: {
        width: 34,
        height: 34,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    input: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 14,
        marginTop: 4,
        marginBottom: 10,
    },
    primaryBtn: {
        borderRadius: 12,
        paddingVertical: 12,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 4,
    },
    outlineBtn: {
        borderRadius: 12,
        paddingVertical: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        marginTop: 4,
    },
    actionRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
    flexBtn: { flex: 1 },
    tabsRow: { gap: 8, paddingBottom: 4, marginBottom: 4 },
    tabChip: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
    },
    listRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 11,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    listFooter: { paddingTop: 12, alignItems: 'center' },
    loadMoreBtn: {
        marginTop: 8,
        paddingHorizontal: 16,
        paddingVertical: 9,
        borderRadius: 10,
        borderWidth: StyleSheet.hairlineWidth,
    },
    empty: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 28,
        gap: 10,
    },
    emptyIcon: {
        width: 44,
        height: 44,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
