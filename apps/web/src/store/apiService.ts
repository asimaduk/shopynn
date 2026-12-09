import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { BaseQueryFn, FetchArgs, FetchBaseQueryError, FetchBaseQueryMeta } from '@reduxjs/toolkit/query';
import { API_BASE_URL } from '@/utils/apiFetch';
import { getSession, signOut } from 'next-auth/react';
import { signInCallbackUrl } from '@/@auth/signOutUrl';
import { clearStepUpToken, getStepUpToken, requestStepUpToken } from '@/utils/stepUp';

export const globalHeaders: Record<string, string> = {}
let signingOutAfter401 = false;
const SUBSCRIPTION_GATE_CODES = new Set([
	'SUBSCRIPTION_EXPIRED',
	'SUBSCRIPTION_REQUIRED',
	'SUBSCRIPTION_NOT_STARTED',
	'SUBSCRIPTION_INACTIVE',
	'FEATURE_NOT_AVAILABLE',
	'SUBSCRIPTION_FEATURES_UNKNOWN'
]);

/** Quick Vend platform/shop gates — toast only, never send users to /subscription. */
const VAS_ACCESS_GATE_CODES = new Set([
	'VAS_DISABLED',
	'VAS_PLATFORM_DISABLED',
	'VAS_SERVICE_DISABLED'
]);

const rawBaseQuery = fetchBaseQuery({
	baseUrl: API_BASE_URL,
	// Bypass browser HTTP/disk cache. RTK forceRefetch only skips the Redux cache;
	// Chrome will still serve stale GETs without this (Firefox often does not).
	fetchFn: (input, init) =>
		fetch(input, {
			...init,
			cache: init?.cache ?? 'no-store'
		}),
	prepareHeaders: async (headers) => {
		const session = await getSession();
		globalHeaders.Authorization = `Bearer ${session.accessToken}`;

		Object.entries(globalHeaders).forEach(([key, value]) => {
			headers.set(key, value);
		});
		return headers;
	}
});

const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError, object, FetchBaseQueryMeta> = async (
	args,
	api,
	extraOptions
) => {
	if (typeof navigator !== 'undefined' && !navigator.onLine) {
		return {
			error: {
				status: 'FETCH_ERROR',
				error: 'OFFLINE'
			} as FetchBaseQueryError
		};
	}

	const withStepUp = (token: string | null): string | FetchArgs => {
		if (!token) return args;
		const fetchArgs = typeof args === 'string' ? { url: args } : args;
		return {
			...fetchArgs,
			headers: { ...((fetchArgs.headers as Record<string, string>) || {}), 'X-Step-Up-Token': token }
		};
	};

	let result = await rawBaseQuery(withStepUp(getStepUpToken()), api, extraOptions);

	const stepUpCode = String((result.error as FetchBaseQueryError & { data?: any })?.data?.code || '');
	if (result.error?.status === 403 && stepUpCode === 'STEP_UP_REQUIRED' && typeof window !== 'undefined') {
		clearStepUpToken();
		const token = await requestStepUpToken();
		if (!token) {
			return {
				error: {
					status: 403,
					data: { code: 'STEP_UP_CANCELLED', message: 'Cancelled. Confirm the code to continue.' }
				} as FetchBaseQueryError
			};
		}
		result = await rawBaseQuery(withStepUp(token), api, extraOptions);
	}

	// Centralized handling for auth/subscription/feature denials.
	if (result.error && result.error.status === 401 && typeof window !== 'undefined' && !signingOutAfter401) {
		// The API token expired or was revoked (password change, deactivation, sign out everywhere).
		signingOutAfter401 = true;
		void signOut({ callbackUrl: signInCallbackUrl('reason=expired') });
	}
	if (result.error && (result.error.status === 403 || result.error.status === 402)) {
		const data = (result.error as FetchBaseQueryError & { data?: any })?.data;
		const code = String(
			data?.code || data?.error?.code || data?.data?.code || ''
		).toUpperCase();
		if (VAS_ACCESS_GATE_CODES.has(code)) {
			api.dispatch({
				type: 'fuseMessage/showMessage',
				payload: {
					variant: 'warning',
					autoHideDuration: 5000,
					message:
						code === 'VAS_PLATFORM_DISABLED'
							? 'Quick Vend is temporarily unavailable.'
							: code === 'VAS_SERVICE_DISABLED'
								? 'That Quick Vend service is not enabled for your shop.'
								: 'Quick Vend is not enabled for your shop.'
				}
			});
		} else if (SUBSCRIPTION_GATE_CODES.has(code)) {
			api.dispatch(
				{
					type: 'fuseMessage/showMessage',
					payload: {
						variant: 'warning',
						autoHideDuration: 5000,
						message: code === 'FEATURE_NOT_AVAILABLE'
							? 'This feature is not included in your current plan. Review plans to upgrade.'
							: 'Subscription access is required to continue. Activate your plan to unlock Shopynn.'
					}
				}
			);
			if (
				typeof window !== 'undefined' &&
				!window.location.pathname.startsWith('/apps/profile') &&
				!window.location.pathname.startsWith('/subscription')
			) {
				window.setTimeout(() => {
					if (
						!window.location.pathname.startsWith('/apps/profile') &&
						!window.location.pathname.startsWith('/subscription')
					) {
						window.location.assign('/subscription');
					}
				}, 400);
			}
		}
	}

	// console.log('API RESULT',result);
	// console.log('api url',result.meta.request.url);
	if((result.data?.['status'] === 200) || (result.data?.['data'])) {
		return {data: result.data?.['data']};
	}
	
	return result;
};

export const apiService = createApi({
	baseQuery,
	refetchOnReconnect: true,
	endpoints: () => ({}),
	reducerPath: 'apiService'
});

export default apiService;
