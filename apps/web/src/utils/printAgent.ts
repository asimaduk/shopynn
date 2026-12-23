const STORAGE_KEY = 'shopynn.printAgent';

export const DEFAULT_PRINT_AGENT_HOST = '127.0.0.1';
export const DEFAULT_PRINT_AGENT_PORT = 3001;

export type PrintAgentConfig = {
	host: string;
	port: number;
	/** Pairing code printed by the agent; sent as X-Print-Key. */
	key: string;
	/** 1 prints one receipt. 2 prints a customer copy and a shop copy. */
	copies?: 1 | 2;
};

const DEFAULT_CONFIG: PrintAgentConfig = {
	host: DEFAULT_PRINT_AGENT_HOST,
	port: DEFAULT_PRINT_AGENT_PORT,
	key: '',
	copies: 1
};

export function normalizePrintCopies(raw: unknown): 1 | 2 {
	return Number(raw) === 2 ? 2 : 1;
}

export function normalizePrintAgentHost(raw: unknown): string {
	let host = String(raw || '').trim();
	if (!host) return '';
	host = host.replace(/^https?:\/\//i, '');
	host = host.replace(/\/.*$/, '');
	host = host.replace(/:\d+$/, '');
	return host.trim();
}

export function normalizePrintAgentPort(raw: unknown): number {
	const n = parseInt(String(raw ?? '').trim(), 10);
	if (!Number.isInteger(n) || n < 1 || n > 65535) return DEFAULT_PRINT_AGENT_PORT;
	return n;
}

export function normalizePrintAgentKey(raw: unknown): string {
	return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function loadPrintAgentConfig(): PrintAgentConfig {
	if (typeof window === 'undefined') return { ...DEFAULT_CONFIG };
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return { ...DEFAULT_CONFIG };
		const parsed = JSON.parse(raw) as { host?: string; port?: number | string; key?: string; copies?: number | string };
		return {
			host: normalizePrintAgentHost(parsed.host) || DEFAULT_PRINT_AGENT_HOST,
			port: normalizePrintAgentPort(parsed.port),
			key: normalizePrintAgentKey(parsed.key),
			copies: normalizePrintCopies(parsed.copies)
		};
	} catch {
		return { ...DEFAULT_CONFIG };
	}
}

export function savePrintAgentConfig(config: {
	host?: string;
	port?: number | string;
	key?: string;
	copies?: number | string;
}): PrintAgentConfig {
	const current = loadPrintAgentConfig();
	const next: PrintAgentConfig = {
		host: normalizePrintAgentHost(config.host) || DEFAULT_PRINT_AGENT_HOST,
		port: normalizePrintAgentPort(config.port),
		key: normalizePrintAgentKey(config.key),
		copies: config.copies == null ? current.copies : normalizePrintCopies(config.copies)
	};
	if (typeof window !== 'undefined') {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
	}
	return next;
}

export function getPrintAgentPrintUrl(config?: PrintAgentConfig): string {
	const c = config || loadPrintAgentConfig();
	return `http://${c.host}:${c.port}/print`;
}

export function getPrintAgentHealthUrl(config?: PrintAgentConfig): string {
	const c = config || loadPrintAgentConfig();
	return `http://${c.host}:${c.port}/health`;
}

export function getPrintAgentPairUrl(config?: PrintAgentConfig): string {
	const c = config || loadPrintAgentConfig();
	return `http://${c.host}:${c.port}/pair`;
}

export function printAgentHeaders(
	config?: PrintAgentConfig,
	extra: Record<string, string> = {}
): Record<string, string> {
	const key = normalizePrintAgentKey((config || loadPrintAgentConfig()).key);
	return key ? { ...extra, 'X-Print-Key': key } : { ...extra };
}

type PrintAgentAddressSpace = 'local' | 'loopback';

type PrintAgentRequestInit = RequestInit & {
	targetAddressSpace?: PrintAgentAddressSpace;
};

/** Loopback for this PC; local for another till's LAN IP or .local name. */
export function printAgentAddressSpace(host: string): PrintAgentAddressSpace {
	const normalized = host.replace(/^\[|\]$/g, '').trim().toLowerCase();
	if (
		normalized === 'localhost' ||
		normalized === '::1' ||
		normalized.endsWith('.localhost') ||
		/^127(?:\.\d{1,3}){3}$/.test(normalized)
	) {
		return 'loopback';
	}
	return 'local';
}

/** Fetch the on-prem print agent, marking LAN/loopback so HTTPS pages can reach HTTP printers. */
export function printAgentFetch(url: string, init: RequestInit = {}): Promise<Response> {
	let addressSpace: PrintAgentAddressSpace = 'local';
	try {
		addressSpace = printAgentAddressSpace(new URL(url).hostname);
	} catch {
		addressSpace = 'local';
	}
	const requestInit: PrintAgentRequestInit = {
		...init,
		targetAddressSpace: addressSpace
	};
	return fetch(url, requestInit);
}

/** True once this browser has been paired with a print agent. */
export function hasPairedPrintAgent(): boolean {
	return Boolean(loadPrintAgentConfig().key);
}

export type ThermalPrintResult = { ok: boolean; message: string };

/**
 * Sends a sale to the Shopynn Print agent. Reprints always print one copy marked REPRINT.
 */
export async function sendThermalReceipt(
	order: Record<string, unknown>,
	opts: { reprint?: boolean } = {}
): Promise<ThermalPrintResult> {
	const config = loadPrintAgentConfig();
	try {
		const res = await printAgentFetch(getPrintAgentPrintUrl(config), {
			method: 'POST',
			headers: printAgentHeaders(config, { 'Content-Type': 'application/json' }),
			body: JSON.stringify({
				...order,
				copies: opts.reprint ? 1 : normalizePrintCopies(config.copies),
				reprint: Boolean(opts.reprint)
			})
		});
		const data = (await res.json().catch(() => ({}))) as { status?: number | string; message?: string };
		if (Number(data?.status) === 200 || res.ok) {
			return { ok: true, message: opts.reprint ? 'Receipt reprinted' : 'Print successful' };
		}
		return {
			ok: false,
			message: `Thermal print failed: ${data?.message || res.statusText || 'Check Print agent settings.'}`
		};
	} catch (err) {
		return {
			ok: false,
			message: `Thermal print failed: ${(err as Error)?.message || 'Check Print agent settings.'}`
		};
	}
}

const SHOW_INVOICE_AFTER_SALE_KEY = 'shopynn.showInvoiceAfterSale';

/** Whether New Sale opens the Send invoice window after each sale. Defaults to on. */
export function loadShowInvoiceAfterSale(): boolean {
	if (typeof window === 'undefined') return true;
	return localStorage.getItem(SHOW_INVOICE_AFTER_SALE_KEY) !== '0';
}

export function saveShowInvoiceAfterSale(show: boolean): void {
	if (typeof window === 'undefined') return;
	localStorage.setItem(SHOW_INVOICE_AFTER_SALE_KEY, show ? '1' : '0');
}
