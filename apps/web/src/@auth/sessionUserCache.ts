type CachedUser = {
	expires: number;
	status: number;
	payload: any;
};

const TTL_MS = 60_000;
const cache = new Map<string, CachedUser>();

export function readSessionUserCache(accessToken: string): CachedUser | null {
	const hit = cache.get(accessToken);
	if (!hit) return null;
	if (Date.now() > hit.expires) {
		cache.delete(accessToken);
		return null;
	}
	return hit;
}

export function writeSessionUserCache(accessToken: string, status: number, payload: any) {
	cache.set(accessToken, { expires: Date.now() + TTL_MS, status, payload });
	if (cache.size > 500) {
		const oldest = cache.keys().next().value;
		if (oldest) cache.delete(oldest);
	}
}

export function clearSessionUserCache(accessToken?: string) {
	if (accessToken) cache.delete(accessToken);
	else cache.clear();
}
