import { MOMO_NETWORK_ICONS } from './momoNetworks';

/** Category accent + Lucide icon for Quick Vend. */
export const VAS_CATEGORY_META = {
    airtime: { icon: 'smartphone', color: '#0ea5e9', soft: '#e0f2fe', label: 'Airtime' },
    data: { icon: 'wifi', color: '#8b5cf6', soft: '#ede9fe', label: 'Data' },
    ecg: { icon: 'zap', color: '#050D9E', soft: '#E6E8F8', label: 'ECG' },
    tv: { icon: 'tv', color: '#2563eb', soft: '#dbeafe', label: 'TV' },
    water: { icon: 'droplets', color: '#0284c7', soft: '#e0f2fe', label: 'Water' },
    broadband: { icon: 'router', color: '#dc2626', soft: '#fee2e2', label: 'Broadband' },
};

/**
 * Per-service brand: logo (telco PNGs), accent colors, short display name.
 * Colors follow Ghana operator / utility brand cues.
 */
export const VAS_SERVICE_BRAND = {
    MTN_AIRTIME: {
        short: 'MTN',
        brand: 'mtn',
        color: '#FFCC00',
        soft: '#FFF6CC',
        text: '#1a1a1a',
        logo: MOMO_NETWORK_ICONS.mtn,
    },
    TELECEL_AIRTIME: {
        short: 'Telecel',
        brand: 'telecel',
        color: '#E60000',
        soft: '#FFE5E5',
        text: '#FFFFFF',
        logo: MOMO_NETWORK_ICONS.telecel,
    },
    AT_AIRTIME: {
        short: 'AT',
        brand: 'at',
        color: '#1F3A93',
        soft: '#E8ECF7',
        text: '#FFFFFF',
        logo: MOMO_NETWORK_ICONS.airteltigo,
    },
    MTN_DATA: {
        short: 'MTN',
        brand: 'mtn',
        color: '#FFCC00',
        soft: '#FFF6CC',
        text: '#1a1a1a',
        logo: MOMO_NETWORK_ICONS.mtn,
    },
    TELECEL_DATA: {
        short: 'Telecel',
        brand: 'telecel',
        color: '#E60000',
        soft: '#FFE5E5',
        text: '#FFFFFF',
        logo: MOMO_NETWORK_ICONS.telecel,
    },
    AT_DATA: {
        short: 'AT',
        brand: 'at',
        color: '#1F3A93',
        soft: '#E8ECF7',
        text: '#FFFFFF',
        logo: MOMO_NETWORK_ICONS.airteltigo,
    },
    ECG: {
        short: 'ECG',
        brand: 'ecg',
        color: '#050D9E',
        soft: '#E6E8F8',
        text: '#FFFFFF',
        icon: 'zap',
    },
    TELECEL_BROADBAND: {
        short: 'Broadband',
        brand: 'telecel',
        color: '#E60000',
        soft: '#FFE5E5',
        text: '#FFFFFF',
        logo: MOMO_NETWORK_ICONS.telecel,
    },
    TELECEL_POSTPAID: {
        short: 'Postpaid',
        brand: 'telecel',
        color: '#B30000',
        soft: '#FFE5E5',
        text: '#FFFFFF',
        logo: MOMO_NETWORK_ICONS.telecel,
    },
    DSTV: {
        short: 'DStv',
        brand: 'dstv',
        color: '#0054A5',
        soft: '#D6E8F7',
        text: '#FFFFFF',
        icon: 'satellite-dish',
    },
    GOTV: {
        short: 'GOtv',
        brand: 'gotv',
        color: '#E31837',
        soft: '#FCE4E8',
        text: '#FFFFFF',
        icon: 'tv',
    },
    STARTIMES: {
        short: 'StarTimes',
        brand: 'startimes',
        color: '#F57C00',
        soft: '#FFE8CC',
        text: '#FFFFFF',
        icon: 'clapperboard',
    },
    GHANA_WATER: {
        short: 'GWCL',
        brand: 'water',
        color: '#0077C8',
        soft: '#D6ECF8',
        text: '#FFFFFF',
        icon: 'droplets',
    },
};

export function getVasServiceBrand(serviceCode) {
    return (
        VAS_SERVICE_BRAND[String(serviceCode || '').toUpperCase()] || {
            short: String(serviceCode || 'VAS'),
            brand: 'default',
            color: '#2563eb',
            soft: '#dbeafe',
            text: '#FFFFFF',
            icon: 'zap',
        }
    );
}

export function getVasCategoryMeta(code) {
    return (
        VAS_CATEGORY_META[String(code || '').toLowerCase()] || {
            icon: 'circle',
            color: '#64748b',
            soft: '#f1f5f9',
            label: code,
        }
    );
}

export function formatVasServiceLabel(serviceCode) {
    const key = String(serviceCode || '')
        .trim()
        .toUpperCase();
    if (!key) return '—';
    const brand = VAS_SERVICE_BRAND[key];
    if (brand?.short) {
        const rest = key
            .replace(/^(MTN|TELECEL|AT|DSTV|GOTV|STARTIMES|GHANA)_?/, '')
            .split(/[_-]+/)
            .filter(Boolean)
            .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
            .join(' ');
        if (key === 'ECG') return 'ECG Prepaid & PostPaid';
        if (key === 'GHANA_WATER') return 'Ghana Water';
        if (key === 'DSTV') return 'DStv';
        if (key === 'GOTV') return 'GOtv';
        return rest ? `${brand.short} ${rest}` : brand.short;
    }
    return key
        .split(/[_-]+/)
        .filter(Boolean)
        .map((part) => {
            if (part === 'MTN' || part === 'AT' || part === 'ECG') return part;
            if (part === 'DSTV') return 'DStv';
            if (part === 'GOTV') return 'GOtv';
            return part.charAt(0) + part.slice(1).toLowerCase();
        })
        .join(' ');
}

const VAS_LEDGER_TYPE_LABELS = {
    DEPOSIT: 'Deposit',
    VEND_DEBIT: 'Vend debit',
    REFUND: 'Refund',
    ADJUSTMENT: 'Adjustment',
    COMMISSION_ACCRUAL: 'Commission earned',
    COMMISSION_TO_FLOAT: 'Commission to float',
    COMMISSION_WITHDRAW: 'Commission withdrawal',
    COMMISSION_CLAWBACK: 'Commission clawback',
};

export function formatVasLedgerType(entryType) {
    const key = String(entryType || '')
        .trim()
        .toUpperCase();
    if (!key) return '—';
    if (VAS_LEDGER_TYPE_LABELS[key]) return VAS_LEDGER_TYPE_LABELS[key];
    return key
        .split(/[_-]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
        .join(' ');
}
