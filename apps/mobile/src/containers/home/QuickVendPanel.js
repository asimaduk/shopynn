import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Image,
    ScrollView,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Toast from 'react-native-toast-message';
import Clipboard from '@react-native-clipboard/clipboard';
import { Lucide } from '@react-native-vector-icons/lucide';
import AppModal from '../../components/app_modal';
import AppText from '../../components/text';
import VasStatusPill from '../../components/VasStatusPill';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { vas as vasApi, normalizePagedList } from '../../services/api';
import { getPrintAgentPrintUrl, printAgentHeaders, readPrintAgentResponse } from '../../utils/printAgent';
import { normalizeWarehousePrinterType } from '../../utils/warehousePrinter';
import { formatVasServiceLabel, getVasCategoryMeta, getVasServiceBrand } from '../../utils/vasBrands';
import { ghanaPhoneDigitsOnly, normalizeGhanaMomoNumber } from '../../utils/momoNetworks';

function money(n) {
    const v = Number(n);
    return Number.isFinite(v) ? v.toFixed(2) : '0.00';
}

function isValidGhanaMobile(raw) {
    const digits = normalizeGhanaMomoNumber(raw);
    return /^0\d{9}$/.test(digits);
}

function formatTxTime(iso) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    const diffSec = Math.round((Date.now() - d.getTime()) / 1000);
    if (diffSec < 45) return 'Just now';
    if (diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return d.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });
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
        second: '2-digit',
    });
}

function tokenCopyValue(tx) {
    const raw = String(tx?.token || '').replace(/\D/g, '');
    if (raw) return raw;
    return String(tx?.token_formatted || '').replace(/\D/g, '');
}

/**
 * ECG: show meter only (phone lives on Customer).
 * Water: meter (phone) when both exist.
 * Else: phone / account destination.
 */
function formatVasDestination(tx) {
    const dest = String(tx?.destination || '').trim();
    const meter = String(tx?.bundle_code || '').trim();
    const code = String(tx?.service_code || '').toUpperCase();
    if (code === 'ECG' && meter) return meter;
    if (code === 'GHANA_WATER' && meter && dest && meter !== dest) return `${meter} (${dest})`;
    return dest || '—';
}

/** Hubtel inquiry keys like amountDue → Amount Due */
function formatInquiryLabel(label) {
    const raw = String(label || '').trim();
    if (!raw) return '';
    return raw
        .replace(/[_-]+/g, ' ')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/\s+/g, ' ')
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase());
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

export default function QuickVendPanel({
    companyName,
    warehousePrinterType,
    appSettings,
    canDeposit,
    navigation,
}) {
    const { colors } = useTheme();
    const [catalog, setCatalog] = useState(null);
    const [wallet, setWallet] = useState(null);
    const [commissionSummary, setCommissionSummary] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [category, setCategory] = useState('airtime');
    const [serviceCode, setServiceCode] = useState('');
    const [destination, setDestination] = useState('');
    const [inquiryMobile, setInquiryMobile] = useState('');
    const [customerName, setCustomerName] = useState('');
    const [amount, setAmount] = useState('');
    const [bundles, setBundles] = useState([]);
    const [bundle, setBundle] = useState(null);
    const [inquiry, setInquiry] = useState(null);
    const [inquiryConfirmed, setInquiryConfirmed] = useState(false);
    const [selectedOption, setSelectedOption] = useState(null);
    const [sessionId, setSessionId] = useState(null);
    const [minAmount, setMinAmount] = useState(null);
    const [activeTx, setActiveTx] = useState(null);
    const [ecgStatusModalOpen, setEcgStatusModalOpen] = useState(false);
    const [recent, setRecent] = useState([]);
    const [detailTx, setDetailTx] = useState(null);
    const [depositAmount, setDepositAmount] = useState('');
    const [depositNote, setDepositNote] = useState('');
    const [showDeposit, setShowDeposit] = useState(false);
    const [vendConfirm, setVendConfirm] = useState(null);

    const services = useMemo(
        () => (catalog?.services || []).filter((s) => s.category === category),
        [catalog, category]
    );
    const selectedService = useMemo(
        () => (catalog?.services || []).find((s) => s.code === serviceCode),
        [catalog, serviceCode]
    );
    const selectedBrand = useMemo(() => getVasServiceBrand(serviceCode), [serviceCode]);

    const refresh = useCallback(async () => {
        setLoading(true);
        try {
            const [cat, wal, sum, txs] = await Promise.all([
                vasApi.catalog(),
                vasApi.wallet().catch(() => null),
                vasApi.commissionSummary().catch(() => null),
                vasApi.transactions({ limit: 8 }).catch(() => ({ items: [] })),
            ]);
            setCatalog(cat);
            setWallet(wal);
            setCommissionSummary(sum);
            setRecent(normalizePagedList(txs).items);
            const firstCat = cat?.categories?.[0]?.code || 'airtime';
            setCategory((c) => c || firstCat);
            const firstSvc = (cat?.services || []).find((s) => s.category === (category || firstCat));
            if (firstSvc && !serviceCode) setServiceCode(firstSvc.code);
        } catch (err) {
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Could not load Quick Vend',
            });
        } finally {
            setLoading(false);
        }
    }, [category, serviceCode]);

    useEffect(() => {
        void refresh();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (services.length && !services.some((s) => s.code === serviceCode)) {
            setServiceCode(services[0].code);
        }
    }, [services, serviceCode]);

    const resetInquiryState = useCallback(() => {
        setCustomerName('');
        setBundles([]);
        setBundle(null);
        setAmount('');
        setInquiry(null);
        setInquiryConfirmed(false);
        setSelectedOption(null);
        setSessionId(null);
        setMinAmount(null);
    }, []);

    const clearVendInputs = useCallback(() => {
        setDestination('');
        setInquiryMobile('');
        resetInquiryState();
    }, [resetInquiryState]);

    const selectCategory = useCallback(
        (code) => {
            if (code === category) return;
            setCategory(code);
            clearVendInputs();
        },
        [category, clearVendInputs]
    );

    const closeDepositModal = useCallback(() => {
        setShowDeposit(false);
        setDepositAmount('');
        setDepositNote('');
    }, []);

    useEffect(() => {
        resetInquiryState();
        setInquiryMobile('');
    }, [serviceCode, resetInquiryState]);

    useEffect(() => {
        // Changing destination after confirm requires a fresh inquiry.
        if (inquiryConfirmed || inquiry) {
            setInquiry(null);
            setInquiryConfirmed(false);
            setSelectedOption(null);
            setSessionId(null);
            setMinAmount(null);
            setCustomerName('');
            setAmount('');
            setBundle(null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [destination, inquiryMobile]);

    const printVas = async (tx) => {
        const printerType = normalizeWarehousePrinterType(warehousePrinterType);
        if (printerType !== 'thermal' && printerType !== 'any') return;
        try {
            const res = await fetch(getPrintAgentPrintUrl(appSettings), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...printAgentHeaders(appSettings),
                },
                body: JSON.stringify({
                    receipt_type: 'vas',
                    company_name: companyName || 'Shopynn',
                    service_code: tx.service_code,
                    service_label:
                        (catalog?.services || []).find((s) => s.code === tx.service_code)?.label ||
                        tx.service_code,
                    destination: formatVasDestination(tx),
                    customer_name: tx.customer_name,
                    amount: tx.amount,
                    commission_amount: tx.commission_amount,
                    token: tx.token,
                    token_formatted: tx.token_formatted,
                    client_reference: tx.client_reference,
                    status: tx.status,
                    created_at: tx.created_at,
                    copies: Number(appSettings.printCopies) === 2 ? 2 : 1,
                }),
            });
            await readPrintAgentResponse(res);
            Toast.show({ type: 'success', text1: 'Receipt sent to printer' });
        } catch (err) {
            Toast.show({ type: 'error', text1: err?.message || 'Print failed' });
        }
    };

    const requirePhoneDestination = () => {
        if (!selectedService?.destinationIsPhone) return destination.trim();
        const phone = normalizeGhanaMomoNumber(destination);
        if (!isValidGhanaMobile(phone)) {
            Toast.show({
                type: 'error',
                text1: 'Enter a valid 10-digit Ghana mobile (e.g. 024XXXXXXX)',
            });
            return null;
        }
        if (phone !== destination) setDestination(phone);
        return phone;
    };

    const handleInquire = async () => {
        if (!serviceCode || !destination.trim()) {
            Toast.show({ type: 'error', text1: 'Enter destination first' });
            return;
        }
        const dest = requirePhoneDestination();
        if (dest == null) return;
        let mobileForInquire;
        if (selectedService?.inquiryRequiresMobile) {
            const mobile = normalizeGhanaMomoNumber(inquiryMobile);
            if (!isValidGhanaMobile(mobile)) {
                Toast.show({
                    type: 'error',
                    text1: 'Enter a valid 10-digit Ghana mobile (e.g. 024XXXXXXX)',
                });
                return;
            }
            setInquiryMobile(mobile);
            mobileForInquire = mobile;
        }
        setBusy(true);
        setInquiryConfirmed(false);
        try {
            const result = await vasApi.inquire({
                service_code: serviceCode,
                destination: dest,
                ...(mobileForInquire ? { mobile: mobileForInquire } : {}),
            });
            if (!result?.ok) {
                setInquiry(null);
                Toast.show({ type: 'error', text1: result?.message || 'Inquiry failed' });
                return;
            }
            setInquiry(result);
            const opts = Array.isArray(result.options) ? result.options : [];
            if (opts.length === 1) setSelectedOption(opts[0]);
            else setSelectedOption(null);
            Toast.show({ type: 'success', text1: 'Account found — confirm details' });
        } catch (err) {
            setInquiry(null);
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Inquiry failed',
            });
        } finally {
            setBusy(false);
        }
    };

    const handleConfirmInquiry = () => {
        if (!inquiry) return;
        const opts = Array.isArray(inquiry.options) ? inquiry.options : [];
        if (selectedService?.inquiryPicksAccount && opts.length && !selectedOption) {
            Toast.show({ type: 'error', text1: 'Select the meter / account' });
            return;
        }
        const name =
            selectedOption?.label ||
            inquiry.customerName ||
            selectedOption?.value ||
            '';
        if (!name) {
            Toast.show({ type: 'error', text1: 'No customer name returned — retry inquiry' });
            return;
        }
        setCustomerName(name);
        setSessionId(inquiry.sessionId || null);
        const floor = Number(inquiry.minAmount);
        setMinAmount(Number.isFinite(floor) && floor > 0 ? floor : null);
        const suggested = Number(inquiry.suggestedAmount);
        if (Number.isFinite(suggested) && suggested > 0) {
            setAmount(String(suggested));
        }
        if (selectedService?.vendUsesInquiryBundle) {
            const meterValue =
                selectedOption?.value ||
                inquiry.accountNumber ||
                destination.trim();
            setBundle({
                value: meterValue,
                display: selectedOption?.label || name,
                amount: Number(inquiry.suggestedAmount) || 0,
            });
        }
        setInquiryConfirmed(true);
    };

    const handleBundles = async () => {
        if (!serviceCode || !destination.trim()) {
            Toast.show({ type: 'error', text1: 'Enter destination first' });
            return;
        }
        const dest = requirePhoneDestination();
        if (dest == null) return;
        setBusy(true);
        try {
            const result = await vasApi.bundles({
                service_code: serviceCode,
                destination: dest,
            });
            if (!result?.ok) {
                Toast.show({ type: 'error', text1: result?.message || 'No bundles' });
                return;
            }
            setBundles(result.bundles || []);
            setBundle(null);
        } catch (err) {
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Could not load bundles',
            });
        } finally {
            setBusy(false);
        }
    };

    const requestVendConfirm = () => {
        if (!selectedService) return;
        if (!destination.trim()) {
            Toast.show({ type: 'error', text1: 'Destination required' });
            return;
        }
        const phoneDest = selectedService.destinationIsPhone ? requirePhoneDestination() : destination.trim();
        if (phoneDest == null) return;
        if (selectedService.needsInquiry && !inquiryConfirmed) {
            Toast.show({ type: 'error', text1: 'Verify and confirm the account first' });
            return;
        }
        if (selectedService.needsBundles && !bundle) {
            Toast.show({ type: 'error', text1: 'Select a bundle' });
            return;
        }
        if (selectedService.vendUsesInquiryBundle && !bundle?.value) {
            Toast.show({ type: 'error', text1: 'Select the verified account / meter' });
            return;
        }
        const amt = selectedService.needsBundles ? Number(bundle?.amount) : Number(amount);
        if (!(amt > 0)) {
            Toast.show({ type: 'error', text1: 'Enter a valid amount' });
            return;
        }
        if (minAmount != null && amt + 0.001 < minAmount) {
            Toast.show({
                type: 'error',
                text1: `Minimum amount is GHS ${money(minAmount)}`,
            });
            return;
        }
        if (selectedService.needsInquiry && !customerName) {
            Toast.show({ type: 'error', text1: 'Verify the account first' });
            return;
        }

        if (selectedService.vendDestinationIsMobile && !isValidGhanaMobile(inquiryMobile)) {
            Toast.show({
                type: 'error',
                text1: 'Enter a valid 10-digit Ghana mobile (e.g. 024XXXXXXX)',
            });
            return;
        }

        const floatBalance = Number(wallet?.balance);
        if (Number.isFinite(floatBalance) && floatBalance + 0.001 < amt) {
            Toast.show({
                type: 'error',
                text1: 'Insufficient float',
                text2: `Available GHS ${money(floatBalance)}; this vend is GHS ${money(amt)}.`,
            });
            return;
        }

        const vendDestination = selectedService.vendDestinationIsMobile
            ? normalizeGhanaMomoNumber(inquiryMobile)
            : phoneDest;
        const vendBundleCode = selectedService.needsBundles
            ? bundle?.value
            : selectedService.vendUsesInquiryBundle
              ? bundle?.value
              : undefined;
        const vendBundleDisplay = selectedService.needsBundles
            ? bundle?.display
            : selectedService.vendUsesInquiryBundle
              ? bundle?.value || bundle?.display
              : undefined;
        const meterValue = selectedService.vendUsesInquiryBundle
            ? vendBundleCode || destination.trim()
            : undefined;

        setVendConfirm({
            serviceLabel: selectedService.label,
            destination: vendDestination,
            destinationLabel: selectedService.vendDestinationIsMobile
                ? 'Customer mobile'
                : selectedService.destinationLabel || 'Destination',
            amount: amt,
            customerName: customerName || undefined,
            meter: meterValue || undefined,
            bundleDisplay: selectedService.needsBundles ? vendBundleDisplay || undefined : undefined,
            payload: {
                service_code: selectedService.code,
                destination: vendDestination,
                amount: amt,
                bundle_code: vendBundleCode || undefined,
                bundle_display: vendBundleDisplay || undefined,
                customer_name: customerName || undefined,
                session_id: sessionId || undefined,
                min_amount: minAmount != null ? minAmount : undefined,
            },
        });
    };

    const executeVend = async () => {
        if (!vendConfirm) return;
        const pending = vendConfirm;
        setBusy(true);
        try {
            const result = await vasApi.vend(pending.payload);
            setVendConfirm(null);
            const tx = result?.transaction;
            const [wal, sum, txs] = await Promise.all([
                vasApi.wallet().catch(() => null),
                vasApi.commissionSummary().catch(() => null),
                vasApi.transactions({ limit: 8 }).catch(() => ({ items: [] })),
            ]);
            setWallet(wal);
            setCommissionSummary(sum);
            setRecent(normalizePagedList(txs).items);
            if (tx?.status === 'SUCCESS') {
                clearVendInputs();
                if (tx.token_formatted || tx.token) {
                    setActiveTx(tx);
                    setEcgStatusModalOpen(String(tx.service_code || '').toUpperCase() === 'ECG');
                    if (tx.token) void printVas(tx);
                } else {
                    setActiveTx(null);
                    setEcgStatusModalOpen(false);
                    Toast.show({
                        type: 'success',
                        text1: 'Vend successful',
                        text2: `${pending.serviceLabel} · GHS ${money(tx.amount)}`,
                    });
                }
            } else if (tx?.status === 'PENDING') {
                setActiveTx(tx);
                setEcgStatusModalOpen(String(tx.service_code || '').toUpperCase() === 'ECG');
                clearVendInputs();
            } else {
                setActiveTx(null);
                setEcgStatusModalOpen(false);
                Toast.show({
                    type: 'error',
                    text1: result?.message || tx?.failure_message || 'Vend failed; refunded',
                });
            }
        } catch (err) {
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Vend failed',
            });
        } finally {
            setBusy(false);
        }
    };

    const handleRefresh = async (id) => {
        setBusy(true);
        try {
            const result = await vasApi.status(id);
            const tx = result?.transaction;
            if (tx) {
                setDetailTx((prev) => (prev?.id === tx.id ? tx : prev));
                setRecent((list) =>
                    Array.isArray(list)
                        ? list.map((row) => (row.id === tx.id ? { ...row, ...tx } : row))
                        : list
                );
            }
            if (tx?.status === 'SUCCESS') {
                if (tx.token_formatted || tx.token) {
                    setActiveTx(tx);
                    setEcgStatusModalOpen(String(tx.service_code || '').toUpperCase() === 'ECG');
                    if (tx.token) void printVas(tx);
                } else {
                    setActiveTx(null);
                    setEcgStatusModalOpen(false);
                    Toast.show({ type: 'success', text1: 'Transaction successful' });
                }
            } else if (result?.stillPending || tx?.status === 'PENDING') {
                setActiveTx(tx);
                setEcgStatusModalOpen(String(tx.service_code || '').toUpperCase() === 'ECG');
                Toast.show({ type: 'info', text1: 'Still pending — do not re-vend' });
            } else if (tx?.status === 'FAILED') {
                setActiveTx(null);
                setEcgStatusModalOpen(false);
                Toast.show({
                    type: 'error',
                    text1: tx.failure_message || 'Failed; wallet refunded',
                });
            }
            const wal = await vasApi.wallet().catch(() => null);
            setWallet(wal);
        } catch (err) {
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Status check failed',
            });
        } finally {
            setBusy(false);
        }
    };

    const openTxDetail = async (tx) => {
        setDetailTx(tx);
        try {
            const fresh = await vasApi.transaction(tx.id);
            if (fresh) setDetailTx(fresh);
        } catch {
            // Keep list snapshot if detail fetch fails.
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

    const handleDeposit = async () => {
        const amt = Number(depositAmount);
        if (!(amt > 0)) {
            Toast.show({ type: 'error', text1: 'Enter deposit amount' });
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
            closeDepositModal();
        } catch (err) {
            Toast.show({
                type: 'error',
                text1: err?.response?.data?.message || err?.message || 'Request failed',
            });
        } finally {
            setBusy(false);
        }
    };

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={config.THEME_COLOR} />
            </View>
        );
    }

    const accent = selectedBrand.color;
    const inputStyle = [
        styles.input,
        {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            color: colors.text,
        },
    ];

    return (
        <>
        <ScrollView
            contentContainerStyle={[styles.pad, { backgroundColor: colors.background }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
        >
            {/* Float hero — neutral; not tied to selected provider brand */}
            <View
                style={[
                    styles.floatHero,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
            >
                <View style={styles.floatHeroLeft}>
                    <View
                        style={[
                            styles.floatWalletIcon,
                            { backgroundColor: `${config.THEME_COLOR}14` },
                        ]}
                    >
                        <Lucide name="wallet" size={18} color={config.THEME_COLOR} />
                    </View>
                    <View style={{ marginLeft: 10, flex: 1 }}>
                        <AppText label="Available float" fontSize={11} color={colors.textSecondary} />
                        <AppText
                            label={`GHS ${money(wallet?.balance)}`}
                            fontSize={18}
                            variant={1}
                            color={colors.text}
                        />
                        {commissionSummary != null || wallet?.commission_balance != null ? (
                            <TouchableOpacity
                                onPress={() => navigation?.navigate?.('VasWallet')}
                                disabled={!navigation}
                                hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                            >
                                <AppText
                                    label={`Commission GHS ${money(
                                        commissionSummary?.available ?? wallet?.commission_balance
                                    )} · Float & commissions`}
                                    fontSize={11}
                                    color={config.THEME_COLOR}
                                    style={{ marginTop: 2 }}
                                />
                            </TouchableOpacity>
                        ) : null}
                    </View>
                </View>
                {canDeposit ? (
                    <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel="Top up float"
                        onPress={() => {
                            setDepositAmount('');
                            setDepositNote('');
                            setShowDeposit(true);
                        }}
                        style={[styles.topUpChip, { backgroundColor: config.THEME_COLOR }]}
                    >
                        <Lucide name="plus" size={13} color="#fff" />
                        <AppText
                            label="Top up"
                            fontSize={11}
                            variant={1}
                            color="#fff"
                            style={{ marginLeft: 3 }}
                        />
                    </TouchableOpacity>
                ) : null}
            </View>

            {catalog && !catalog.configured ? (
                <View style={[styles.banner, { backgroundColor: '#f8fafc', borderColor: colors.border }]}>
                    <Lucide name="flask-conical" size={12} color={colors.textSecondary} />
                    <AppText
                        label=" Dev stub — live VAS credentials not set"
                        fontSize={10}
                        color={colors.textSecondary}
                    />
                </View>
            ) : null}

            {/* Non-ECG pending stays as an inline banner; ECG uses the status modal. */}
            {activeTx?.status === 'PENDING' &&
            String(activeTx.service_code || '').toUpperCase() !== 'ECG' ? (
                <View style={[styles.alertCard, { backgroundColor: '#fff7ed', borderColor: '#fdba74' }]}>
                    <View style={styles.alertRow}>
                        <Lucide name="hourglass" size={18} color="#c2410c" />
                        <View style={{ flex: 1, marginLeft: 10 }}>
                            <AppText label="Do not re-vend" variant={1} fontSize={14} color="#9a3412" />
                            <AppText
                                label={`Pending · ${activeTx.client_reference}`}
                                fontSize={11}
                                color="#c2410c"
                            />
                        </View>
                        <TouchableOpacity
                            onPress={() => void handleRefresh(activeTx.id)}
                            style={[styles.miniBtn, { backgroundColor: '#c2410c' }]}
                        >
                            <AppText label="Refresh" fontSize={12} variant={1} color="#fff" />
                        </TouchableOpacity>
                    </View>
                </View>
            ) : null}

            {/* ECG pending closed modal — compact reminder until status resolves */}
            {activeTx?.status === 'PENDING' &&
            String(activeTx.service_code || '').toUpperCase() === 'ECG' &&
            !ecgStatusModalOpen ? (
                <TouchableOpacity
                    onPress={() => setEcgStatusModalOpen(true)}
                    style={[styles.alertCard, { backgroundColor: '#fff7ed', borderColor: '#fdba74' }]}
                >
                    <View style={styles.alertRow}>
                        <Lucide name="hourglass" size={18} color="#c2410c" />
                        <View style={{ flex: 1, marginLeft: 10 }}>
                            <AppText label="ECG pending — Do not re-vend" variant={1} fontSize={13} color="#9a3412" />
                            <AppText label="Tap to open status" fontSize={11} color="#c2410c" />
                        </View>
                        <Lucide name="chevron-right" size={16} color="#c2410c" />
                    </View>
                </TouchableOpacity>
            ) : null}

            {/* Step 1 — Category */}
            <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: getVasCategoryMeta(category).color }]}>
                    <AppText label="1" fontSize={11} variant={1} color="#fff" />
                </View>
                <AppText label="Category" fontSize={13} variant={1} color={colors.text} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
                {(catalog?.categories || []).map((c) => {
                    const meta = getVasCategoryMeta(c.code);
                    const on = category === c.code;
                    return (
                        <TouchableOpacity
                            key={c.code}
                            onPress={() => selectCategory(c.code)}
                            style={[
                                styles.catTile,
                                {
                                    backgroundColor: on ? meta.color : colors.surface,
                                    borderColor: on ? meta.color : colors.border,
                                },
                            ]}
                        >
                            <View
                                style={[
                                    styles.catIconWrap,
                                    { backgroundColor: on ? 'rgba(255,255,255,0.22)' : meta.soft },
                                ]}
                            >
                                <Lucide name={meta.icon} size={14} color={on ? '#fff' : meta.color} />
                            </View>
                            <AppText
                                label={c.label}
                                fontSize={12}
                                variant={1}
                                color={on ? '#fff' : colors.text}
                                numberOfLines={1}
                                style={styles.catLabel}
                            />
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>

            {/* Step 2 — Provider */}
            <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: accent }]}>
                    <AppText label="2" fontSize={11} variant={1} color="#fff" />
                </View>
                <AppText label="Provider" fontSize={13} variant={1} color={colors.text} />
            </View>
            <View style={styles.providerGrid}>
                {services.map((s) => {
                    const brand = getVasServiceBrand(s.code);
                    const on = serviceCode === s.code;
                    return (
                        <TouchableOpacity
                            key={s.code}
                            onPress={() => setServiceCode(s.code)}
                            style={[
                                styles.providerCard,
                                {
                                    backgroundColor: on ? brand.soft : colors.surface,
                                    borderColor: on ? brand.color : colors.border,
                                    borderWidth: on ? 2 : StyleSheet.hairlineWidth,
                                },
                            ]}
                        >
                            <BrandMark brand={brand} size={28} />
                            <AppText
                                label={brand.short}
                                fontSize={12}
                                variant={1}
                                color={colors.text}
                                numberOfLines={1}
                                style={{ marginTop: 6 }}
                            />
                            {on ? (
                                <View style={[styles.selectedDot, { backgroundColor: brand.color }]} />
                            ) : null}
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* Form card tinted by brand */}
            <View
                style={[
                    styles.formCard,
                    {
                        backgroundColor: colors.surface,
                        borderColor: `${accent}40`,
                    },
                ]}
            >
                <View style={[styles.formAccentBar, { backgroundColor: accent }]} />
                <View style={styles.formInner}>
                    <View style={styles.stepHeader}>
                        <View style={[styles.stepBadge, { backgroundColor: accent }]}>
                            <AppText label="3" fontSize={11} variant={1} color="#fff" />
                        </View>
                        <AppText label="Details" fontSize={13} variant={1} color={colors.text} />
                        {selectedService ? (
                            <AppText
                                label={selectedService.label}
                                fontSize={11}
                                variant={1}
                                color={accent}
                                numberOfLines={1}
                                style={{ marginLeft: 'auto', flexShrink: 1, maxWidth: '50%' }}
                            />
                        ) : null}
                    </View>

                    <AppText
                        label={selectedService?.destinationLabel || 'Destination'}
                        fontSize={10}
                        color={colors.textSecondary}
                        style={styles.fieldLabel}
                    />
                    <TextInput
                        value={destination}
                        onChangeText={(t) =>
                            setDestination(
                                selectedService?.destinationIsPhone ? ghanaPhoneDigitsOnly(t) : t
                            )
                        }
                        style={inputStyle}
                        placeholderTextColor={colors.textSecondary}
                        autoCapitalize={selectedService?.destinationIsPhone ? 'none' : 'characters'}
                        keyboardType={selectedService?.destinationIsPhone ? 'number-pad' : 'default'}
                        maxLength={selectedService?.destinationIsPhone ? 10 : undefined}
                        editable={!inquiryConfirmed}
                        placeholder={
                            selectedService?.destinationIsPhone
                                ? '024XXXXXXX'
                                : selectedService?.destinationLabel || 'Destination'
                        }
                    />

                    {selectedService?.inquiryRequiresMobile ? (
                        <>
                            <AppText
                                label="Customer mobile"
                                fontSize={10}
                                color={colors.textSecondary}
                                style={styles.fieldLabel}
                            />
                            <TextInput
                                value={inquiryMobile}
                                onChangeText={(t) => setInquiryMobile(ghanaPhoneDigitsOnly(t))}
                                style={inputStyle}
                                placeholderTextColor={colors.textSecondary}
                                keyboardType="number-pad"
                                maxLength={10}
                                editable={!inquiryConfirmed}
                                placeholder="024XXXXXXX"
                            />
                        </>
                    ) : null}

                    {selectedService?.needsInquiry && !inquiryConfirmed ? (
                        <>
                            <TouchableOpacity
                                style={[styles.ghostBtn, { borderColor: accent }]}
                                onPress={() => void handleInquire()}
                                disabled={busy}
                            >
                                <Lucide name="search" size={14} color={accent} />
                                <AppText
                                    label={inquiry ? ' Re-check account' : ' Verify account'}
                                    variant={1}
                                    color={accent}
                                    fontSize={13}
                                />
                            </TouchableOpacity>

                            {inquiry ? (
                                <View
                                    style={[
                                        styles.confirmCard,
                                        { backgroundColor: selectedBrand.soft, borderColor: `${accent}55` },
                                    ]}
                                >
                                    <AppText
                                        label="Confirm account"
                                        variant={1}
                                        fontSize={13}
                                        color={colors.text}
                                    />
                                    {(inquiry.fields || [])
                                        .filter((f) => f.key !== 'sessionid' && f.key !== 'session id')
                                        .map((f) => (
                                            <View key={`${f.key}-${f.value}`} style={styles.confirmRow}>
                                                <AppText
                                                    label={formatInquiryLabel(f.label)}
                                                    fontSize={11}
                                                    color={colors.textSecondary}
                                                    style={{ flex: 1 }}
                                                />
                                                <AppText
                                                    label={f.value}
                                                    fontSize={12}
                                                    variant={1}
                                                    color={colors.text}
                                                    numberOfLines={2}
                                                    style={{ flex: 1.4, textAlign: 'right' }}
                                                />
                                            </View>
                                        ))}
                                    {inquiry.customerName && !(inquiry.fields || []).length ? (
                                        <View style={styles.confirmRow}>
                                            <AppText label="Customer" fontSize={11} color={colors.textSecondary} />
                                            <AppText
                                                label={inquiry.customerName}
                                                fontSize={13}
                                                variant={1}
                                                color={colors.text}
                                            />
                                        </View>
                                    ) : null}
                                    {inquiry.minAmount != null && Number(inquiry.minAmount) > 0 ? (
                                        <AppText
                                            label={`Minimum vend: GHS ${money(inquiry.minAmount)}`}
                                            fontSize={11}
                                            variant={1}
                                            color={accent}
                                            style={{ marginTop: 6 }}
                                        />
                                    ) : null}
                                    {(inquiry.options || []).length ? (
                                        <View style={{ marginTop: 8 }}>
                                            <AppText
                                                label="Select meter / account"
                                                fontSize={11}
                                                color={colors.textSecondary}
                                                style={{ marginBottom: 6 }}
                                            />
                                            <ScrollView
                                                horizontal
                                                nestedScrollEnabled
                                                showsHorizontalScrollIndicator={false}
                                                style={styles.meterScroller}
                                                contentContainerStyle={styles.meterRow}
                                            >
                                                {inquiry.options.map((opt) => {
                                                    const on = selectedOption?.value === opt.value;
                                                    return (
                                                        <TouchableOpacity
                                                            key={opt.value}
                                                            onPress={() => setSelectedOption(opt)}
                                                            style={[
                                                                styles.meterCard,
                                                                {
                                                                    backgroundColor: on
                                                                        ? colors.surface
                                                                        : colors.background,
                                                                    borderColor: on ? accent : colors.border,
                                                                },
                                                            ]}
                                                        >
                                                            {on ? (
                                                                <Lucide
                                                                    name="circle-check"
                                                                    size={16}
                                                                    color={accent}
                                                                    style={styles.bundleCheck}
                                                                />
                                                            ) : null}
                                                            <AppText
                                                                label={opt.label}
                                                                fontSize={13}
                                                                variant={1}
                                                                color={colors.text}
                                                                numberOfLines={2}
                                                            />
                                                            <AppText
                                                                label={opt.value}
                                                                fontSize={12}
                                                                variant={1}
                                                                color={on ? accent : colors.textSecondary}
                                                                numberOfLines={1}
                                                                style={{ marginTop: 8 }}
                                                            />
                                                        </TouchableOpacity>
                                                    );
                                                })}
                                            </ScrollView>
                                        </View>
                                    ) : null}
                                    <TouchableOpacity
                                        style={[styles.primaryBtn, { backgroundColor: accent, marginTop: 10 }]}
                                        onPress={handleConfirmInquiry}
                                        disabled={busy}
                                    >
                                        <AppText
                                            label="Confirm & continue"
                                            color={selectedBrand.text || '#fff'}
                                            variant={1}
                                            fontSize={14}
                                        />
                                    </TouchableOpacity>
                                </View>
                            ) : null}
                        </>
                    ) : null}

                    {selectedService?.needsInquiry && inquiryConfirmed ? (
                        <View
                            style={[
                                styles.confirmCard,
                                { backgroundColor: selectedBrand.soft, borderColor: `${accent}55` },
                            ]}
                        >
                            <View style={styles.confirmRow}>
                                <View style={{ flex: 1 }}>
                                    <AppText label="Verified" fontSize={10} color={colors.textSecondary} />
                                    <AppText
                                        label={customerName}
                                        fontSize={14}
                                        variant={1}
                                        color={colors.text}
                                        numberOfLines={2}
                                    />
                                    {bundle?.value && selectedService.vendUsesInquiryBundle ? (
                                        <AppText
                                            label={bundle.value}
                                            fontSize={11}
                                            color={colors.textSecondary}
                                        />
                                    ) : null}
                                </View>
                                <TouchableOpacity
                                    onPress={() => {
                                        setInquiryConfirmed(false);
                                        setInquiry(null);
                                        setSelectedOption(null);
                                        setSessionId(null);
                                        setMinAmount(null);
                                        setCustomerName('');
                                        setAmount('');
                                        if (selectedService.vendUsesInquiryBundle) setBundle(null);
                                    }}
                                >
                                    <AppText label="Change" fontSize={12} variant={1} color={accent} />
                                </TouchableOpacity>
                            </View>
                        </View>
                    ) : null}

                    {(!selectedService?.needsInquiry || inquiryConfirmed) && selectedService?.needsBundles ? (
                        <>
                            <TouchableOpacity
                                style={[styles.ghostBtn, { borderColor: accent }]}
                                onPress={() => void handleBundles()}
                                disabled={busy}
                            >
                                <Lucide name="package" size={14} color={accent} />
                                <AppText label=" Load bundles" variant={1} color={accent} fontSize={13} />
                            </TouchableOpacity>
                            {bundles.length ? (
                                <ScrollView
                                    horizontal
                                    showsHorizontalScrollIndicator={false}
                                    contentContainerStyle={styles.bundleRow}
                                >
                                    {bundles.map((b) => {
                                        const on =
                                            bundle?.value === b.value &&
                                            Number(bundle?.amount) === Number(b.amount);
                                        return (
                                            <TouchableOpacity
                                                key={`${b.value}-${b.amount}`}
                                                onPress={() => {
                                                    setBundle(b);
                                                    setAmount(String(b.amount));
                                                }}
                                                style={[
                                                    styles.bundleCard,
                                                    {
                                                        backgroundColor: on
                                                            ? selectedBrand.soft
                                                            : colors.background,
                                                        borderColor: on ? accent : colors.border,
                                                    },
                                                ]}
                                            >
                                                {on ? (
                                                    <Lucide
                                                        name="circle-check"
                                                        size={16}
                                                        color={accent}
                                                        style={styles.bundleCheck}
                                                    />
                                                ) : null}
                                                <AppText
                                                    label={b.display}
                                                    variant={1}
                                                    fontSize={13}
                                                    color={colors.text}
                                                    numberOfLines={2}
                                                />
                                                <AppText
                                                    label={`GHS ${money(b.amount)}`}
                                                    variant={1}
                                                    fontSize={16}
                                                    color={on ? accent : colors.text}
                                                    style={{ marginTop: 8 }}
                                                />
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>
                            ) : null}
                        </>
                    ) : null}

                    {(!selectedService?.needsInquiry || inquiryConfirmed) &&
                    !selectedService?.needsBundles ? (
                        <>
                            <AppText
                                label={
                                    minAmount != null
                                        ? `Amount (GHS) · min ${money(minAmount)}`
                                        : 'Amount (GHS)'
                                }
                                fontSize={10}
                                color={colors.textSecondary}
                                style={styles.fieldLabel}
                            />
                            <TextInput
                                value={amount}
                                onChangeText={setAmount}
                                keyboardType="decimal-pad"
                                style={[inputStyle, styles.amountInput]}
                                placeholderTextColor={colors.textSecondary}
                                placeholder={minAmount != null ? money(minAmount) : '0.00'}
                            />
                            <View style={styles.quickAmounts}>
                                {[5, 10, 20, 50]
                                    .filter((n) => minAmount == null || n + 0.001 >= minAmount)
                                    .map((n) => (
                                        <TouchableOpacity
                                            key={n}
                                            onPress={() => setAmount(String(n))}
                                            style={[
                                                styles.amountChip,
                                                {
                                                    backgroundColor:
                                                        Number(amount) === n
                                                            ? selectedBrand.soft
                                                            : colors.background,
                                                    borderColor:
                                                        Number(amount) === n ? accent : colors.border,
                                                },
                                            ]}
                                        >
                                            <AppText
                                                label={`${n}`}
                                                variant={1}
                                                fontSize={12}
                                                color={Number(amount) === n ? accent : colors.text}
                                            />
                                        </TouchableOpacity>
                                    ))}
                            </View>
                        </>
                    ) : null}

                    {(!selectedService?.needsInquiry || inquiryConfirmed) ? (
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel="Vend now"
                            style={[
                                styles.primaryBtn,
                                {
                                    backgroundColor: accent,
                                    opacity: busy || activeTx?.status === 'PENDING' ? 0.5 : 1,
                                },
                            ]}
                            disabled={busy || activeTx?.status === 'PENDING'}
                            onPress={requestVendConfirm}
                        >
                            {busy ? (
                                <ActivityIndicator color={selectedBrand.text || '#fff'} />
                            ) : (
                                <>
                                    <Lucide name="zap" size={16} color={selectedBrand.text || '#fff'} />
                                    <AppText
                                        label="  Vend now"
                                        color={selectedBrand.text || '#fff'}
                                        variant={1}
                                        fontSize={15}
                                    />
                                </>
                            )}
                        </TouchableOpacity>
                    ) : null}
                </View>
            </View>

            <AppModal
                visible={Boolean(vendConfirm)}
                title="Confirm vend"
                handleClose={() => {
                    if (!busy) setVendConfirm(null);
                }}
                onRequestClose={() => {
                    if (!busy) setVendConfirm(null);
                }}
            >
                <View style={styles.depositModalBody}>
                    <AppText
                        label="Check the details before debiting float."
                        fontSize={12}
                        color={colors.textSecondary}
                    />
                    <View style={[styles.confirmCard, { borderColor: colors.border }]}>
                        {[
                            ['Service', vendConfirm?.serviceLabel],
                            vendConfirm?.meter ? ['Meter / account', vendConfirm.meter] : null,
                            [
                                vendConfirm?.destinationLabel || 'Destination',
                                vendConfirm?.destination,
                            ],
                            vendConfirm?.customerName ? ['Customer', vendConfirm.customerName] : null,
                            vendConfirm?.bundleDisplay ? ['Bundle', vendConfirm.bundleDisplay] : null,
                            [
                                'Amount',
                                vendConfirm ? `GHS ${money(vendConfirm.amount)}` : null,
                            ],
                        ]
                            .filter(Boolean)
                            .map((row) => {
                                const [label, value] = row;
                                return (
                                    <View key={label} style={styles.confirmRow}>
                                        <AppText
                                            label={label}
                                            fontSize={11}
                                            color={colors.textSecondary}
                                        />
                                        <AppText
                                            label={String(value || '')}
                                            fontSize={13}
                                            variant={1}
                                            style={{ textAlign: 'right', flex: 1, marginLeft: 12 }}
                                        />
                                    </View>
                                );
                            })}
                    </View>
                    <View style={styles.confirmActions}>
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel="Cancel vend"
                            style={[styles.confirmCancelBtn, { borderColor: colors.border }]}
                            disabled={busy}
                            onPress={() => setVendConfirm(null)}
                        >
                            <AppText label="Cancel" fontSize={14} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel="Confirm and vend"
                            style={[
                                styles.confirmOkBtn,
                                {
                                    backgroundColor: accent,
                                    opacity: busy ? 0.6 : 1,
                                },
                            ]}
                            disabled={busy}
                            onPress={() => void executeVend()}
                        >
                            {busy ? (
                                <ActivityIndicator color={selectedBrand.text || '#fff'} />
                            ) : (
                                <AppText
                                    label="Confirm & vend"
                                    color={selectedBrand.text || '#fff'}
                                    variant={1}
                                    fontSize={14}
                                />
                            )}
                        </TouchableOpacity>
                    </View>
                </View>
            </AppModal>

            {canDeposit ? (
                <AppModal
                    visible={showDeposit}
                    title="Request float top-up"
                    handleClose={closeDepositModal}
                    onRequestClose={closeDepositModal}
                >
                    <View style={styles.depositModalBody}>
                        <AppText
                            label={`Current float · GHS ${money(wallet?.balance)}`}
                            fontSize={12}
                            color={colors.textSecondary}
                            style={{ marginBottom: 10 }}
                        />
                        <AppText
                            label="Amount (GHS)"
                            fontSize={10}
                            color={colors.textSecondary}
                            style={styles.fieldLabel}
                        />
                        <TextInput
                            value={depositAmount}
                            onChangeText={setDepositAmount}
                            keyboardType="decimal-pad"
                            placeholder="0.00"
                            placeholderTextColor={colors.textSecondary}
                            style={inputStyle}
                        />
                        <AppText
                            label="Note / MoMo ref"
                            fontSize={10}
                            color={colors.textSecondary}
                            style={styles.fieldLabel}
                        />
                        <TextInput
                            value={depositNote}
                            onChangeText={setDepositNote}
                            placeholder="Optional"
                            placeholderTextColor={colors.textSecondary}
                            style={inputStyle}
                        />
                        <TouchableOpacity
                            style={[styles.primaryBtn, { backgroundColor: config.THEME_COLOR }]}
                            onPress={() => void handleDeposit()}
                            disabled={busy}
                        >
                            {busy ? (
                                <ActivityIndicator color="#fff" />
                            ) : (
                                <AppText
                                    label="Submit request"
                                    color="#fff"
                                    variant={1}
                                    fontSize={14}
                                />
                            )}
                        </TouchableOpacity>
                    </View>
                </AppModal>
            ) : null}

            {recent.length || navigation ? (
                <View style={{ marginTop: 12 }}>
                    <View style={styles.recentHeader}>
                        <AppText label="Recent" variant={1} fontSize={13} color={colors.text} />
                        {navigation ? (
                            <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel="See all VAS transactions"
                                onPress={() => navigation.navigate('VasTransactions')}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                                <AppText label="See all" fontSize={12} variant={1} color={config.THEME_COLOR} />
                            </TouchableOpacity>
                        ) : (
                            <AppText
                                label={`${recent.length} latest`}
                                fontSize={11}
                                color={colors.textSecondary}
                            />
                        )}
                    </View>
                    {recent.map((tx) => {
                        const brand = getVasServiceBrand(tx.service_code);
                        return (
                            <TouchableOpacity
                                key={tx.id}
                                activeOpacity={0.7}
                                onPress={() => void openTxDetail(tx)}
                                style={[
                                    styles.recentRow,
                                    { borderColor: colors.border, backgroundColor: colors.surface },
                                ]}
                            >
                                <BrandMark brand={brand} size={28} />
                                <View style={{ flex: 1, marginLeft: 10 }}>
                                    <View style={styles.recentTitleRow}>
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
                                    <View style={styles.recentMetaRow}>
                                        <AppText
                                            label={`GHS ${money(tx.amount)}`}
                                            fontSize={12}
                                            variant={1}
                                            color={colors.text}
                                        />
                                        <AppText
                                            label={formatTxTime(tx.created_at)}
                                            fontSize={10}
                                            color={colors.textSecondary}
                                        />
                                    </View>
                                </View>
                                <Lucide name="chevron-right" size={16} color={colors.textSecondary} />
                            </TouchableOpacity>
                        );
                    })}
                </View>
            ) : null}
        </ScrollView>

            <AppModal
                visible={Boolean(detailTx)}
                title="Transaction details"
                handleClose={() => setDetailTx(null)}
                onRequestClose={() => setDetailTx(null)}
            >
                {detailTx ? (
                    <ScrollView
                        style={styles.detailScroll}
                        contentContainerStyle={styles.detailBody}
                        keyboardShouldPersistTaps="handled"
                    >
                        <View style={styles.detailHero}>
                            <BrandMark brand={getVasServiceBrand(detailTx.service_code)} size={40} />
                            <View style={{ flex: 1, marginLeft: 12 }}>
                                <AppText
                                    label={formatVasServiceLabel(detailTx.service_code)}
                                    fontSize={16}
                                    variant={1}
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
                                ? [
                                      [
                                          'Bundle',
                                          detailTx.bundle_display || detailTx.bundle_code,
                                      ],
                                  ]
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
                                // Meter services already show meter in Destination — skip duplicate Bundle.
                                if (
                                    row[0] === 'Bundle' &&
                                    (code === 'ECG' || code === 'GHANA_WATER')
                                ) {
                                    return false;
                                }
                                return true;
                            })
                            .map(([label, value]) => (
                            <View key={label} style={styles.detailRow}>
                                <AppText label={label} fontSize={11} color={colors.textSecondary} />
                                <AppText
                                    label={String(value || '—')}
                                    fontSize={13}
                                    variant={1}
                                    color={colors.text}
                                    style={{ marginTop: 2 }}
                                />
                            </View>
                        ))}

                        {detailTx.token_formatted ? (
                            <TouchableOpacity
                                activeOpacity={0.7}
                                onPress={() => copyToken(detailTx)}
                                style={[styles.detailToken, { borderColor: '#6ee7b7', backgroundColor: '#ecfdf5' }]}
                            >
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <AppText label="ECG token · tap to copy" fontSize={11} color="#047857" />
                                    <Lucide name="copy" size={16} color="#047857" />
                                </View>
                                <AppText
                                    label={detailTx.token_formatted}
                                    fontSize={16}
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
                                style={[styles.primaryBtn, { backgroundColor: '#c2410c', marginTop: 14 }]}
                                onPress={() => void handleRefresh(detailTx.id)}
                                disabled={busy}
                            >
                                {busy ? (
                                    <ActivityIndicator color="#fff" />
                                ) : (
                                    <>
                                        <Lucide name="refresh-cw" size={16} color="#fff" />
                                        <AppText label="  Check status" color="#fff" variant={1} fontSize={14} />
                                    </>
                                )}
                            </TouchableOpacity>
                        ) : null}

                        {detailTx.token_formatted ? (
                            <TouchableOpacity
                                style={[styles.ghostBtn, { borderColor: '#059669', marginTop: 10 }]}
                                onPress={() => void printVas(detailTx)}
                            >
                                <AppText label="Print receipt" variant={1} color="#059669" fontSize={13} />
                            </TouchableOpacity>
                        ) : null}
                    </ScrollView>
                ) : null}
            </AppModal>

            <AppModal
                visible={
                    Boolean(
                        ecgStatusModalOpen &&
                            activeTx &&
                            String(activeTx.service_code || '').toUpperCase() === 'ECG' &&
                            (activeTx.status === 'PENDING' ||
                                (activeTx.status === 'SUCCESS' &&
                                    (activeTx.token_formatted || activeTx.token)))
                    )
                }
                title={
                    activeTx?.status === 'PENDING'
                        ? 'ECG pending'
                        : 'ECG token'
                }
                handleClose={() => {
                    if (activeTx?.status === 'SUCCESS') {
                        setActiveTx(null);
                    }
                    setEcgStatusModalOpen(false);
                }}
                onRequestClose={() => {
                    if (activeTx?.status === 'SUCCESS') {
                        setActiveTx(null);
                    }
                    setEcgStatusModalOpen(false);
                }}
            >
                {activeTx?.status === 'PENDING' ? (
                    <View style={styles.depositModalBody}>
                        <View style={{ alignItems: 'center', marginBottom: 14 }}>
                            <View
                                style={{
                                    width: 52,
                                    height: 52,
                                    borderRadius: 26,
                                    backgroundColor: '#fff7ed',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    marginBottom: 10,
                                }}
                            >
                                <Lucide name="hourglass" size={24} color="#c2410c" />
                            </View>
                            <AppText
                                label="Do not re-vend"
                                variant={1}
                                fontSize={16}
                                color="#9a3412"
                                style={{ textAlign: 'center' }}
                            />
                            <AppText
                                label="Your ECG prepaid request is still processing. Wait for the token before trying again."
                                fontSize={12}
                                color={colors.textSecondary}
                                style={{ textAlign: 'center', marginTop: 6 }}
                            />
                            {activeTx.client_reference ? (
                                <AppText
                                    label={`Ref · ${activeTx.client_reference}`}
                                    fontSize={11}
                                    color="#c2410c"
                                    style={{ marginTop: 10 }}
                                />
                            ) : null}
                        </View>
                        <TouchableOpacity
                            style={[styles.primaryBtn, { backgroundColor: '#c2410c' }]}
                            onPress={() => void handleRefresh(activeTx.id)}
                            disabled={busy}
                        >
                            {busy ? (
                                <ActivityIndicator color="#fff" />
                            ) : (
                                <AppText label="Refresh status" color="#fff" variant={1} fontSize={14} />
                            )}
                        </TouchableOpacity>
                    </View>
                ) : activeTx?.status === 'SUCCESS' ? (
                    <View style={styles.depositModalBody}>
                        <View style={{ alignItems: 'center', marginBottom: 12 }}>
                            <View
                                style={{
                                    width: 52,
                                    height: 52,
                                    borderRadius: 26,
                                    backgroundColor: '#ecfdf5',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    marginBottom: 10,
                                }}
                            >
                                <Lucide name="zap" size={24} color="#059669" />
                            </View>
                            <AppText
                                label="Vend successful"
                                variant={1}
                                fontSize={16}
                                color="#065f46"
                                style={{ textAlign: 'center' }}
                            />
                            <AppText
                                label={`GHS ${money(activeTx.amount)} · tap token to copy`}
                                fontSize={12}
                                color={colors.textSecondary}
                                style={{ textAlign: 'center', marginTop: 4 }}
                            />
                        </View>
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel="Copy ECG token"
                            onPress={() => copyToken(activeTx)}
                            activeOpacity={0.7}
                            style={{
                                backgroundColor: '#ecfdf5',
                                borderWidth: 1,
                                borderColor: '#6ee7b7',
                                borderRadius: 12,
                                paddingVertical: 14,
                                paddingHorizontal: 12,
                                marginBottom: 12,
                            }}
                        >
                            <AppText
                                label={activeTx.token_formatted || activeTx.token}
                                fontSize={20}
                                variant={1}
                                color="#065f46"
                                style={{ letterSpacing: 1.5, textAlign: 'center' }}
                            />
                        </TouchableOpacity>
                        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                            <TouchableOpacity
                                style={[styles.ghostBtn, { borderColor: '#059669', flex: 1 }]}
                                onPress={() => copyToken(activeTx)}
                            >
                                <AppText label="Copy token" variant={1} color="#059669" fontSize={13} />
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.ghostBtn, { borderColor: '#059669', flex: 1 }]}
                                onPress={() => void printVas(activeTx)}
                            >
                                <AppText label="Print" variant={1} color="#059669" fontSize={13} />
                            </TouchableOpacity>
                        </View>
                        <TouchableOpacity
                            style={[styles.primaryBtn, { backgroundColor: '#059669' }]}
                            onPress={() => {
                                setActiveTx(null);
                                setEcgStatusModalOpen(false);
                            }}
                        >
                            <AppText label="Done" color="#fff" variant={1} fontSize={14} />
                        </TouchableOpacity>
                    </View>
                ) : null}
            </AppModal>
        </>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    pad: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 32 },
    floatHero: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderRadius: 14,
        borderWidth: 1,
        paddingVertical: 10,
        paddingHorizontal: 12,
        marginBottom: 8,
    },
    floatHeroLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    floatWalletIcon: {
        width: 32,
        height: 32,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    topUpChip: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
    },
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 5,
        marginBottom: 8,
    },
    alertCard: {
        borderWidth: 1,
        borderRadius: 12,
        padding: 10,
        marginBottom: 8,
    },
    alertRow: { flexDirection: 'row', alignItems: 'center' },
    miniBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
    stepHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 14,
        marginBottom: 8,
    },
    stepBadge: {
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sectionLabel: {
        marginBottom: 6,
        marginTop: 2,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    catRow: { paddingBottom: 2, marginBottom: 4, alignItems: 'center' },
    catTile: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        borderWidth: 1,
        paddingVertical: 7,
        paddingHorizontal: 10,
        marginRight: 8,
    },
    catIconWrap: {
        width: 24,
        height: 24,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 6,
    },
    catLabel: { flexShrink: 0 },
    providerGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginHorizontal: -3,
        marginBottom: 8,
    },
    providerCard: {
        width: '31%',
        marginHorizontal: '1.16%',
        marginBottom: 6,
        borderRadius: 12,
        paddingVertical: 10,
        paddingHorizontal: 6,
        alignItems: 'center',
        position: 'relative',
    },
    selectedDot: {
        position: 'absolute',
        top: 6,
        right: 6,
        width: 7,
        height: 7,
        borderRadius: 4,
    },
    formCard: {
        borderRadius: 14,
        borderWidth: 1,
        overflow: 'hidden',
        marginBottom: 6,
    },
    formAccentBar: { height: 3, width: '100%' },
    formInner: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12 },
    formHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
    fieldLabel: { marginBottom: 4, marginTop: 2 },
    input: {
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 9,
        marginBottom: 8,
        fontSize: 15,
    },
    amountInput: { fontSize: 20, fontFamily: 'FiraSans-SemiBold' },
    quickAmounts: { flexDirection: 'row', marginBottom: 8, gap: 6 },
    amountChip: {
        flex: 1,
        alignItems: 'center',
        paddingVertical: 7,
        borderRadius: 8,
        borderWidth: 1,
    },
    ghostBtn: {
        flexDirection: 'row',
        borderWidth: 1.5,
        borderRadius: 10,
        paddingVertical: 9,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
    primaryBtn: {
        borderRadius: 12,
        paddingVertical: 12,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        marginTop: 2,
    },
    bundleRow: {
        gap: 8,
        paddingBottom: 2,
    },
    bundleCard: {
        borderWidth: 1,
        borderRadius: 12,
        paddingVertical: 12,
        paddingHorizontal: 12,
        minWidth: 148,
        justifyContent: 'space-between',
    },
    bundleCheck: {
        position: 'absolute',
        top: 8,
        right: 8,
    },
    depositModalBody: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 },
    confirmCard: {
        marginTop: 10,
        borderWidth: 1,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        gap: 8,
    },
    confirmRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
    },
    confirmActions: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 14,
        marginBottom: 4,
    },
    confirmCancelBtn: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderRadius: 10,
        paddingVertical: 12,
    },
    confirmOkBtn: {
        flex: 1.2,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 10,
        paddingVertical: 12,
    },
    recentHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 8,
    },
    recentRow: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 12,
        paddingVertical: 10,
        paddingHorizontal: 10,
        marginBottom: 8,
        flexDirection: 'row',
        alignItems: 'center',
    },
    recentTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 2,
    },
    recentMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 4,
        gap: 8,
    },
    statusPill: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
    },
    detailScroll: { maxHeight: 520 },
    detailBody: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 20 },
    detailHero: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
    detailRow: {
        paddingVertical: 8,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: 'rgba(15,23,42,0.08)',
    },
    detailToken: {
        marginTop: 12,
        borderWidth: 1,
        borderRadius: 12,
        padding: 12,
    },
    confirmCard: {
        borderWidth: 1,
        borderRadius: 12,
        padding: 12,
        marginBottom: 8,
    },
    confirmRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 8,
        marginTop: 6,
    },
    meterScroller: {
        flexGrow: 0,
    },
    meterRow: {
        gap: 8,
        paddingRight: 2,
    },
    meterCard: {
        borderWidth: 1,
        borderRadius: 12,
        paddingVertical: 12,
        paddingLeft: 12,
        paddingRight: 22,
        width: 156,
        justifyContent: 'space-between',
    },
});
