import apiFetch from '@/utils/apiFetch';
import { internalProxyHeaders } from '@/utils/clientIp';

/**
 * Login user. Runs on the server, so the browser's user agent and verified client IP are forwarded
 * for the signed-in devices list and IP-based rate limits.
 */
export async function authLoginUser(user, browserUserAgent?: string, clientIp?: string | null) {
	return apiFetch('/api/users/login', {
		method: 'POST',
		body: JSON.stringify(user),
		headers: {
			'X-Platform': 'web',
			...internalProxyHeaders(clientIp),
			...(browserUserAgent ? { 'User-Agent': browserUserAgent } : {})
		}
	});
}

/** Completes sign-in after the password step returned an MFA challenge. */
export async function authVerifyMfaLogin(
	mfaToken: string,
	code: string,
	browserUserAgent?: string,
	clientIp?: string | null
) {
	return apiFetch('/api/users/login/mfa', {
		method: 'POST',
		body: JSON.stringify({ mfa_token: mfaToken, code }),
		headers: {
			'X-Platform': 'web',
			...internalProxyHeaders(clientIp),
			...(browserUserAgent ? { 'User-Agent': browserUserAgent } : {})
		}
	});
}

/** One-click public demo: server-side only; never exposes the demo password. */
export async function authEnterDemo(
	browserUserAgent?: string,
	opts?: { captchaToken?: string; clientIp?: string | null }
) {
	const secret = (process.env.DEMO_ENTER_SECRET || '').trim();
	return apiFetch('/api/demo/enter', {
		method: 'POST',
		body: JSON.stringify({
			...(opts?.captchaToken ? { captcha_token: opts.captchaToken } : {})
		}),
		headers: {
			'X-Platform': 'web',
			...(secret ? { 'X-Demo-Enter-Secret': secret } : {}),
			...internalProxyHeaders(opts?.clientIp),
			...(browserUserAgent ? { 'User-Agent': browserUserAgent } : {})
		}
	});
}

/**
 * Request password reset (forgot password). Sends email with reset link.
 */
export async function authForgotPassword(email: string) {
	return apiFetch('/api/users/forgot-password', {
		method: 'POST',
		body: JSON.stringify({ email: email.trim() })
	});
}

/**
 * Reset password when logged in. Body must include `password` (new) and `old_password` (current / temporary login password) — matches `POST /users/reset-password`.
 */
export async function authResetPassword(user) {
	return apiFetch('/api/users/reset-password', {
		method: 'POST',
		body: JSON.stringify(user)
	});
}

/**
 * Get user by email
 */
// export async function authGetDbUserByEmail(email: string): Promise<Response> {
// 	return apiFetch(`/api/mock/auth/user-by-email/${email}`);
// }

export async function authGetUserData(accessToken: string): Promise<Response> {
	return apiFetch(`/api/users/me`, {
		headers: { Authorization: `Bearer ${accessToken}` }
	});
}

/**
 * Create user
 */
// export async function authCreateDbUser(user: PartialDeep<User>) {
// 	return apiFetch('/api/mock/users', {
// 		method: 'POST',
// 		body: JSON.stringify(UserModel(user))
// 	});
// }
