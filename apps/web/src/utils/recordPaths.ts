const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function purchaseOrderCode(id: string): string {
	const value = String(id || '');
	if (UUID_RE.test(value)) return `PO-${value.slice(0, 8).toUpperCase()}`;
	return value;
}

export function purchaseOrderPath(id: string, suffix = ''): string {
	return `/trading/purchase-orders/${encodeURIComponent(purchaseOrderCode(id))}${suffix}`;
}

/** Receipt URL uses the invoice number. A slash in the number cannot be one path segment, so those stay on the id. */
export function purchaseReceiptPath(invoiceNumber?: string | null, fallbackId?: string | null): string {
	const invoice = String(invoiceNumber || '').trim();
	if (invoice && !invoice.includes('/')) {
		return `/trading/purchases/${encodeURIComponent(invoice)}`;
	}
	return `/trading/purchases/${encodeURIComponent(String(fallbackId || ''))}`;
}
