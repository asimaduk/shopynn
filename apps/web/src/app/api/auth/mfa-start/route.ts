import { NextRequest, NextResponse } from 'next/server';
import { authLoginUser } from '@auth/authApi';
import { SHOPYNN_REQUEST_HEADER } from '@/utils/apiFetch';
import { clientIpFromHeaders } from '@/utils/clientIp';
import { MFA_CHALLENGE_COOKIE, MFA_CHALLENGE_MAX_AGE } from '@/utils/mfaCookie';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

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

/**
 * Password step for web sign-in. When the account requires MFA, the challenge token
 * stays in an HttpOnly cookie and never reaches page scripts. The API token is never returned.
 */
export async function POST(request: NextRequest) {
	if (request.headers.get(SHOPYNN_REQUEST_HEADER) !== '1' || !sameOrigin(request)) {
		return NextResponse.json({ error: 'Request blocked.' }, { status: 403 });
	}

	let body: { email?: string; password?: string } = {};
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
	}

	const email = String(body.email ?? '')
		.trim()
		.toLowerCase();
	const password = String(body.password ?? '');
	if (!email || !password) {
		return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
	}

	const ua = request.headers.get('user-agent') || undefined;
	const res = await authLoginUser({ email, password }, ua, clientIpFromHeaders(request.headers));
	const json = await res.json().catch(() => ({}));

	if (json?.data?.passwordExpired || json?.data?.code === 'PASSWORD_EXPIRED') {
		return NextResponse.json({ passwordExpired: true }, { status: 403 });
	}
	if (json?.status === 403 && json?.data?.isActive === false) {
		return NextResponse.json({ inactive: true }, { status: 403 });
	}
	if (json?.status === 200 && json?.data?.mfaRequired && json?.data?.mfaToken) {
		const response = NextResponse.json({ mfaRequired: true });
		response.cookies.set(MFA_CHALLENGE_COOKIE, String(json.data.mfaToken), {
			httpOnly: true,
			sameSite: 'lax',
			secure: process.env.NODE_ENV === 'production',
			path: '/',
			maxAge: MFA_CHALLENGE_MAX_AGE
		});
		return response;
	}
	if (json?.status === 200 && json?.data?.token) {
		return NextResponse.json({ mfaRequired: false });
	}
	return NextResponse.json({ error: 'Sign in failed.' }, { status: 401 });
}
