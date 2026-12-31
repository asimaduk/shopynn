import { apiService as api } from 'src/store/apiService';

export type MeResponse = {
	first_name?: string;
	last_name?: string;
	email?: string;
	phone?: string;
	warehouse_id?: string;
	warehouse_name?: string;
	company?: {
		name?: string | null;
		address?: string | null;
		phone?: string | null;
		email?: string | null;
		industry?: string | null;
		organization?: string | null;
	};
	settings?: {
		roles?: { name?: string }[];
		permissions?: { code?: string }[];
	};
};

export type MePreferences = Record<string, any>;

export type MtdSales = {
	totalSales?: number;
	transactionsCount?: number;
};

export type UserSession = {
	id: string;
	device_name?: string | null;
	platform?: string | null;
	app_version?: string | null;
	ip?: string | null;
	user_agent?: string | null;
	created_at: string;
	last_seen_at: string;
	current: boolean;
};

const ProfileApi = api.enhanceEndpoints({ addTagTypes: ['user_sessions', 'MePreferences', 'user_mfa'] }).injectEndpoints({
	endpoints: (build) => ({
		getMe: build.query<MeResponse | null, void>({
			query: () => ({ url: '/api/users/me' })
		}),
		getMePreferences: build.query<MePreferences | null, void>({
			query: () => ({ url: '/api/users/me/preferences' }),
			providesTags: ['MePreferences']
		}),
		updateMePreferences: build.mutation<any, any>({
			query: (body) => ({ url: '/api/users/me/preferences', method: 'PUT', body }),
			invalidatesTags: ['MePreferences']
		}),
		updateProfileUser: build.mutation<any, { id: string; body: any }>({
			query: ({ id, body }) => ({ url: `/api/users/${id}`, method: 'PUT', body })
		}),
		uploadMyProfileImage: build.mutation<any, File>({
			queryFn: async (file, _apiCtx, _extra, baseQuery) => {
				const form = new FormData();
				form.append('image', file);
				const result = await baseQuery({ url: '/api/users/me/profile-image', method: 'POST', body: form });
				if (result.error) {
					const data = result.error.data as { message?: string; status?: number } | undefined;
					return {
						error: {
							...result.error,
							data: {
								...(typeof data === 'object' && data ? data : {}),
								message:
									data?.message ||
									(result.error.status === 503
										? 'File uploads require S3 configuration.'
										: 'Failed to upload profile image.')
							}
						}
					};
				}
				const body = result.data as { status?: number; message?: string; data?: unknown } | undefined;
				if (body && typeof body === 'object' && body.status && body.status !== 200) {
					return {
						error: {
							status: body.status,
							data: { message: body.message || 'Failed to upload profile image.' }
						}
					};
				}
				return { data: (body as any)?.data ?? result.data };
			}
		}),
		removeMyProfileImage: build.mutation<any, void>({
			query: () => ({ url: '/api/users/me/profile-image', method: 'DELETE' })
		}),
		getMyMtdSales: build.query<MtdSales | null, void>({
			query: () => ({ url: '/api/sales/me/mtd-total' })
		}),
		getMySessions: build.query<UserSession[], void>({
			query: () => ({ url: '/api/users/me/sessions' }),
			providesTags: ['user_sessions']
		}),
		revokeMySession: build.mutation<unknown, string>({
			query: (id) => ({ url: `/api/users/me/sessions/${encodeURIComponent(id)}`, method: 'DELETE' }),
			invalidatesTags: ['user_sessions']
		}),
		revokeMyOtherSessions: build.mutation<unknown, void>({
			query: () => ({ url: '/api/users/me/sessions/revoke-others', method: 'POST' }),
			invalidatesTags: ['user_sessions']
		}),
		/** Logged-in password change (requires current permanent password). */
		resetMyPassword: build.mutation<
			unknown,
			{ old_password: string; password: string }
		>({
			query: (body) => ({
				url: '/api/users/reset-password',
				method: 'POST',
				body
			})
		}),
		getMyMfa: build.query<
			{ enabled: boolean; available: boolean; recovery_codes_remaining: number },
			void
		>({
			query: () => ({ url: '/api/users/me/mfa' }),
			providesTags: ['user_mfa']
		}),
		startMyMfaSetup: build.mutation<
			{ secret: string; otpauth_url: string; qr_data_url: string; expires_in_minutes: number },
			void
		>({
			query: () => ({ url: '/api/users/me/mfa/setup', method: 'POST' })
		}),
		enableMyMfa: build.mutation<{ enabled: boolean; recovery_codes: string[] }, { code: string }>({
			query: (body) => ({ url: '/api/users/me/mfa/enable', method: 'POST', body }),
			invalidatesTags: ['user_mfa']
		}),
		disableMyMfa: build.mutation<{ enabled: boolean }, { password: string; code: string }>({
			query: (body) => ({ url: '/api/users/me/mfa/disable', method: 'POST', body }),
			invalidatesTags: ['user_mfa']
		})
	}),
	overrideExisting: false
});

export const {
	useGetMeQuery,
	useGetMePreferencesQuery,
	useUpdateMePreferencesMutation,
	useUpdateProfileUserMutation,
	useUploadMyProfileImageMutation,
	useRemoveMyProfileImageMutation,
	useGetMyMtdSalesQuery,
	useGetMySessionsQuery,
	useRevokeMySessionMutation,
	useRevokeMyOtherSessionsMutation,
	useResetMyPasswordMutation,
	useGetMyMfaQuery,
	useStartMyMfaSetupMutation,
	useEnableMyMfaMutation,
	useDisableMyMfaMutation
} = ProfileApi;

export default ProfileApi;

