import { apiService as api } from 'src/store/apiService';

export type PosShift = {
	id: string;
	tenant_id?: string;
	warehouse_id: string;
	register_code: string;
	status: 'open' | 'closed';
	opening_float?: number | string;
	opened_at?: string;
	closed_at?: string | null;
	opened_by_name?: string;
	closed_by_name?: string;
	warehouse_name?: string;
	expected_cash?: number | string | null;
	closing_counted_cash?: number | string | null;
	cash_variance?: number | string | null;
};

export type PosShiftZReport = {
	shift: PosShift;
	sale_count: number;
	sales_total: number;
	discount_total: number;
	payments_by_method: { method: string; total: number }[];
	cash_sales: number;
	cash_out: number;
	opening_float: number;
	expected_cash: number;
	counted_cash: number | null;
	cash_variance: number | null;
};

const PosShiftsApi = api
	.enhanceEndpoints({ addTagTypes: ['PosShift'] })
	.injectEndpoints({
		endpoints: (build) => ({
			getCurrentPosShift: build.query<
				PosShift | null,
				{ warehouse_id: string; register_code?: string } | undefined
			>({
				query: (arg) => ({
					url: '/api/pos/shifts/current',
					params:
						arg && arg.warehouse_id
							? {
									warehouse_id: arg.warehouse_id,
									...(arg.register_code ? { register_code: arg.register_code } : {})
								}
							: undefined
				}),
				providesTags: ['PosShift']
			}),
			listPosShifts: build.query<
				PosShift[],
				{ warehouse_id?: string; status?: string; q?: string; from?: string; to?: string; limit?: number; offset?: number } | void
			>({
				query: (arg) => ({
					url: '/api/pos/shifts',
					params: arg || undefined
				}),
				transformResponse: (response: PosShift[] | { items?: PosShift[] }) =>
					Array.isArray(response) ? response : Array.isArray(response?.items) ? response.items : [],
				providesTags: ['PosShift']
			}),
			openPosShift: build.mutation<
				PosShift,
				{ warehouse_id: string; register_code?: string; opening_float?: number; notes?: string }
			>({
				query: (body) => ({
					url: '/api/pos/shifts/open',
					method: 'POST',
					body
				}),
				invalidatesTags: ['PosShift']
			}),
			closePosShift: build.mutation<
				PosShiftZReport,
				{ id: string; closing_counted_cash: number; notes?: string }
			>({
				query: ({ id, ...body }) => ({
					url: `/api/pos/shifts/${id}/close`,
					method: 'POST',
					body
				}),
				invalidatesTags: ['PosShift']
			}),
			getPosShiftZReport: build.query<PosShiftZReport, string>({
				query: (id) => ({ url: `/api/pos/shifts/${id}/z-report` })
			})
		}),
		overrideExisting: false
	});

export const {
	useGetCurrentPosShiftQuery,
	useListPosShiftsQuery,
	useOpenPosShiftMutation,
	useClosePosShiftMutation,
	useLazyGetPosShiftZReportQuery
} = PosShiftsApi;

export default PosShiftsApi;