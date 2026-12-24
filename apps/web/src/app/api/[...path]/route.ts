import { NextRequest, NextResponse } from 'next/server';
import { readServerApiToken } from '@auth/serverApiToken';
import { SHOPYNN_REQUEST_HEADER } from '@/utils/apiFetch';
import {
	CLIENT_IP_SPOOF_HEADERS,
	clientIpFromHeaders,
	internalProxyHeaders
} from '@/utils/clientIp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PUBLIC_PREFIXES = [
	'images',
	'platform-articles/public/',
	'public/',
	'app-versions/check'
];

/** Browser calls that must work before a shop session exists. */
const PUBLIC_MUTATIONS = new Set(['users/forgot-password']);

const HOP_BY_HOP = new Set([
	'connection',
	'keep-alive',
	'proxy-authenticate',
	'proxy-authorization',
	'te',
	'trailers',
	'transfer-encoding',
	'upgrade',
	'host',
	'cookie',
	'authorization',
	'content-length'
]);

function serverApiOrigin(): string {
	const raw =
		process.env.API_BASE_URL ||
		process.env.NEXT_PUBLIC_API_BASE_URL ||
		(process.env.NODE_ENV === 'development'
			? `http://127.0.0.1:${process.env.NEXT_PUBLIC_PORT || 4001}`
			: 'https://api.shopynn.app');
	return String(raw).replace(/\/$/, '').replace(/\/api$/, '');
}

function isPublicPath(path: string, method: string): boolean {
	if (method !== 'GET' && method !== 'HEAD') return false;
	return PUBLIC_PREFIXES.some((prefix) => path === prefix.replace(/\/$/, '') || path.startsWith(prefix));
}

function sameOrigin(request: NextRequest): boolean {
	const host = request.headers.get('host');
	if (!host) return false;
	const origin = request.headers.get('origin');
	if (origin) {
		try {
			return new URL(origin).host === host;
		} catch {
			return false;
		}
	}
	const referer = request.headers.get('referer');
	if (!referer) return false;
	try {
		return new URL(referer).host === host;
	} catch {
		return false;
	}
}

async function proxy(request: NextRequest, pathParts: string[]) {
	const path = pathParts.map((part) => decodeURIComponent(part)).join('/');
	if (!path || path.includes('..') || path.startsWith('auth/') || path === 'auth') {
		return NextResponse.json({ error: 'Not found.' }, { status: 404 });
	}

	const method = request.method.toUpperCase();
	const mutating = method !== 'GET' && method !== 'HEAD';
	if (mutating) {
		if (request.headers.get(SHOPYNN_REQUEST_HEADER) !== '1' || !sameOrigin(request)) {
			return NextResponse.json({ error: 'Request blocked.' }, { status: 403 });
		}
	}

	const publicPath = isPublicPath(path, method) || (mutating && PUBLIC_MUTATIONS.has(path));
	const accessToken = publicPath ? null : await readServerApiToken(request);
	if (!publicPath && !accessToken) {
		return NextResponse.json({ error: 'Access denied. No token.', code: 'SESSION_EXPIRED' }, { status: 401 });
	}

	const target = new URL(`${serverApiOrigin()}/api/${path}`);
	target.search = request.nextUrl.search;

	const headers = new Headers();
	request.headers.forEach((value, key) => {
		if (!HOP_BY_HOP.has(key.toLowerCase())) headers.set(key, value);
	});
	headers.delete('authorization');
	headers.delete('cookie');
	// Browser-supplied IP headers are never trusted; only the verified IP below reaches the API.
	for (const spoofed of CLIENT_IP_SPOOF_HEADERS) headers.delete(spoofed);
	const clientIp = clientIpFromHeaders(request.headers);
	for (const [key, value] of Object.entries(internalProxyHeaders(clientIp))) headers.set(key, value);
	if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);

	const body = mutating ? await request.arrayBuffer() : undefined;
	let upstream: Response;
	try {
		upstream = await fetch(target, {
			method,
			headers,
			body: body && body.byteLength > 0 ? body : undefined,
			cache: 'no-store',
			redirect: 'manual'
		});
	} catch {
		return NextResponse.json({ error: 'Shopynn API is unavailable.' }, { status: 502 });
	}

	const responseHeaders = new Headers();
	upstream.headers.forEach((value, key) => {
		const lower = key.toLowerCase();
		// fetch may already decode the body, so length and encoding must not be copied through.
		if (HOP_BY_HOP.has(lower) || lower === 'set-cookie' || lower === 'content-encoding') return;
		responseHeaders.set(key, value);
	});
	responseHeaders.set('cache-control', 'private, no-store');

	return new NextResponse(upstream.body, {
		status: upstream.status,
		headers: responseHeaders
	});
}

type RouteContext = { params: Promise<{ path: string[] }> };

async function handle(request: NextRequest, context: RouteContext) {
	const { path } = await context.params;
	return proxy(request, path || []);
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const HEAD = handle;
