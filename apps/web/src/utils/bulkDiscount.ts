/**
 * Per-tenant bulk / wholesale discount helpers (mirrors API bulkDiscount.js).
 * Default: disabled until tenant enables in Company Profile.
 */

export const DEFAULT_BULK_DISCOUNT = Object.freeze({
	enabled: false,
	quantity_threshold: 10,
});

function toPositiveInt(value, fallback) {
	const n = Number(value);
	if (!Number.isFinite(n) || n < 1) return fallback;
	return Math.min(9999, Math.floor(n));
}

export function normalizeBulkDiscount(raw) {
	if (!raw || typeof raw !== 'object') {
		return { ...DEFAULT_BULK_DISCOUNT };
	}
	return {
		enabled: Boolean(raw.enabled),
		quantity_threshold: toPositiveInt(raw.quantity_threshold, DEFAULT_BULK_DISCOUNT.quantity_threshold),
	};
}

/** Read from user.company.settings or company object. */
export function getBulkDiscountFromCompany(company) {
	return normalizeBulkDiscount(company?.settings?.bulk_discount);
}

export function resolveSaleUnitPrice(quantity, unitPrice, altPrice, bulkDiscount) {
	const qty = Number(quantity) || 0;
	const unit = Number(unitPrice) || 0;
	const alt = altPrice != null && altPrice !== '' ? Number(altPrice) : unit;
	const altSafe = Number.isFinite(alt) ? alt : unit;
	const rule = normalizeBulkDiscount(bulkDiscount);
	if (!rule.enabled || qty < rule.quantity_threshold) {
		return unit;
	}
	return altSafe;
}

export function lineDiscountAmount(quantity, unitPrice, altPrice, bulkDiscount) {
	const qty = Number(quantity) || 0;
	const unit = Number(unitPrice) || 0;
	const effective = resolveSaleUnitPrice(qty, unitPrice, altPrice, bulkDiscount);
	return Math.max(0, qty * (unit - effective));
}

export function lineTotal(quantity, unitPrice, altPrice, bulkDiscount) {
	const qty = Number(quantity) || 0;
	return qty * resolveSaleUnitPrice(qty, unitPrice, altPrice, bulkDiscount);
}

function saleErrorCode(err: any) {
	return String(
		err?.data?.data?.code ||
			err?.data?.code ||
			err?.error?.data?.data?.code ||
			err?.error?.data?.code ||
			err?.response?.data?.data?.code ||
			err?.response?.data?.code ||
			err?.code ||
			''
	).toUpperCase();
}

export function isPriceMismatchError(err: any) {
	if (saleErrorCode(err) === 'PRICE_MISMATCH') return true;
	const msg = String(
		err?.data?.message || err?.response?.data?.message || err?.message || ''
	).toLowerCase();
	return msg.includes('price mismatch') || msg.includes('discount mismatch');
}

export function isInsufficientStockError(err: any) {
	if (saleErrorCode(err) === 'INSUFFICIENT_STOCK') return true;
	const msg = String(
		err?.data?.message ||
			err?.error?.data?.message ||
			err?.response?.data?.message ||
			err?.message ||
			''
	).toLowerCase();
	return msg.includes('insufficient stock');
}

/** Hard POS failures that should not stay queued for blind retry. */
export function isNonRetryableSaleError(err: any) {
	return isPriceMismatchError(err) || isInsufficientStockError(err);
}

export function getSaleApiErrorMessage(err: any, fallback = 'Could not complete sale.') {
	return (
		err?.data?.message ||
		err?.error?.data?.message ||
		err?.response?.data?.message ||
		err?.message ||
		fallback
	);
}

export type InsufficientStockItem = {
	product_id?: string;
	name?: string;
	available?: number;
	needed?: number;
};

/** Prefer structured `items` from INSUFFICIENT_STOCK so multi-line sales list every short product. */
export function getInsufficientStockItems(err: any): InsufficientStockItem[] {
	const raw =
		err?.data?.data?.items ||
		err?.data?.items ||
		err?.error?.data?.data?.items ||
		err?.error?.data?.items ||
		err?.response?.data?.data?.items ||
		err?.details?.items ||
		null;
	if (Array.isArray(raw) && raw.length) {
		return raw.map((row: any) => ({
			product_id: row?.product_id != null ? String(row.product_id) : undefined,
			name: row?.name != null ? String(row.name) : 'Product',
			available: Number(row?.available),
			needed: Number(row?.needed)
		}));
	}
	return [];
}

export function formatInsufficientStockMessage(
	items: InsufficientStockItem[],
	fallbackMessage = 'Not enough stock for one or more items.'
) {
	if (!items.length) return fallbackMessage;
	if (items.length === 1) {
		const row = items[0];
		const avail = Number.isFinite(row.available as number) ? row.available : '?';
		return `Not enough stock for ${row.name || 'this item'}. Available: ${avail}.`;
	}
	const lines = items.map((row) => {
		const avail = Number.isFinite(row.available as number) ? row.available : '?';
		const need = Number.isFinite(row.needed as number) ? row.needed : '?';
		return `• ${row.name || 'Item'} — need ${need}, available ${avail}`;
	});
	return `Not enough stock for ${items.length} items:\n${lines.join('\n')}`;
}
