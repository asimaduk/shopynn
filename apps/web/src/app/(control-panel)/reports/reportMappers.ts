import { formatQty } from '@/utils/formatQty';

const formatter = new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS' });

export function formatCurrency(value: number | string | null | undefined): string {
	const n = Number(value);
	if (Number.isNaN(n)) return '—';
	return formatter.format(n).replace('GH₵', 'GHS ');
}

export type ReportCard = { label: string; value: string; color?: string };
export type ReportRow = Record<string, string | number | null | undefined>;

/** Cashbook deep-link path from movement type + entity id (no extra API call). */
export function cashbookEntityHref(type: string | null | undefined, entityId: string | null | undefined): string | null {
	const id = entityId != null ? String(entityId).trim() : '';
	if (!id) return null;
	switch (String(type || '')) {
		case 'sale_payment':
			return `/trading/sales/${id}`;
		case 'purchase_payment':
			return `/trading/purchases/${id}`;
		case 'expense':
			return `/expenses/${id}`;
		default:
			return null;
	}
}

export function mapProfitLoss(data: any): { cards: ReportCard[]; rows: ReportRow[] } {
	if (!data) return { cards: [], rows: [] };
	const byCategory = Array.isArray(data.expensesByCategory) ? data.expensesByCategory : [];
	const categoryRows = byCategory.map((c: any) => ({
		Item: `Expense · ${c.category || 'Uncategorized'}`,
		Amount: formatCurrency(c.total)
	}));
	return {
		cards: [
			{ label: 'Revenue', value: formatCurrency(data.revenue), color: '#10b981' },
			{ label: 'Expenses', value: formatCurrency(data.expenses), color: '#ef4444' },
			{ label: 'Net profit', value: formatCurrency(data.netProfit), color: '#6366f1' },
			{ label: 'Total sold units', value: formatQty(data.totalSoldQty), color: '#f59e0b' }
		],
		rows: [
			{ Item: 'COGS', Amount: formatCurrency(data.cogs) },
			{ Item: 'Gross profit', Amount: formatCurrency(data.grossProfit) },
			...categoryRows
		]
	};
}

export function mapCashbook(data: any): {
	cards: ReportCard[];
	rows: ReportRow[];
	wallets: any[];
	recordsTotal: number;
	hasMore: boolean;
} {
	if (!data) return { cards: [], rows: [], wallets: [], recordsTotal: 0, hasMore: false };
	const records = Array.isArray(data.records) ? data.records : [];
	const wallets = Array.isArray(data.wallets) ? data.wallets : [];
	return {
		cards: [
			{ label: 'Inflow', value: formatCurrency(data.totalInflow), color: '#10b981' },
			{ label: 'Outflow', value: formatCurrency(data.totalOutflow), color: '#ef4444' },
			{ label: 'Net', value: formatCurrency(data.netFlow), color: '#0ea5e9' }
		],
		rows: records.map((r: any) => {
			const href = cashbookEntityHref(r.type, r.entity_id);
			return {
				Date: r.date || '—',
				Direction: r.direction === 'in' ? 'In' : 'Out',
				Amount: formatCurrency(r.amount),
				Method: String(r.method || '—').toUpperCase(),
				Type: String(r.type || '—').replace(/_/g, ' '),
				Reference: r.reference || '—',
				Note: r.note || '—',
				...(href ? { _href: href } : {})
			};
		}),
		wallets,
		recordsTotal: Number(data.records_total ?? records.length) || 0,
		hasMore: !!data.has_more
	};
}

export function mapStockSummary(data: any): { cards: ReportCard[]; rows: ReportRow[] } {
	if (!data) return { cards: [], rows: [] };
	const items = Array.isArray(data.items) ? data.items : [];
	return {
		cards: [
			{ label: 'Products', value: String(data.inventoryCount ?? 0), color: '#7c3aed' },
			{ label: 'Total units', value: formatQty(data.totalUnits ?? 0), color: '#10b981' },
			{ label: 'Value at cost', value: formatCurrency(data.stockValueAtCost), color: '#f59e0b' },
			{ label: 'Value at retail', value: formatCurrency(data.stockValue), color: '#0ea5e9' },
			{ label: 'Low stock', value: String(data.lowStockCount ?? 0), color: '#ef4444' }
		],
		rows: items.map((it: any) => ({
			Product: it.product_name ?? it.name ?? '—',
			Warehouse: it.warehouse_name ?? it.store_name ?? '—',
			SKU: it.sku || '—',
			Qty: formatQty(it.quantity_available ?? it.qty),
			Value: formatCurrency(it.stock_value ?? it.value)
		}))
	};
}

export function mapSlowMoving(data: any): { cards: ReportCard[]; rows: ReportRow[] } {
	const items = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
	if (!items.length && !data) return { cards: [], rows: [] };
	const totalValue = items.reduce((sum: number, it: any) => sum + (Number(it.stock_value) || 0), 0);
	const zeroSales = items.filter((it: any) => Number(it.sold_last_window) === 0).length;
	return {
		cards: [
			{ label: 'Slow-moving items', value: String(items.length), color: '#f59e0b' },
			{ label: 'No sales in window', value: String(zeroSales), color: '#ef4444' },
			{ label: 'Stock value', value: formatCurrency(totalValue), color: '#7c3aed' }
		],
		rows: items.map((it: any) => ({
			Product: it.product_name ?? '—',
			SKU: it.sku || '—',
			Warehouse: it.warehouse_name ?? '—',
			Qty: formatQty(it.quantity_available),
			Sold: formatQty(it.sold_last_window ?? 0),
			'Last sale': it.last_sale_at ? String(it.last_sale_at).slice(0, 10) : 'Never',
			Value: formatCurrency(it.stock_value)
		}))
	};
}

export function mapSalesSummary(data: any): { cards: ReportCard[]; rows: ReportRow[] } {
	if (!data?.overall) return { cards: [], rows: [] };
	const o = data.overall;
	return {
		cards: [
			{ label: 'Total sales', value: formatCurrency(o.totalSales), color: '#10b981' },
			{ label: 'Transactions', value: String(o.transactionCount ?? 0), color: '#6366f1' },
			{ label: 'Avg per sale', value: formatCurrency(o.averagePerSale), color: '#f59e0b' }
		],
		rows: [
			{ Period: 'This week', Amount: formatCurrency(data.thisWeek?.totalSales), Count: data.thisWeek?.transactionCount ?? '—' },
			{ Period: 'Last week', Amount: formatCurrency(data.lastWeek?.totalSales), Count: data.lastWeek?.transactionCount ?? '—' },
			{ Period: 'This month', Amount: formatCurrency(data.thisMonth?.totalSales), Count: data.thisMonth?.transactionCount ?? '—' },
			{ Period: 'Last month', Amount: formatCurrency(data.lastMonth?.totalSales), Count: data.lastMonth?.transactionCount ?? '—' }
		]
	};
}

export function mapTopProducts(
	data: any,
	sortBy: 'revenue' | 'units' = 'revenue'
): { cards: ReportCard[]; rows: ReportRow[] } {
	const list = Array.isArray(data) ? data : [];
	const first = list[0];
	return {
		cards: first
			? [
					{
						label: sortBy === 'units' ? 'Top by units' : 'Best seller',
						value: String(first.product_name ?? '—'),
						color: '#10b981'
					},
					{ label: 'Units sold', value: formatQty(first.units_sold ?? 0), color: '#6366f1' },
					{ label: 'Revenue', value: formatCurrency(first.total_revenue), color: '#f59e0b' }
				]
			: [],
		rows: list.map((it: any) => ({
			Product: it.product_name ?? '—',
			'Units sold': formatQty(it.units_sold ?? 0),
			Revenue: formatCurrency(it.total_revenue)
		}))
	};
}

export function mapCustomersReport(data: any): { cards: ReportCard[]; rows: ReportRow[] } {
	if (!data) return { cards: [], rows: [] };
	const raw = Array.isArray(data.customers) ? data.customers : [];
	const byName = new Map<string, { name: string; orders: number; total: number }>();
	for (const c of raw) {
		const name = String(c.customer_name ?? '').trim() || 'Walk-in';
		const key = name.toLowerCase();
		const entry = byName.get(key) ?? { name, orders: 0, total: 0 };
		entry.orders += Number(c.ordersCount ?? 0);
		entry.total += Number(c.totalSales ?? 0);
		byName.set(key, entry);
	}
	const customers = [...byName.values()].sort((a, b) => b.total - a.total || b.orders - a.orders);
	return {
		cards: [
			{ label: 'Customers', value: String(customers.length), color: '#6366f1' },
			{ label: 'Total sales', value: formatCurrency(data.totalSales), color: '#10b981' },
			{ label: 'Top customer', value: customers[0]?.name ?? '—', color: '#f59e0b' }
		],
		rows: customers.map((c) => ({
			Customer: c.name,
			Orders: c.orders,
			Amount: formatCurrency(c.total)
		}))
	};
}

export function mapStaffReport(data: any): { cards: ReportCard[]; rows: ReportRow[] } {
	const users = Array.isArray(data?.users) ? data.users : [];
	const totalSales = users.reduce((s: number, u: any) => s + Number(u.totalSales || 0), 0);
	const n = users.length || 1;
	const avg = totalSales / n;
	return {
		cards: [
			{ label: 'Total sales', value: formatCurrency(totalSales), color: '#10b981' },
			{ label: 'Active staff', value: String(users.length), color: '#6366f1' },
			{ label: 'Avg per staff', value: formatCurrency(avg), color: '#f59e0b' }
		],
		rows: users.map((u: any) => ({
			Staff: [u.first_name, u.last_name].filter(Boolean).join(' ') || '—',
			'Transactions': u.transactionsCount ?? 0,
			Amount: formatCurrency(u.totalSales),
			Period: data?.startDate && data?.endDate ? `${data.startDate} – ${data.endDate}` : '—'
		}))
	};
}

export function mapPurchasesSuppliers(data: any): { cards: ReportCard[]; rows: ReportRow[] } {
	if (!data) return { cards: [], rows: [] };
	const suppliers = Array.isArray(data.suppliers) ? data.suppliers : [];
	return {
		cards: [
			{ label: 'Purchases', value: formatCurrency(data.totalPurchases), color: '#f59e0b' },
			{ label: 'Invoices', value: String(data.purchaseCount ?? 0), color: '#6366f1' },
			{ label: 'Suppliers', value: String(data.supplierCount ?? suppliers.length), color: '#10b981' }
		],
		rows: suppliers.map((s: any) => ({
			Supplier: s.supplier_name ?? '—',
			'Purchase count': s.purchaseCount ?? 0,
			Amount: formatCurrency(s.totalPurchases),
			Period: data?.startDate && data?.endDate ? `${data.startDate} – ${data.endDate}` : '—'
		}))
	};
}

export function mapTransfers(data: any): { cards: ReportCard[]; rows: ReportRow[] } {
	if (!data) return { cards: [], rows: [] };
	const movements = Array.isArray(data.movements) ? data.movements : [];
	return {
		cards: [
			{ label: 'Transfers', value: String(data.transferCount ?? 0), color: '#6366f1' },
			{ label: 'Units moved', value: formatQty(data.totalUnitsMoved ?? 0), color: '#10b981' }
		],
		rows: movements.map((m: any) => ({
			Date: m.created_at ? String(m.created_at).slice(0, 10) : '—',
			From: m.source_warehouse_name ?? '—',
			To: m.destination_warehouse_name ?? '—',
			Product: m.product_name ?? '—',
			Qty: formatQty(m.quantity ?? 0)
		}))
	};
}

export function mapAdjustments(data: any): { cards: ReportCard[]; rows: ReportRow[] } {
	if (!data) return { cards: [], rows: [] };
	const items = Array.isArray(data.items) ? data.items : [];
	return {
		cards: [
			{ label: 'Adjustments', value: String(data.adjustment_count ?? 0), color: '#6366f1' },
			{ label: 'Units adjusted', value: formatQty(data.total_items_adjusted ?? data.total_items ?? 0), color: '#10b981' }
		],
		rows: items.map((it: any) => {
			const before = it.system_quantity == null ? null : Number(it.system_quantity);
			const qty = Number(it.quantity_adjusted ?? 0);
			const change = it.adjustment_type === 'subtraction' ? -qty : qty;
			return {
				Date: it.created_at ? String(it.created_at).slice(0, 10) : '—',
				Product: it.product_name ?? '—',
				Type: it.adjustment_type ?? '—',
				Before: formatQty(before),
				Change: change > 0 ? `+${formatQty(change)}` : formatQty(change),
				After: before == null ? '—' : formatQty(before + change),
				Reason: it.reason ?? it.notes ?? '—'
			};
		})
	};
}

export function mapAuditLogs(data: any): { cards: ReportCard[]; rows: ReportRow[] } {
	const list = Array.isArray(data) ? data : [];
	const userIds = new Set(list.map((x: any) => x.user_id).filter(Boolean));
	return {
		cards: [
			{ label: 'Events', value: String(list.length), color: '#6366f1' },
			{ label: 'Users', value: String(userIds.size), color: '#10b981' }
		],
		rows: list.map((it: any) => ({
			Time: it.created_at ? formatAuditTime(it.created_at) : '—',
			User: [it.user_first_name, it.user_last_name].filter(Boolean).join(' ') || '—',
			Action: it.action
				? String(it.action)
						.toLowerCase()
						.split('_')
						.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
						.join(' ')
				: '—',
			Details: auditDescription(it.details),
			IP: it.ip_address ?? '—'
		}))
	};
}

function formatAuditTime(value: string): string {
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return String(value);
	return d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}

function auditDescription(details: unknown): string {
	if (!details) return '—';
	let parsed: any = details;
	if (typeof details === 'string') {
		try {
			parsed = JSON.parse(details);
		} catch {
			return details;
		}
	}
	return parsed?.description ?? parsed?.reference_number ?? parsed?.invoice_number ?? '—';
}
