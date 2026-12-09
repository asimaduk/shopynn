import { momoNetworkIconSrc } from './momoNetworks';

export type VasCategoryMeta = {
	icon: string;
	color: string;
	soft: string;
	label: string;
};

export type VasServiceBrand = {
	short: string;
	brand: string;
	color: string;
	soft: string;
	text: string;
	logoSrc?: string;
	icon?: string;
};

/** Category accent + heroicon-style name for Quick Vend. */
export const VAS_CATEGORY_META: Record<string, VasCategoryMeta> = {
	airtime: { icon: 'heroicons-outline:device-phone-mobile', color: '#0ea5e9', soft: '#e0f2fe', label: 'Airtime' },
	data: { icon: 'heroicons-outline:wifi', color: '#8b5cf6', soft: '#ede9fe', label: 'Data' },
	ecg: { icon: 'heroicons-outline:bolt', color: '#050D9E', soft: '#E6E8F8', label: 'ECG' },
	tv: { icon: 'heroicons-outline:tv', color: '#2563eb', soft: '#dbeafe', label: 'TV' },
	water: { icon: 'heroicons-outline:beaker', color: '#0284c7', soft: '#e0f2fe', label: 'Water' },
	broadband: { icon: 'heroicons-outline:globe-alt', color: '#dc2626', soft: '#fee2e2', label: 'Broadband' }
};

/** Per-service brand colors / logos (Ghana operators + utilities). */
export const VAS_SERVICE_BRAND: Record<string, VasServiceBrand> = {
	MTN_AIRTIME: {
		short: 'MTN',
		brand: 'mtn',
		color: '#FFCC00',
		soft: '#FFF6CC',
		text: '#1a1a1a',
		logoSrc: momoNetworkIconSrc('mtn')
	},
	TELECEL_AIRTIME: {
		short: 'Telecel',
		brand: 'telecel',
		color: '#E60000',
		soft: '#FFE5E5',
		text: '#FFFFFF',
		logoSrc: momoNetworkIconSrc('telecel')
	},
	AT_AIRTIME: {
		short: 'AT',
		brand: 'at',
		color: '#1F3A93',
		soft: '#E8ECF7',
		text: '#FFFFFF',
		logoSrc: momoNetworkIconSrc('at')
	},
	MTN_DATA: {
		short: 'MTN',
		brand: 'mtn',
		color: '#FFCC00',
		soft: '#FFF6CC',
		text: '#1a1a1a',
		logoSrc: momoNetworkIconSrc('mtn')
	},
	TELECEL_DATA: {
		short: 'Telecel',
		brand: 'telecel',
		color: '#E60000',
		soft: '#FFE5E5',
		text: '#FFFFFF',
		logoSrc: momoNetworkIconSrc('telecel')
	},
	AT_DATA: {
		short: 'AT',
		brand: 'at',
		color: '#1F3A93',
		soft: '#E8ECF7',
		text: '#FFFFFF',
		logoSrc: momoNetworkIconSrc('at')
	},
	ECG: {
		short: 'ECG',
		brand: 'ecg',
		color: '#050D9E',
		soft: '#E6E8F8',
		text: '#FFFFFF',
		icon: 'heroicons-outline:bolt'
	},
	TELECEL_BROADBAND: {
		short: 'Broadband',
		brand: 'telecel',
		color: '#E60000',
		soft: '#FFE5E5',
		text: '#FFFFFF',
		logoSrc: momoNetworkIconSrc('telecel')
	},
	TELECEL_POSTPAID: {
		short: 'Postpaid',
		brand: 'telecel',
		color: '#B30000',
		soft: '#FFE5E5',
		text: '#FFFFFF',
		logoSrc: momoNetworkIconSrc('telecel')
	},
	DSTV: {
		short: 'DStv',
		brand: 'dstv',
		color: '#0054A5',
		soft: '#D6E8F7',
		text: '#FFFFFF',
		icon: 'heroicons-outline:signal'
	},
	GOTV: {
		short: 'GOtv',
		brand: 'gotv',
		color: '#E31837',
		soft: '#FCE4E8',
		text: '#FFFFFF',
		icon: 'heroicons-outline:tv'
	},
	STARTIMES: {
		short: 'StarTimes',
		brand: 'startimes',
		color: '#F57C00',
		soft: '#FFE8CC',
		text: '#FFFFFF',
		icon: 'heroicons-outline:film'
	},
	GHANA_WATER: {
		short: 'GWCL',
		brand: 'water',
		color: '#0077C8',
		soft: '#D6ECF8',
		text: '#FFFFFF',
		icon: 'heroicons-outline:beaker'
	}
};

export function getVasServiceBrand(serviceCode?: string | null): VasServiceBrand {
	return (
		VAS_SERVICE_BRAND[String(serviceCode || '').toUpperCase()] || {
			short: String(serviceCode || 'VAS'),
			brand: 'default',
			color: '#2563eb',
			soft: '#dbeafe',
			text: '#FFFFFF',
			icon: 'heroicons-outline:bolt'
		}
	);
}

/** Human labels for technical service codes (e.g. MTN_AIRTIME → MTN Airtime). */
const VAS_SERVICE_LABELS: Record<string, string> = {
	MTN_AIRTIME: 'MTN Airtime',
	TELECEL_AIRTIME: 'Telecel Airtime',
	AT_AIRTIME: 'AT Airtime',
	MTN_DATA: 'MTN Data',
	TELECEL_DATA: 'Telecel Data',
	AT_DATA: 'AT Data',
	ECG: 'ECG Prepaid',
	DSTV: 'DStv',
	GOTV: 'GOtv',
	STARTIMES: 'StarTimes',
	GHANA_WATER: 'Ghana Water',
	TELECEL_BROADBAND: 'Telecel Broadband',
	TELECEL_POSTPAID: 'Telecel Postpaid'
};

export function formatVasServiceLabel(serviceCode?: string | null): string {
	const key = String(serviceCode || '').trim().toUpperCase();
	if (!key) return '—';
	if (VAS_SERVICE_LABELS[key]) return VAS_SERVICE_LABELS[key];
	return key
		.split(/[_-]+/)
		.filter(Boolean)
		.map((part) => {
			if (part === 'MTN' || part === 'AT' || part === 'ECG' || part === 'DSTV' || part === 'GOTV') {
				return part === 'DSTV' ? 'DStv' : part === 'GOTV' ? 'GOtv' : part;
			}
			return part.charAt(0) + part.slice(1).toLowerCase();
		})
		.join(' ');
}

/** Human labels for wallet ledger entry types. */
const VAS_LEDGER_TYPE_LABELS: Record<string, string> = {
	DEPOSIT: 'Deposit',
	VEND_DEBIT: 'Vend debit',
	REFUND: 'Refund',
	ADJUSTMENT: 'Adjustment',
	COMMISSION_ACCRUAL: 'Commission earned',
	COMMISSION_TO_FLOAT: 'Commission to float',
	COMMISSION_WITHDRAW: 'Commission withdrawal',
	COMMISSION_CLAWBACK: 'Commission clawback'
};

export function formatVasLedgerType(entryType?: string | null): string {
	const key = String(entryType || '').trim().toUpperCase();
	if (!key) return '—';
	if (VAS_LEDGER_TYPE_LABELS[key]) return VAS_LEDGER_TYPE_LABELS[key];
	return key
		.split(/[_-]+/)
		.filter(Boolean)
		.map((part) => part.charAt(0) + part.slice(1).toLowerCase())
		.join(' ');
}

export function getVasCategoryMeta(code?: string | null): VasCategoryMeta {
	return (
		VAS_CATEGORY_META[String(code || '').toLowerCase()] || {
			icon: 'heroicons-outline:circle-stack',
			color: '#64748b',
			soft: '#f1f5f9',
			label: String(code || '')
		}
	);
}
