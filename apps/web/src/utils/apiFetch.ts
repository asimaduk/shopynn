const explicitApiBase =
	process.env.API_BASE_URL ||
	process.env.NEXT_PUBLIC_API_BASE_URL ||
	(process.env.NEXT_PUBLIC_PORT ? `http://127.0.0.1:${process.env.NEXT_PUBLIC_PORT}` : '');

function serverApiBase(): string {
	if (explicitApiBase) return explicitApiBase.replace(/\/$/, '');
	if (process.env.NODE_ENV === 'development') return 'http://127.0.0.1:4001';
	return (process.env.NEXT_PUBLIC_BASE_URL || '').replace(/\/$/, '');
}

/**
 * Browser calls stay on the dashboard origin and are forwarded by the Next proxy.
 * Server auth calls go straight to the Shopynn API.
 */
export const API_BASE_URL = typeof window === 'undefined' ? serverApiBase() : '';

/** Header the proxy requires on state-changing browser calls. */
export const SHOPYNN_REQUEST_HEADER = 'X-Shopynn-Request';

// Define the types for options and configuration
type FetchOptions = RequestInit;

export class FetchApiError extends Error {
	status: number;

	data: unknown;

	constructor(status: number, data: unknown) {
		super(`FetchApiError: ${status}`);
		this.status = status;
		this.data = data;
	}
}

// Global headers configuration
export const globalHeaders: Record<string, string> = {};

// Function to update global headers
export const setGlobalHeaders = (newHeaders: Record<string, string>) => {
	Object.assign(globalHeaders, newHeaders);
};

export const removeGlobalHeaders = (headerKeys: string[]) => {
	headerKeys.forEach((key) => {
		delete globalHeaders[key];
	});
};

// Main apiFetch function with interceptors and type safety
const apiFetch = async (endpoint: string, options: FetchOptions = {}) => {
	const { headers, ...restOptions } = options;
	const method = restOptions.method || 'GET';
	const browser = typeof window !== 'undefined';

	const config: FetchOptions = {
		...restOptions,
		credentials: restOptions.credentials ?? (browser ? 'include' : 'same-origin'),
		headers: {
			...(method !== 'GET' && !(restOptions.body instanceof FormData) && { 'Content-Type': 'application/json' }),
			...(browser && method !== 'GET' && method !== 'HEAD' ? { [SHOPYNN_REQUEST_HEADER]: '1' } : {}),
			...globalHeaders,
			...headers
		},
		// Default: do not let Chrome serve stale GETs from HTTP/disk cache.
		cache: restOptions.cache ?? 'no-store'
	};

	try {
		const base = browser ? '' : serverApiBase();
		const _url = `${base}${endpoint}`;
		const response = await fetch(_url, config);
		return response;
	} catch (error) {
		throw error;
	}
};

export default apiFetch;
