/**
 * Server-only helpers that carry the real browser IP from Next.js to the Shopynn API.
 * The API re-validates the IP and only trusts it when the shared secret matches.
 */

/** Plausible IPv4 or IPv6 literal. The API applies the strict check (net.isIP). */
const IP_CANDIDATE = /^[0-9a-fA-F:.]{2,45}$/;

export const CLIENT_IP_HEADER = 'X-Client-IP';
export const INTERNAL_PROXY_SECRET_HEADER = 'X-Internal-Proxy-Secret';

/** Headers a browser can set to fake its address. Never forwarded to the API. */
export const CLIENT_IP_SPOOF_HEADERS = [
	'x-client-ip',
	'x-internal-proxy-secret',
	'x-forwarded-for',
	'x-real-ip',
	'x-vercel-forwarded-for'
] as const;

function firstCandidate(raw: string | null): string | null {
	const ip = (raw ?? '').split(',')[0]?.trim() ?? '';
	return ip && IP_CANDIDATE.test(ip) ? ip : null;
}

/**
 * Browser IP from the request the Next.js server received.
 * On Vercel, x-vercel-forwarded-for and x-real-ip are set by the platform edge.
 * x-forwarded-for is the last fallback because a client can prepend values to it.
 */
export function clientIpFromHeaders(headers: Headers | null | undefined): string | null {
	if (!headers) return null;
	return (
		firstCandidate(headers.get('x-vercel-forwarded-for')) ??
		firstCandidate(headers.get('x-real-ip')) ??
		firstCandidate(headers.get('x-forwarded-for'))
	);
}

/**
 * Headers that tell the API the verified browser IP.
 * Empty unless INTERNAL_PROXY_SECRET is configured and an IP was found.
 */
export function internalProxyHeaders(clientIp: string | null | undefined): Record<string, string> {
	const secret = (process.env.INTERNAL_PROXY_SECRET || '').trim();
	if (!secret || !clientIp) return {};
	return {
		[CLIENT_IP_HEADER]: clientIp,
		[INTERNAL_PROXY_SECRET_HEADER]: secret
	};
}
