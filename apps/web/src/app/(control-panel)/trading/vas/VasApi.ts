import { apiService as api } from 'src/store/apiService';

export type VasService = {
	code: string;
	label: string;
	category: string;
	destinationLabel: string;
	needsInquiry: boolean;
	needsBundles: boolean;
	inquiryRequiresMobile?: boolean;
	inquiryPicksAccount?: boolean;
	vendUsesInquiryBundle?: boolean;
	vendDestinationIsMobile?: boolean;
	destinationIsPhone?: boolean;
};

export type VasInquiryField = {
	key: string;
	label: string;
	value: string;
	amount?: number | null;
};

export type VasInquiryOption = {
	label: string;
	value: string;
	amount?: number | null;
};

export type VasInquiryResult = {
	ok: boolean;
	customerName?: string | null;
	message?: string;
	amountDue?: number | null;
	minAmount?: number | null;
	suggestedAmount?: number | null;
	sessionId?: string | null;
	accountNumber?: string | null;
	fields?: VasInquiryField[];
	options?: VasInquiryOption[];
	data?: unknown;
	service?: {
		code: string;
		label: string;
		inquiryRequiresMobile?: boolean;
		inquiryPicksAccount?: boolean;
		vendUsesInquiryBundle?: boolean;
		vendDestinationIsMobile?: boolean;
	};
};

export type VasCatalog = {
	categories: { code: string; label: string }[];
	services: VasService[];
	configured: boolean;
};

export type VasWallet = {
	id: string;
	tenant_id: string;
	balance: number | string;
	commission_balance?: number | string;
	currency: string;
};

export type VasTransaction = {
	id: string;
	tenant_id: string;
	client_reference: string;
	hubtel_transaction_id?: string | null;
	service_code: string;
	destination: string;
	customer_name?: string | null;
	amount: number | string;
	commission_amount: number | string;
	net_debit: number | string;
	float_debit_amount?: number | string | null;
	bundle_code?: string | null;
	bundle_display?: string | null;
	token?: string | null;
	token_formatted?: string | null;
	status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED';
	failure_message?: string | null;
	refunded_at?: string | null;
	refunded_by?: string | null;
	refund_note?: string | null;
	created_at?: string;
	updated_at?: string;
};

export type VasBundle = {
	display: string;
	value: string;
	amount: number;
};

export type VasDepositRequest = {
	id: string;
	tenant_id: string;
	amount: number | string;
	status: 'PENDING' | 'APPROVED' | 'REJECTED';
	note?: string | null;
	payment_reference?: string | null;
	created_at?: string;
};

export type VasLedgerEntry = {
	id: string;
	entry_type: string;
	amount: number | string;
	balance_before: number | string;
	balance_after: number | string;
	note?: string | null;
	created_at?: string;
};

export type VasCommissionSummary = {
	available: number;
	float_balance: number;
	lifetime_earned: number;
	withdrawn_total: number;
	to_float_total: number;
};

export type VasCommissionWithdrawal = {
	id: string;
	tenant_id: string;
	amount: number | string;
	status: 'PENDING' | 'PAID' | 'REJECTED';
	note?: string | null;
	payout_hint?: string | null;
	review_note?: string | null;
	created_at?: string;
	reviewed_at?: string | null;
};

export type VasTransactionListParams = {
	limit?: number;
	offset?: number;
	status?: string;
	service_code?: string;
	category?: string;
	q?: string;
	from?: string;
	to?: string;
};

export type VasTransactionListResult = {
	items: VasTransaction[];
	total: number;
	limit: number;
	offset: number;
};

export type VasPagedResult<T> = {
	items: T[];
	total: number;
	limit: number;
	offset: number;
};

function asPagedResult<T>(data: unknown): VasPagedResult<T> {
	if (Array.isArray(data)) {
		return {
			items: data as T[],
			total: data.length,
			limit: data.length,
			offset: 0
		};
	}
	const page = (data || {}) as Partial<VasPagedResult<T>>;
	const items = Array.isArray(page.items) ? page.items : [];
	return {
		items,
		total: Number(page.total) || items.length,
		limit: Number(page.limit) || items.length || 50,
		offset: Number(page.offset) || 0
	};
}

const VasApi = api
	.enhanceEndpoints({
		addTagTypes: [
			'VasWallet',
			'VasTransaction',
			'VasDeposit',
			'VasLedger',
			'VasCommission',
			'VasCommissionWithdrawal'
		]
	})
	.injectEndpoints({
		endpoints: (build) => ({
			getVasCatalog: build.query<VasCatalog, void>({
				query: () => ({ url: '/api/vas/catalog' })
			}),
			getVasWallet: build.query<VasWallet, void>({
				query: () => ({ url: '/api/vas/wallet' }),
				providesTags: ['VasWallet']
			}),
			listVasLedger: build.query<
				VasPagedResult<VasLedgerEntry>,
				{ limit?: number; offset?: number } | void
			>({
				query: (arg) => ({
					url: '/api/vas/wallet/ledger',
					params: arg || undefined
				}),
				transformResponse: (data: unknown) => asPagedResult<VasLedgerEntry>(data),
				providesTags: ['VasLedger']
			}),
			inquireVas: build.query<
				VasInquiryResult,
				{ service_code: string; destination: string; mobile?: string }
			>({
				query: (params) => ({ url: '/api/vas/inquire', params })
			}),
			listVasBundles: build.query<
				{ ok: boolean; bundles: VasBundle[]; message?: string },
				{ service_code: string; destination: string }
			>({
				query: (params) => ({ url: '/api/vas/bundles', params })
			}),
			vendVas: build.mutation<
				{
					transaction: VasTransaction;
					warning?: string;
					message?: string;
					hubtel?: unknown;
				},
				{
					service_code: string;
					destination: string;
					amount: number;
					bundle_code?: string;
					bundle_display?: string;
					customer_name?: string;
					session_id?: string;
					min_amount?: number;
				}
			>({
				query: (body) => ({ url: '/api/vas/vend', method: 'POST', body }),
				invalidatesTags: ['VasWallet', 'VasTransaction', 'VasLedger', 'VasCommission']
			}),
			listVasTransactions: build.query<
				VasTransactionListResult,
				VasTransactionListParams | void
			>({
				query: (arg) => ({
					url: '/api/vas/transactions',
					params: arg || undefined
				}),
				transformResponse: (data: unknown): VasTransactionListResult => {
					if (Array.isArray(data)) {
						return {
							items: data as VasTransaction[],
							total: data.length,
							limit: data.length,
							offset: 0
						};
					}
					const page = (data || {}) as Partial<VasTransactionListResult>;
					const items = Array.isArray(page.items) ? page.items : [];
					return {
						items,
						total: Number(page.total) || items.length,
						limit: Number(page.limit) || items.length || 50,
						offset: Number(page.offset) || 0
					};
				},
				providesTags: ['VasTransaction']
			}),
			getVasTransaction: build.query<VasTransaction, string>({
				query: (id) => ({ url: `/api/vas/transactions/${id}` }),
				providesTags: (_r, _e, id) => [{ type: 'VasTransaction', id }]
			}),
			refreshVasTransactionStatus: build.mutation<
				{ transaction: VasTransaction; stillPending?: boolean },
				string
			>({
				query: (id) => ({
					url: `/api/vas/transactions/${id}/status`,
					method: 'GET'
				}),
				invalidatesTags: ['VasWallet', 'VasTransaction', 'VasLedger', 'VasCommission']
			}),
			createVasDepositRequest: build.mutation<
				VasDepositRequest,
				{ amount: number; note?: string; payment_reference?: string }
			>({
				query: (body) => ({
					url: '/api/vas/wallet/deposit-requests',
					method: 'POST',
					body
				}),
				invalidatesTags: ['VasDeposit']
			}),
			listVasDepositRequests: build.query<
				VasPagedResult<VasDepositRequest>,
				{ limit?: number; offset?: number; status?: string } | void
			>({
				query: (arg) => ({
					url: '/api/vas/wallet/deposit-requests',
					params: arg || undefined
				}),
				transformResponse: (data: unknown) => asPagedResult<VasDepositRequest>(data),
				providesTags: ['VasDeposit']
			}),
			getVasCommissionSummary: build.query<VasCommissionSummary, void>({
				query: () => ({ url: '/api/vas/commissions/summary' }),
				providesTags: ['VasCommission', 'VasWallet']
			}),
			listVasCommissionEarnings: build.query<
				VasTransactionListResult,
				{ limit?: number; offset?: number } | void
			>({
				query: (arg) => ({
					url: '/api/vas/commissions/earnings',
					params: arg || undefined
				}),
				transformResponse: (data: unknown) => asPagedResult<VasTransaction>(data),
				providesTags: ['VasCommission', 'VasTransaction']
			}),
			transferVasCommissionToFloat: build.mutation<
				{ transferred: number; wallet: VasWallet; replayed?: boolean },
				{ amount: number; note?: string; idempotency_key: string }
			>({
				query: (body) => ({
					url: '/api/vas/commissions/to-float',
					method: 'POST',
					body
				}),
				invalidatesTags: ['VasWallet', 'VasLedger', 'VasCommission']
			}),
			createVasCommissionWithdrawal: build.mutation<
				VasCommissionWithdrawal,
				{ amount: number; note?: string; payout_hint?: string }
			>({
				query: (body) => ({
					url: '/api/vas/commissions/withdrawals',
					method: 'POST',
					body
				}),
				invalidatesTags: ['VasCommission', 'VasCommissionWithdrawal', 'VasWallet', 'VasLedger']
			}),
			listVasCommissionWithdrawals: build.query<
				VasPagedResult<VasCommissionWithdrawal>,
				{ limit?: number; offset?: number; status?: string } | void
			>({
				query: (arg) => ({
					url: '/api/vas/commissions/withdrawals',
					params: arg || undefined
				}),
				transformResponse: (data: unknown) => asPagedResult<VasCommissionWithdrawal>(data),
				providesTags: ['VasCommissionWithdrawal']
			}),
			listAdminVasCommissionWithdrawals: build.query<
				VasPagedResult<VasCommissionWithdrawal>,
				{ status?: string; tenant_id?: string; limit?: number; offset?: number } | void
			>({
				query: (arg) => ({
					url: '/api/vas/admin/commission-withdrawals',
					params: arg || undefined
				}),
				transformResponse: (data: unknown) => asPagedResult<VasCommissionWithdrawal>(data),
				providesTags: ['VasCommissionWithdrawal']
			}),
			payAdminVasCommissionWithdrawal: build.mutation<
				VasCommissionWithdrawal,
				{ id: string; note?: string }
			>({
				query: ({ id, note }) => ({
					url: `/api/vas/admin/commission-withdrawals/${id}/pay`,
					method: 'POST',
					body: note ? { note } : {}
				}),
				invalidatesTags: ['VasCommissionWithdrawal']
			}),
			rejectAdminVasCommissionWithdrawal: build.mutation<
				VasCommissionWithdrawal,
				{ id: string; note?: string }
			>({
				query: ({ id, note }) => ({
					url: `/api/vas/admin/commission-withdrawals/${id}/reject`,
					method: 'POST',
					body: note ? { note } : {}
				}),
				invalidatesTags: ['VasCommissionWithdrawal', 'VasWallet', 'VasCommission']
			}),
			adminRefundVasTransaction: build.mutation<
				{
					transaction: VasTransaction;
					float_credited: number;
					commission_clawed: number;
					commission_shortfall: number;
				},
				{ id: string; note: string }
			>({
				query: ({ id, note }) => ({
					url: `/api/vas/admin/transactions/${id}/refund`,
					method: 'POST',
					body: { note }
				}),
				invalidatesTags: ['VasTransaction', 'VasWallet', 'VasLedger', 'VasCommission']
			})
		}),
		overrideExisting: false
	});

export const {
	useGetVasCatalogQuery,
	useGetVasWalletQuery,
	useListVasLedgerQuery,
	useLazyInquireVasQuery,
	useLazyListVasBundlesQuery,
	useVendVasMutation,
	useListVasTransactionsQuery,
	useGetVasTransactionQuery,
	useLazyGetVasTransactionQuery,
	useRefreshVasTransactionStatusMutation,
	useCreateVasDepositRequestMutation,
	useListVasDepositRequestsQuery,
	useGetVasCommissionSummaryQuery,
	useListVasCommissionEarningsQuery,
	useTransferVasCommissionToFloatMutation,
	useCreateVasCommissionWithdrawalMutation,
	useListVasCommissionWithdrawalsQuery,
	useListAdminVasCommissionWithdrawalsQuery,
	usePayAdminVasCommissionWithdrawalMutation,
	useRejectAdminVasCommissionWithdrawalMutation,
	useAdminRefundVasTransactionMutation
} = VasApi;

export default VasApi;
