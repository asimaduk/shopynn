import { getToken } from 'next-auth/jwt';

function secureCookieFor(request: Request): boolean {
	try {
		return new URL(request.url).protocol === 'https:';
	} catch {
		return process.env.NODE_ENV === 'production';
	}
}

/** Reads the API bearer token from the encrypted Auth.js cookie. Never send this value to the browser. */
export async function readServerApiToken(request: Request): Promise<string | null> {
	const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
	if (!secret) return null;

	const token = await getToken({
		req: request,
		secret,
		secureCookie: secureCookieFor(request)
	});

	return typeof token?.accessToken === 'string' && token.accessToken ? token.accessToken : null;
}
