import { apiService as api } from 'src/store/apiService';

export const tenantsDirectoryTagTypes = ['tenantsDirectory'] as const;

export type TenantDirectoryRow = {
	id: string;
	name: string | null;
	organization: string | null;
	phone: string | null;
	email: string | null;
	city: string | null;
	state: string | null;
	country: string | null;
	address: string | null;
	/** Users in this tenant who have a merchants row (partners registered on the same business). */
	merchant_count?: number;
	subscription_id: string | null;
	created_at?: string;
	updated_at?: string;
	subscription_name?: string | null;
	subscription_status?: string | null;
	subscription_amount?: string | number | null;
	subscription_start_at?: string | null;
	subscription_end_at?: string | null;
	industry_name?: string | null;
	user_count?: number;
	warehouse_count?: number;
	last_sale_at?: string | null;
	sale_count?: number;
	last_login_at?: string | null;
	last_seen_at?: string | null;
	has_first_sale?: boolean;
	owner_email?: string | null;
	owner_phone?: string | null;
	owner_name?: string | null;
	latest_reason_tag?: string | null;
	latest_contacted_at?: string | null;
};

export type EngagementReasonTag = { id: string; label: string };
export type EngagementSegment = { id: string; label: string; description: string };

export type InactiveTenantRow = TenantDirectoryRow & {
	activity_segments?: string[];
	primary_segment?: string | null;
	last_activity_at?: string | null;
};

export type InactiveTenantsResponse = {
	thresholds: {
		quiet_days: number;
		cold_login_days: number;
		expiring_days: number;
		expired_recent_days: number;
	};
	segments: EngagementSegment[];
	reason_tags: EngagementReasonTag[];
	counts: Record<string, number>;
	tenants: InactiveTenantRow[];
};

export type TenantEngagementNote = {
	id: string;
	tenant_id: string;
	reason_tag: string;
	note?: string | null;
	contact_channel?: string | null;
	contacted_at: string;
	created_by?: string | null;
	created_by_first_name?: string | null;
	created_by_last_name?: string | null;
	created_at?: string;
};

export type TenantDirectoryDetailPayment = {
	id: string;
	amount: number | null;
	payment_method_type: string | null;
	transaction_ref: string | null;
	status: string | null;
	created_at: string | null;
};

export type VasTenantAccess = {
	enabled: boolean;
	services: Record<string, boolean>;
};

export type VasServiceOption = {
	code: string;
	label: string;
	category: string;
};

export type TenantDirectoryDetail = {
	tenant: TenantDirectoryRow & Record<string, unknown> & {
		settings?: {
			vas?: VasTenantAccess;
			[key: string]: unknown;
		};
	};
	subscription: {
		id: string;
		name: string | null;
		description: string | null;
		amount: number | null;
		billing_interval: string | null;
		status: string | null;
		start_at: string | null;
		end_at: string | null;
		features: string | null;
		created_at: string | null;
		updated_at: string | null;
	} | null;
	recentPayments: TenantDirectoryDetailPayment[];
	vas_service_options?: VasServiceOption[];
	serving_merchant?: {
		id: string;
		first_name?: string | null;
		last_name?: string | null;
		email?: string | null;
		phone?: string | null;
	} | null;
	assignment_history?: {
		id: string;
		merchant_id: string | null;
		previous_merchant_id: string | null;
		reason: string | null;
		created_at: string;
		merchant_first_name?: string | null;
		merchant_last_name?: string | null;
		merchant_email?: string | null;
	}[];
};

const TenantsDirectoryApi = api
	.enhanceEndpoints({ addTagTypes: tenantsDirectoryTagTypes })
	.injectEndpoints({
		endpoints: (build) => ({
			getTenantsDirectoryList: build.query<{ tenants: TenantDirectoryRow[] }, { q?: string } | void>({
				query: (arg) => ({
					url: '/api/tenants/admin/list',
					params: arg && typeof arg === 'object' && arg.q ? { q: arg.q } : undefined
				}),
				providesTags: ['tenantsDirectory']
			}),
			getInactiveTenants: build.query<
				InactiveTenantsResponse,
				{ segment?: string; q?: string; quiet_days?: number } | void
			>({
				query: (arg) => ({
					url: '/api/tenants/admin/inactive',
					params:
						arg && typeof arg === 'object'
							? {
									segment: arg.segment || undefined,
									q: arg.q || undefined,
									quiet_days: arg.quiet_days || undefined
								}
							: undefined
				}),
				transformResponse: (raw: any): InactiveTenantsResponse => {
					const data = raw?.data ?? raw;
					return {
						thresholds: data?.thresholds ?? {
							quiet_days: 14,
							cold_login_days: 14,
							expiring_days: 3,
							expired_recent_days: 14
						},
						segments: Array.isArray(data?.segments) ? data.segments : [],
						reason_tags: Array.isArray(data?.reason_tags) ? data.reason_tags : [],
						counts: data?.counts ?? {},
						tenants: Array.isArray(data?.tenants) ? data.tenants : Array.isArray(data) ? data : []
					};
				},
				providesTags: ['tenantsDirectory']
			}),
			getTenantEngagementNotes: build.query<TenantEngagementNote[], string>({
				query: (tenantId) => ({ url: `/api/tenants/admin/${tenantId}/engagement-notes` }),
				transformResponse: (raw: any) =>
					Array.isArray(raw) ? raw : raw?.data ?? raw?.notes ?? raw?.list ?? [],
				providesTags: ['tenantsDirectory']
			}),
			createTenantEngagementNote: build.mutation<
				TenantEngagementNote,
				{
					tenantId: string;
					reason_tag: string;
					note?: string;
					contact_channel?: string;
					contacted_at?: string;
				}
			>({
				query: ({ tenantId, ...body }) => ({
					url: `/api/tenants/admin/${tenantId}/engagement-notes`,
					method: 'POST',
					body
				}),
				invalidatesTags: ['tenantsDirectory']
			}),
			getTenantDirectoryDetail: build.query<TenantDirectoryDetail, string>({
				query: (id) => ({ url: `/api/tenants/admin/${id}` }),
				providesTags: ['tenantsDirectory']
			}),
			getAdminTenantSettlementSummary: build.query<
				{
					digital_collected: number;
					settled_paid: number;
					pending_settlements: number;
					available_balance: number;
					currency: string;
				},
				string
			>({
				query: (tenantId) => ({ url: `/api/tenants/admin/${tenantId}/settlements/summary` })
			}),
			getAdminTenantSettlements: build.query<any[], string>({
				query: (tenantId) => ({ url: `/api/tenants/admin/${tenantId}/settlements` }),
				transformResponse: (raw: any) => (Array.isArray(raw) ? raw : raw?.items ?? raw?.list ?? raw?.data ?? [])
			}),
			createAdminTenantSettlement: build.mutation<any, { tenantId: string; amount: number; note?: string }>({
				query: ({ tenantId, ...body }) => ({
					url: `/api/tenants/admin/${tenantId}/settlements`,
					method: 'POST',
					body
				}),
				invalidatesTags: ['tenantsDirectory']
			}),
			markAdminSettlementPaid: build.mutation<any, { id: string; payout_reference?: string; note?: string }>({
				query: ({ id, ...body }) => ({
					url: `/api/tenants/admin/settlements/${id}/mark-paid`,
					method: 'PATCH',
					body
				}),
				invalidatesTags: ['tenantsDirectory']
			}),
			markAdminSettlementFailed: build.mutation<any, { id: string; reason?: string }>({
				query: ({ id, reason }) => ({
					url: `/api/tenants/admin/settlements/${id}/mark-failed`,
					method: 'PATCH',
					body: { reason }
				}),
				invalidatesTags: ['tenantsDirectory']
			}),
			listAdminWithdrawalRequests: build.query<any[], { status?: string } | void>({
				query: (arg) => ({
					url: '/api/tenants/admin/withdrawals',
					params: arg && typeof arg === 'object' && arg.status ? { status: arg.status } : undefined
				})
			}),
			approveAdminSettlement: build.mutation<any, string>({
				query: (id) => ({ url: `/api/tenants/admin/settlements/${id}/approve`, method: 'PATCH' }),
				invalidatesTags: ['tenantsDirectory']
			}),
			rejectAdminSettlement: build.mutation<any, { id: string; reason?: string }>({
				query: ({ id, reason }) => ({
					url: `/api/tenants/admin/settlements/${id}/reject`,
					method: 'PATCH',
					body: { reason }
				}),
				invalidatesTags: ['tenantsDirectory']
			}),
			assignTenantServingMerchant: build.mutation<
				{
					tenant_id: string;
					serving_merchant_id: string | null;
					previous_merchant_id: string | null;
					unchanged?: boolean;
				},
				{ tenantId: string; merchant_id: string | null; reason?: string }
			>({
				query: ({ tenantId, ...body }) => ({
					url: `/api/tenants/admin/${tenantId}/serving-merchant`,
					method: 'PUT',
					body
				}),
				invalidatesTags: ['tenantsDirectory']
			}),
			sendAdminTenantEmailOtp: build.mutation<
				{ email: string; expires_in_seconds: number },
				{ tenantId: string; email: string }
			>({
				query: ({ tenantId, email }) => ({
					url: `/api/tenants/admin/${tenantId}/company-contact/email/send-otp`,
					method: 'POST',
					body: { email }
				})
			}),
			verifyAdminTenantEmailOtp: build.mutation<
				{ email: string; verification_token: string },
				{ tenantId: string; email: string; otp: string }
			>({
				query: ({ tenantId, email, otp }) => ({
					url: `/api/tenants/admin/${tenantId}/company-contact/email/verify`,
					method: 'POST',
					body: { email, otp }
				})
			}),
			sendAdminTenantPhoneOtp: build.mutation<
				{ phone: string; expires_in_seconds: number; sms_sent?: boolean },
				{ tenantId: string; phone: string }
			>({
				query: ({ tenantId, phone }) => ({
					url: `/api/tenants/admin/${tenantId}/company-contact/phone/send-otp`,
					method: 'POST',
					body: { phone }
				})
			}),
			verifyAdminTenantPhoneOtp: build.mutation<
				{ phone: string; verification_token: string },
				{ tenantId: string; phone: string; otp: string }
			>({
				query: ({ tenantId, phone, otp }) => ({
					url: `/api/tenants/admin/${tenantId}/company-contact/phone/verify`,
					method: 'POST',
					body: { phone, otp }
				})
			}),
			updateAdminCompanyInfo: build.mutation<
				Record<string, unknown>,
				{
					tenantId: string;
					name?: string;
					organization?: string;
					phone?: string;
					email?: string;
					address?: string;
					website?: string;
					email_verification_token?: string;
					phone_verification_token?: string;
				}
			>({
				query: ({ tenantId, ...body }) => ({
					url: `/api/tenants/admin/${tenantId}/company-info`,
					method: 'PUT',
					body
				}),
				invalidatesTags: ['tenantsDirectory']
			}),
			updateTenantVasAccess: build.mutation<
				{
					tenant_id: string;
					name: string;
					vas: VasTenantAccess;
					vas_service_options: VasServiceOption[];
				},
				{ tenantId: string; enabled: boolean; services?: Record<string, boolean> }
			>({
				query: ({ tenantId, ...body }) => ({
					url: `/api/tenants/admin/${tenantId}/vas-access`,
					method: 'PUT',
					body
				}),
				invalidatesTags: ['tenantsDirectory']
			})
		}),
		overrideExisting: false
	});

export default TenantsDirectoryApi;

export const {
	useGetTenantsDirectoryListQuery,
	useGetInactiveTenantsQuery,
	useGetTenantEngagementNotesQuery,
	useCreateTenantEngagementNoteMutation,
	useGetTenantDirectoryDetailQuery,
	useLazyGetTenantDirectoryDetailQuery,
	useGetAdminTenantSettlementSummaryQuery,
	useGetAdminTenantSettlementsQuery,
	useCreateAdminTenantSettlementMutation,
	useMarkAdminSettlementPaidMutation,
	useMarkAdminSettlementFailedMutation,
	useListAdminWithdrawalRequestsQuery,
	useApproveAdminSettlementMutation,
	useRejectAdminSettlementMutation,
	useAssignTenantServingMerchantMutation,
	useUpdateAdminCompanyInfoMutation,
	useUpdateTenantVasAccessMutation,
	useSendAdminTenantEmailOtpMutation,
	useVerifyAdminTenantEmailOtpMutation,
	useSendAdminTenantPhoneOtpMutation,
	useVerifyAdminTenantPhoneOtpMutation
} = TenantsDirectoryApi;
