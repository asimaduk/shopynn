import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, RefreshControl, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Lucide } from '@react-native-vector-icons/lucide';
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import useTheme from '../../hooks/useTheme';
import useSecureScreen from '../../hooks/useSecureScreen';
import config from '../../config';
import styles from './styles';
import { tenants } from '../../services/api';
import { formatCurrency } from '../../utils/format';
import { getMomoNetworkIcon } from '../../utils/momoNetworks';
import AppAlert from '../../utils/appAlert';
import AppAlertHost from '../../components/AppAlertHost';

const formatAmount = (amount) => formatCurrency(amount);

const fmtDateTime = (raw) => {
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw);
    return d.toLocaleString('en-GH', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
};

const formatPayoutSnapshot = (snapshot) => {
    if (!snapshot) return '—';
    const method = String(snapshot.payout_method || '').toLowerCase();
    if (method === 'momo') {
        return `${String(snapshot.momo_network || '').toUpperCase()} MoMo · ${snapshot.momo_number || '—'}`;
    }
    if (method === 'bank') {
        return `${snapshot.bank_name || 'Bank'} · ${snapshot.bank_account_number || '—'}`;
    }
    return '—';
};

const statusMeta = (status) => {
    const s = String(status || '').toLowerCase();
    if (s === 'paid') return { label: 'Paid', bg: '#dcfce7', color: '#16a34a' };
    if (s === 'processing' || s === 'pending') return { label: 'Processing', bg: '#fef3c7', color: '#d97706' };
    if (s === 'requested') return { label: 'Awaiting review', bg: '#e0e7ff', color: '#4338ca' };
    if (s === 'failed' || s === 'rejected') return { label: s === 'failed' ? 'Failed' : 'Rejected', bg: '#fee2e2', color: '#dc2626' };
    return { label: status || '—', bg: '#f3f4f6', color: '#6b7280' };
};

function MethodChip({ label, active, onPress, colors, iconSource }) {
    return (
        <TouchableOpacity
            activeOpacity={0.7}
            onPress={onPress}
            style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: active ? config.THEME_COLOR : colors.border,
                backgroundColor: active ? colors.primaryShade : colors.surface,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
            }}>
            {iconSource ? (
                <Image source={iconSource} style={{ width: 18, height: 18 }} resizeMode="contain" />
            ) : null}
            <AppText label={label} fontSize={12} color={active ? config.THEME_COLOR : colors.text} fontFamily={active ? 'FiraSans-SemiBold' : undefined} />
        </TouchableOpacity>
    );
}

const OrderSettlements = ({ navigation }) => {
    useSecureScreen();
    const { colors } = useTheme();
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [summary, setSummary] = useState(null);
    const [rows, setRows] = useState([]);
    const [profile, setProfile] = useState(null);
    const [ghBanks, setGhBanks] = useState([]);
    const [payoutMethod, setPayoutMethod] = useState('momo');
    const [momoNetwork, setMomoNetwork] = useState('mtn');
    const [momoNumber, setMomoNumber] = useState('');
    const [paystackBankCode, setPaystackBankCode] = useState('');
    const [bankName, setBankName] = useState('');
    const [bankAccountNumber, setBankAccountNumber] = useState('');
    const [bankAccountName, setBankAccountName] = useState('');
    const [accountHolderName, setAccountHolderName] = useState('');
    const [withdrawAmount, setWithdrawAmount] = useState('');
    const [withdrawNote, setWithdrawNote] = useState('');
    const [showBankPicker, setShowBankPicker] = useState(false);
    const [bankSearch, setBankSearch] = useState('');
    const [editingPayout, setEditingPayout] = useState(false);
    const [resolvingAccount, setResolvingAccount] = useState(false);
    const [resolveHint, setResolveHint] = useState('');

    const filteredBanks = useMemo(() => {
        const q = bankSearch.trim().toLowerCase();
        if (!q) return ghBanks;
        return ghBanks.filter((b) => String(b.name || '').toLowerCase().includes(q));
    }, [ghBanks, bankSearch]);

    const applyProfile = (data, { openEditorIfEmpty = false } = {}) => {
        setProfile(data || null);
        if (!data) {
            if (openEditorIfEmpty) setEditingPayout(true);
            return;
        }
        setPayoutMethod(String(data.payout_method || 'momo').toLowerCase());
        setMomoNetwork(String(data.momo_network || 'mtn').toLowerCase());
        setMomoNumber(String(data.momo_number || '').replace(/\D/g, '').slice(0, 10));
        setPaystackBankCode(String(data.paystack_bank_code || ''));
        setBankName(String(data.bank_name || ''));
        setBankAccountNumber(String(data.bank_account_number || ''));
        setBankAccountName(String(data.bank_account_name || ''));
        setAccountHolderName(String(data.account_holder_name || ''));
        setResolveHint('');
        if (openEditorIfEmpty) setEditingPayout(false);
    };

    const load = useCallback(async () => {
        try {
            const [summaryData, listData, profileData, banksData] = await Promise.all([
                tenants.mySettlementSummary(),
                tenants.mySettlements(),
                tenants.myPayoutProfile().catch(() => null),
                tenants.payoutBanks({ type: 'ghipss' }).catch(() => []),
            ]);
            setSummary(summaryData || null);
            setRows(Array.isArray(listData) ? listData : []);
            setGhBanks(Array.isArray(banksData) ? banksData : []);
            applyProfile(profileData, { openEditorIfEmpty: true });
        } catch (_) {
            setSummary(null);
            setRows([]);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            setLoading(true);
            load();
            return undefined;
        }, [load]),
    );

    useEffect(() => {
        if (!editingPayout || payoutMethod !== 'bank') return;
        const digits = String(bankAccountNumber || '').replace(/\D/g, '');
        if (!paystackBankCode || digits.length < 10) {
            setResolveHint('');
            return undefined;
        }
        let cancelled = false;
        const timer = setTimeout(async () => {
            setResolvingAccount(true);
            try {
                const resolved = await tenants.resolvePayoutAccount({
                    account_number: digits,
                    bank_code: paystackBankCode,
                });
                if (cancelled) return;
                const name = String(resolved?.account_name || '').trim();
                if (!name) {
                    setResolveHint('Could not look up this account name.');
                    return;
                }
                setBankAccountName(name);
                setAccountHolderName((prev) => (String(prev || '').trim() ? prev : name));
                setResolveHint(
                    resolved?.stub
                        ? 'Demo name (Paystack not configured).'
                        : 'Account name verified.',
                );
            } catch (error) {
                if (cancelled) return;
                setResolveHint(
                    error?.response?.data?.message ||
                        error?.message ||
                        'Could not look up this account name.',
                );
            } finally {
                if (!cancelled) setResolvingAccount(false);
            }
        }, 550);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [editingPayout, payoutMethod, paystackBankCode, bankAccountNumber]);

    const onRefresh = () => {
        setRefreshing(true);
        load();
    };

    const inputStyle = {
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        color: colors.text,
        marginBottom: 8,
    };

    const onSaveProfile = async () => {
        setBusy(true);
        try {
            const momoDigits = String(momoNumber || '').replace(/\D/g, '').slice(0, 10);
            const saved = await tenants.updateMyPayoutProfile({
                payout_method: payoutMethod,
                momo_network: payoutMethod === 'momo' ? momoNetwork : undefined,
                momo_number: payoutMethod === 'momo' ? momoDigits : undefined,
                bank_name: payoutMethod === 'bank' ? bankName : undefined,
                paystack_bank_code: payoutMethod === 'bank' ? paystackBankCode : undefined,
                bank_account_number: payoutMethod === 'bank' ? String(bankAccountNumber || '').replace(/\D/g, '') : undefined,
                bank_account_name: payoutMethod === 'bank' ? bankAccountName : undefined,
                account_holder_name: accountHolderName,
            });
            applyProfile(saved);
            setEditingPayout(false);
            AppAlert.alert('Saved', 'Payout details updated.');
        } catch (error) {
            AppAlert.alert(
                'Could not save',
                error?.response?.data?.message || error?.response?.data?.error || 'Try again.',
            );
        } finally {
            setBusy(false);
        }
    };

    const onCancelEditPayout = () => {
        applyProfile(profile);
        setEditingPayout(false);
    };

    const momoNetworkLabel = (net) => {
        const n = String(net || '').toLowerCase();
        if (n === 'vodafone' || n === 'telecel' || n === 'vod') return 'Telecel';
        if (n === 'airteltigo' || n === 'tgo' || n === 'at') return 'AirtelTigo';
        return 'MTN';
    };

    const onRequestWithdrawal = () => {
        const parsed = Number(withdrawAmount);
        if (!Number.isFinite(parsed) || parsed <= 0) {
            AppAlert.alert('Invalid amount', 'Enter a valid withdrawal amount.');
            return;
        }
        AppAlert.alert('Request withdrawal', `Request ${formatAmount(parsed)} from your available balance?`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Request',
                onPress: async () => {
                    setBusy(true);
                    try {
                        const result = await tenants.requestWithdrawal({
                            amount: parsed,
                            note: withdrawNote.trim() || undefined,
                        });
                        setWithdrawAmount('');
                        setWithdrawNote('');
                        await load();
                        const status = String(result?.status || '').toLowerCase();
                        if (status === 'paid') {
                            AppAlert.alert('Withdrawal sent', 'Paystack completed your payout.');
                        } else if (status === 'failed') {
                            AppAlert.alert(
                                'Withdrawal failed',
                                result?.rejection_reason || 'Paystack could not complete this payout.',
                            );
                        } else if (status === 'requested') {
                            AppAlert.alert(
                                'Withdrawal requested',
                                'Shopynn ops will review and pay out to your saved account.',
                            );
                        } else {
                            AppAlert.alert('Withdrawal submitted', 'Your request is being processed.');
                        }
                    } catch (error) {
                        AppAlert.alert(
                            'Could not request withdrawal',
                            error?.response?.data?.message || error?.response?.data?.error || 'Try again.',
                        );
                    } finally {
                        setBusy(false);
                    }
                },
            },
        ]);
    };

    const onRetryWithdrawal = (row) => {
        AppAlert.alert('Re-queue withdrawal', `Re-queue ${formatAmount(row.amount)} for ops review?`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Re-queue',
                onPress: async () => {
                    setBusy(true);
                    try {
                        await tenants.retryWithdrawal(row.id);
                        await load();
                        AppAlert.alert(
                            'Re-queued',
                            'Your withdrawal is waiting for Shopynn ops review again.',
                        );
                    } catch (error) {
                        AppAlert.alert(
                            'Could not re-queue',
                            error?.response?.data?.message || error?.response?.data?.error || 'Try again.',
                        );
                    } finally {
                        setBusy(false);
                    }
                },
            },
        ]);
    };

    const localStyles = StyleSheet.create({
        headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        headerBtn: {
            height: 34,
            width: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
        },
        summaryRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            paddingHorizontal: 15,
            marginTop: 10,
            marginBottom: 12,
        },
        summaryChip: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 999,
            borderWidth: StyleSheet.hairlineWidth,
            maxWidth: '100%',
        },
        section: {
            marginHorizontal: 16,
            marginBottom: 12,
            padding: 14,
            borderRadius: 12,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
            backgroundColor: colors.surface,
        },
        historyCard: {
            marginHorizontal: 16,
            marginBottom: 10,
            padding: 14,
            borderRadius: 12,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
            backgroundColor: colors.surface,
        },
        emptyWrap: {
            marginHorizontal: 16,
            paddingVertical: 36,
            alignItems: 'center',
            borderRadius: 12,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
            backgroundColor: colors.surface,
        },
        emptyIcon: {
            width: 56,
            height: 56,
            borderRadius: 28,
            alignItems: 'center',
            justifyContent: 'center',
        },
    });

    const statTiles = [
        {
            key: 'digital',
            label: 'Collected',
            value: formatAmount(summary?.digital_collected),
            valueColor: colors.text,
            icon: 'wallet',
            iconColor: config.THEME_COLOR,
        },
        {
            key: 'paid',
            label: 'Paid out',
            value: formatAmount(summary?.settled_paid),
            valueColor: '#16a34a',
            icon: 'circle-check',
            iconColor: '#16a34a',
        },
        {
            key: 'pending',
            label: 'Pending',
            value: formatAmount(summary?.pending_settlements),
            valueColor: '#d97706',
            icon: 'clock',
            iconColor: '#d97706',
        },
        {
            key: 'available',
            label: 'Available',
            value: formatAmount(summary?.available_balance),
            valueColor: '#2563eb',
            icon: 'landmark',
            iconColor: '#2563eb',
        },
    ];

    if (loading && !summary) {
        return (
            <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
                <ScreenHeader onPress={() => navigation.goBack()} label="Order settlements" />
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                    <ActivityIndicator size="large" color={config.THEME_COLOR} />
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
            <ScreenHeader onPress={() => navigation.goBack()} label="Order settlements">
                <View style={localStyles.headerActions}>
                    <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => navigation.navigate('OrderPayments')}
                        style={[localStyles.headerBtn, { backgroundColor: colors.surface }]}>
                        <Lucide name="banknote" color={config.THEME_COLOR} size={18} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={onRefresh}
                        disabled={refreshing}
                        style={[localStyles.headerBtn, { backgroundColor: colors.surface }, refreshing && { opacity: 0.5 }]}>
                        {refreshing ? (
                            <ActivityIndicator size="small" color={config.THEME_COLOR} />
                        ) : (
                            <Lucide name="refresh-cw" color={config.THEME_COLOR} size={18} />
                        )}
                    </TouchableOpacity>
                </View>
            </ScreenHeader>

            <ScrollView
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[config.THEME_COLOR]} tintColor={config.THEME_COLOR} />
                }
                contentContainerStyle={{ paddingBottom: 28 }}>
                <View style={localStyles.summaryRow}>
                    {statTiles.map((tile) => (
                        <View
                            key={tile.key}
                            style={[localStyles.summaryChip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                            <Lucide name={tile.icon} size={14} color={tile.iconColor} />
                            <AppText label={tile.label} fontSize={12} color={colors.textTertiary} style={{ marginLeft: 6 }} />
                            <AppText
                                label={tile.value}
                                variant={1}
                                fontSize={13}
                                color={tile.valueColor}
                                style={{ marginLeft: 6 }}
                                numberOfLines={1}
                            />
                        </View>
                    ))}
                </View>

                <View style={localStyles.section}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <AppText label="Payout details" variant={1} fontSize={16} color={colors.text} style={{ flex: 1 }} />
                        {profile && !editingPayout ? (
                            <TouchableOpacity
                                activeOpacity={0.7}
                                onPress={() => setEditingPayout(true)}
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 6,
                                    paddingHorizontal: 10,
                                    paddingVertical: 6,
                                    borderRadius: 8,
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                }}>
                                <Lucide name="pencil" size={14} color={colors.text} />
                                <AppText label="Edit" fontSize={12} color={colors.text} fontFamily="FiraSans-SemiBold" />
                            </TouchableOpacity>
                        ) : null}
                    </View>
                    <AppText
                        label="Withdrawal requests are reviewed by Shopynn ops before funds are sent to your saved account."
                        fontSize={12}
                        color={colors.textSecondary}
                        style={{ marginTop: 4, marginBottom: 12 }}
                    />

                    {profile && !editingPayout ? (
                        <View
                            style={{
                                borderWidth: 1,
                                borderColor: colors.border,
                                borderRadius: 10,
                                padding: 12,
                                backgroundColor: colors.surfaceSecondary || colors.background,
                                gap: 8,
                            }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                                <AppText label="Method" fontSize={12} color={colors.textTertiary} />
                                <AppText
                                    label={String(profile.payout_method || '').toLowerCase() === 'bank' ? 'Bank transfer' : 'Mobile money'}
                                    fontSize={13}
                                    color={colors.text}
                                    fontFamily="FiraSans-SemiBold"
                                />
                            </View>
                            {profile.account_holder_name ? (
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                                    <AppText label="Account holder" fontSize={12} color={colors.textTertiary} />
                                    <AppText
                                        label={profile.account_holder_name}
                                        fontSize={13}
                                        color={colors.text}
                                        numberOfLines={1}
                                        style={{ flex: 1, textAlign: 'right' }}
                                    />
                                </View>
                            ) : null}
                            {String(profile.payout_method || '').toLowerCase() === 'bank' ? (
                                <>
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                                        <AppText label="Bank" fontSize={12} color={colors.textTertiary} />
                                        <AppText
                                            label={profile.bank_name || '—'}
                                            fontSize={13}
                                            color={colors.text}
                                            numberOfLines={1}
                                            style={{ flex: 1, textAlign: 'right' }}
                                        />
                                    </View>
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                                        <AppText label="Account number" fontSize={12} color={colors.textTertiary} />
                                        <AppText label={profile.bank_account_number || '—'} fontSize={13} color={colors.text} />
                                    </View>
                                    {profile.bank_account_name ? (
                                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                                            <AppText label="Account name" fontSize={12} color={colors.textTertiary} />
                                            <AppText
                                                label={profile.bank_account_name}
                                                fontSize={13}
                                                color={colors.text}
                                                numberOfLines={1}
                                                style={{ flex: 1, textAlign: 'right' }}
                                            />
                                        </View>
                                    ) : null}
                                </>
                            ) : (
                                <>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                        <AppText label="Network" fontSize={12} color={colors.textTertiary} />
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                            <Image
                                                source={getMomoNetworkIcon(profile.momo_network)}
                                                style={{ width: 18, height: 18 }}
                                                resizeMode="contain"
                                            />
                                            <AppText label={momoNetworkLabel(profile.momo_network)} fontSize={13} color={colors.text} />
                                        </View>
                                    </View>
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                                        <AppText label="MoMo number" fontSize={12} color={colors.textTertiary} />
                                        <AppText label={profile.momo_number || '—'} fontSize={13} color={colors.text} />
                                    </View>
                                </>
                            )}
                        </View>
                    ) : (
                        <>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                                <MethodChip label="Mobile money" active={payoutMethod === 'momo'} onPress={() => setPayoutMethod('momo')} colors={colors} />
                                <MethodChip label="Bank transfer" active={payoutMethod === 'bank'} onPress={() => setPayoutMethod('bank')} colors={colors} />
                            </View>
                            <AppText label="Account holder" fontSize={12} color={colors.textTertiary} style={{ marginBottom: 6 }} />
                            <TextInput
                                value={accountHolderName}
                                onChangeText={setAccountHolderName}
                                placeholder="Full name on the account"
                                placeholderTextColor={colors.textTertiary}
                                autoCapitalize="words"
                                style={inputStyle}
                            />
                            {payoutMethod === 'momo' ? (
                                <>
                                    <AppText label="Network" fontSize={12} color={colors.textTertiary} style={{ marginBottom: 6 }} />
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                                        {['mtn', 'vodafone', 'airteltigo'].map((net) => (
                                            <MethodChip
                                                key={net}
                                                label={net === 'vodafone' ? 'Telecel' : net === 'airteltigo' ? 'AT' : 'MTN'}
                                                active={momoNetwork === net}
                                                onPress={() => setMomoNetwork(net)}
                                                colors={colors}
                                                iconSource={getMomoNetworkIcon(net)}
                                            />
                                        ))}
                                    </View>
                                    <AppText label="MoMo number" fontSize={12} color={colors.textTertiary} style={{ marginBottom: 6 }} />
                                    <TextInput
                                        value={momoNumber}
                                        onChangeText={(val) => setMomoNumber(String(val || '').replace(/\D/g, '').slice(0, 10))}
                                        placeholder="e.g. 0241234567"
                                        keyboardType="number-pad"
                                        placeholderTextColor={colors.textTertiary}
                                        style={inputStyle}
                                        maxLength={10}
                                    />
                                </>
                            ) : (
                                <>
                                    <TouchableOpacity
                                        activeOpacity={0.7}
                                        onPress={() => {
                                            setBankSearch('');
                                            setShowBankPicker(true);
                                        }}
                                        style={{
                                            borderWidth: 1,
                                            borderColor: colors.border,
                                            borderRadius: 10,
                                            paddingHorizontal: 12,
                                            paddingVertical: 12,
                                            marginBottom: 8,
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                        }}>
                                        <AppText
                                            label={bankName || 'Select bank'}
                                            fontSize={14}
                                            color={bankName ? colors.text : colors.textTertiary}
                                            numberOfLines={1}
                                            style={{ flex: 1, marginRight: 8 }}
                                        />
                                        <Lucide name="chevron-down" size={18} color={colors.textTertiary} />
                                    </TouchableOpacity>
                                    <View style={{ position: 'relative' }}>
                                        <TextInput
                                            value={bankAccountNumber}
                                            onChangeText={(val) => {
                                                setBankAccountNumber(String(val || '').replace(/\D/g, ''));
                                                setResolveHint('');
                                            }}
                                            placeholder="Account number"
                                            keyboardType="number-pad"
                                            placeholderTextColor={colors.textTertiary}
                                            style={inputStyle}
                                        />
                                        {resolvingAccount ? (
                                            <ActivityIndicator
                                                size="small"
                                                color={config.THEME_COLOR}
                                                style={{ position: 'absolute', right: 12, top: 12 }}
                                            />
                                        ) : null}
                                    </View>
                                    <TextInput
                                        value={bankAccountName}
                                        onChangeText={setBankAccountName}
                                        placeholder="Account name"
                                        placeholderTextColor={colors.textTertiary}
                                        style={inputStyle}
                                    />
                                    <AppText
                                        label={
                                            resolveHint ||
                                            (paystackBankCode
                                                ? 'Name fills automatically after the account number.'
                                                : 'Select a bank, then enter the account number to look up the name.')
                                        }
                                        fontSize={11}
                                        color={
                                            /verified|Demo name/i.test(resolveHint)
                                                ? '#16a34a'
                                                : resolveHint
                                                  ? '#d97706'
                                                  : colors.textTertiary
                                        }
                                        style={{ marginTop: -4, marginBottom: 10 }}
                                    />
                                </>
                            )}
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                                {profile ? (
                                    <TouchableOpacity
                                        activeOpacity={0.7}
                                        disabled={busy}
                                        onPress={onCancelEditPayout}
                                        style={{
                                            flex: 1,
                                            borderWidth: 1,
                                            borderColor: colors.border,
                                            borderRadius: 999,
                                            paddingVertical: 12,
                                            alignItems: 'center',
                                            opacity: busy ? 0.6 : 1,
                                        }}>
                                        <AppText label="Cancel" color={colors.text} fontFamily="FiraSans-SemiBold" />
                                    </TouchableOpacity>
                                ) : null}
                                <TouchableOpacity
                                    activeOpacity={0.7}
                                    disabled={busy}
                                    onPress={onSaveProfile}
                                    style={{
                                        flex: 1,
                                        backgroundColor: config.THEME_COLOR,
                                        borderRadius: 999,
                                        paddingVertical: 12,
                                        alignItems: 'center',
                                        opacity: busy ? 0.6 : 1,
                                    }}>
                                    <AppText label="Save payout details" color="#fff" fontFamily="FiraSans-SemiBold" />
                                </TouchableOpacity>
                            </View>
                        </>
                    )}
                </View>

                <View style={localStyles.section}>
                    <AppText label="Withdraw funds" variant={1} fontSize={16} color={colors.text} />
                    <AppText
                        label={`Available: ${formatAmount(summary?.available_balance)}. Requests are capped and reviewed by ops before payout.`}
                        fontSize={12}
                        color={colors.textSecondary}
                        style={{ marginTop: 4, marginBottom: 12 }}
                    />
                    <TextInput
                        value={withdrawAmount}
                        onChangeText={(val) => {
                            const cleaned = String(val || '').replace(/[^0-9.]/g, '');
                            const parts = cleaned.split('.');
                            const next =
                                parts.length <= 1
                                    ? cleaned
                                    : `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
                            setWithdrawAmount(next);
                        }}
                        placeholder="Amount (GH₵)"
                        keyboardType="decimal-pad"
                        placeholderTextColor={colors.textTertiary}
                        style={inputStyle}
                    />
                    <TextInput value={withdrawNote} onChangeText={setWithdrawNote} placeholder="Note (optional)" placeholderTextColor={colors.textTertiary} style={inputStyle} />
                    <TouchableOpacity
                        activeOpacity={0.7}
                        disabled={busy || !profile}
                        onPress={onRequestWithdrawal}
                        style={{
                            borderWidth: 1,
                            borderColor: colors.border,
                            borderRadius: 999,
                            paddingVertical: 12,
                            alignItems: 'center',
                            opacity: busy || !profile ? 0.6 : 1,
                        }}>
                        <AppText label="Withdraw funds" color={colors.text} fontFamily="FiraSans-SemiBold" />
                    </TouchableOpacity>
                </View>

                <View style={{ marginHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <AppText label="Withdrawal history" variant={1} fontSize={16} color={colors.text} />
                    <AppText label={`${rows.length}`} fontSize={12} color={colors.textTertiary} />
                </View>

                {rows.length === 0 ? (
                    <View style={localStyles.emptyWrap}>
                        <View style={[localStyles.emptyIcon, { backgroundColor: colors.surfaceSecondary || colors.background }]}>
                            <Lucide name="landmark" size={28} color={colors.textTertiary} />
                        </View>
                        <AppText label="No withdrawals yet" variant={1} fontSize={15} color={colors.text} style={{ marginTop: 12 }} />
                        <AppText
                            label="Requested payouts will show up here"
                            fontSize={13}
                            color={colors.textTertiary}
                            style={{ marginTop: 4, textAlign: 'center' }}
                        />
                    </View>
                ) : (
                    rows.map((row) => {
                        const badge = statusMeta(row.status);
                        return (
                            <View key={row.id} style={localStyles.historyCard}>
                                <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                                    <View style={{ flex: 1, minWidth: 0 }}>
                                        <AppText label={formatAmount(row.amount)} variant={1} fontSize={16} color={colors.text} />
                                        <AppText label={fmtDateTime(row.created_at)} fontSize={12} color={colors.textSecondary} style={{ marginTop: 4 }} />
                                        {row.payout_snapshot ? (
                                            <AppText
                                                label={`To: ${formatPayoutSnapshot(row.payout_snapshot)}`}
                                                fontSize={11}
                                                color={colors.textTertiary}
                                                style={{ marginTop: 2 }}
                                                numberOfLines={2}
                                            />
                                        ) : null}
                                        {row.rejection_reason ? (
                                            <AppText label={row.rejection_reason} fontSize={11} color="#dc2626" style={{ marginTop: 2 }} />
                                        ) : null}
                                        {row.paystack_transfer_reference ? (
                                            <AppText
                                                label={`Ref: ${row.paystack_transfer_reference}`}
                                                fontSize={11}
                                                color={colors.textTertiary}
                                                style={{ marginTop: 2 }}
                                                numberOfLines={1}
                                            />
                                        ) : null}
                                    </View>
                                    <View style={{ alignItems: 'flex-end', gap: 6 }}>
                                        <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: badge.bg }}>
                                            <AppText label={badge.label} fontSize={11} color={badge.color} fontFamily="FiraSans-SemiBold" />
                                        </View>
                                        {String(row.status || '').toLowerCase() === 'failed' && row.source === 'merchant' ? (
                                            <TouchableOpacity
                                                activeOpacity={0.7}
                                                disabled={busy}
                                                onPress={() => onRetryWithdrawal(row)}
                                                style={{
                                                    borderWidth: StyleSheet.hairlineWidth,
                                                    borderColor: colors.border,
                                                    borderRadius: 8,
                                                    paddingHorizontal: 10,
                                                    paddingVertical: 6,
                                                }}>
                                                <AppText label="Re-queue" fontSize={11} color={colors.text} />
                                            </TouchableOpacity>
                                        ) : null}
                                    </View>
                                </View>
                            </View>
                        );
                    })
                )}
            </ScrollView>

            <Modal visible={showBankPicker} animationType="slide" onRequestClose={() => setShowBankPicker(false)}>
                {/* Modal hosts its own window — needs a SafeAreaProvider or top inset is 0 on notch devices */}
                <SafeAreaProvider>
                    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
                            <AppText label="Select bank" variant={1} fontSize={17} color={colors.text} style={{ flex: 1 }} />
                            <TouchableOpacity
                                onPress={() => setShowBankPicker(false)}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                accessibilityRole="button"
                                accessibilityLabel="Close"
                            >
                                <Lucide name="x" size={22} color={colors.text} />
                            </TouchableOpacity>
                        </View>
                        <View style={{ padding: 16 }}>
                            <TextInput
                                value={bankSearch}
                                onChangeText={setBankSearch}
                                placeholder="Search banks..."
                                placeholderTextColor={colors.textTertiary}
                                style={inputStyle}
                                autoCorrect={false}
                                autoCapitalize="none"
                                clearButtonMode="while-editing"
                            />
                        </View>
                        <FlatList
                            data={filteredBanks}
                            keyExtractor={(item) => String(item.code)}
                            keyboardShouldPersistTaps="handled"
                            renderItem={({ item }) => (
                                <TouchableOpacity
                                    activeOpacity={0.7}
                                    onPress={() => {
                                        setPaystackBankCode(item.code);
                                        setBankName(item.name);
                                        setBankAccountName('');
                                        setResolveHint('');
                                        setShowBankPicker(false);
                                    }}
                                    style={{
                                        paddingHorizontal: 16,
                                        paddingVertical: 14,
                                        borderBottomWidth: StyleSheet.hairlineWidth,
                                        borderBottomColor: colors.border,
                                        backgroundColor: paystackBankCode === item.code ? colors.primaryShade : colors.background,
                                    }}>
                                    <AppText label={item.name} fontSize={15} color={colors.text} />
                                </TouchableOpacity>
                            )}
                            ListEmptyComponent={
                                <View style={{ padding: 24, alignItems: 'center' }}>
                                    <AppText label="No banks found" color={colors.textTertiary} />
                                </View>
                            }
                        />
                    </SafeAreaView>
                </SafeAreaProvider>
                <AppAlertHost />
            </Modal>
        </SafeAreaView>
    );
};

export default OrderSettlements;
