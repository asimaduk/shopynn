import { apiService as api } from 'src/store/apiService';

export type ReportDateRangeParams = {
	startDate?: string;
	endDate?: string;
	sort_by?: 'revenue' | 'units';
	limit?: number;
	offset?: number;
	export?: number | string;
};

const ReportsApi = api
	.enhanceEndpoints({ addTagTypes: ['Cashbook'] })
	.injectEndpoints({
	endpoints: (build) => ({
		getProfitAndLoss: build.query<any, ReportDateRangeParams | undefined>({
			query: (arg) => ({
				url: '/api/dashboard/profit-and-loss',
				params: arg?.startDate && arg?.endDate ? { startDate: arg.startDate, endDate: arg.endDate } : undefined
			})
		}),
		getCashbook: build.query<any, ReportDateRangeParams | undefined>({
			query: (arg) => {
				const params: ReportDateRangeParams = {
					limit: arg?.limit ?? 100,
					offset: arg?.offset ?? 0
				};
				if (arg?.startDate && arg?.endDate) {
					params.startDate = arg.startDate;
					params.endDate = arg.endDate;
				}
				if (arg?.export) params.export = arg.export;
				return { url: '/api/dashboard/cashbook', params };
			},
			providesTags: ['Cashbook']
		}),
		createCashbookEntry: build.mutation<
			any,
			{ direction: 'in' | 'out'; amount: number; method: string; entry_date?: string; note?: string }
		>({
			query: (body) => ({
				url: '/api/dashboard/cashbook/entries',
				method: 'POST',
				body
			}),
			invalidatesTags: ['Cashbook']
		}),
		getStockSummary: build.query<any, void>({
			query: () => ({ url: '/api/inventories/summary' })
		}),
		getSlowMoving: build.query<
			any,
			{ window_days?: number; max_sold?: number; warehouse_id?: string } | undefined
		>({
			query: (arg) => ({
				url: '/api/inventories/slow-moving',
				params: {
					window_days: arg?.window_days ?? 30,
					max_sold: arg?.max_sold ?? 0,
					...(arg?.warehouse_id ? { warehouse_id: arg.warehouse_id } : {})
				}
			})
		}),
		getSalesSummary: build.query<any, ReportDateRangeParams | undefined>({
			query: (arg) => ({
				url: '/api/sales/summary',
				params: arg && arg.startDate && arg.endDate ? { startDate: arg.startDate, endDate: arg.endDate } : undefined
			})
		}),
		getTopProducts: build.query<any, ReportDateRangeParams | undefined>({
			query: (arg) => {
				const params: ReportDateRangeParams = {
					sort_by: arg?.sort_by === 'units' ? 'units' : 'revenue',
					limit: arg?.limit ?? 20
				};
				if (arg?.startDate && arg?.endDate) {
					params.startDate = arg.startDate;
					params.endDate = arg.endDate;
				}
				return { url: '/api/sales/top-selling', params };
			}
		}),
		getCustomersReport: build.query<any, ReportDateRangeParams | undefined>({
			query: (arg) => ({
				url: '/api/sales/customers-report',
				params: arg && arg.startDate && arg.endDate ? { startDate: arg.startDate, endDate: arg.endDate } : undefined
			})
		}),
		getUsersSummary: build.query<any, ReportDateRangeParams | undefined>({
			query: (arg) => ({
				url: '/api/sales/staff-report',
				params: arg && arg.startDate && arg.endDate ? { startDate: arg.startDate, endDate: arg.endDate } : undefined
			})
		}),
		getPurchasesSuppliersSummary: build.query<any, ReportDateRangeParams | undefined>({
			query: (arg) => ({
				url: '/api/purchases/suppliers-summary',
				params: arg && arg.startDate && arg.endDate ? { startDate: arg.startDate, endDate: arg.endDate } : undefined
			})
		}),
		getTransfersSummary: build.query<any, ReportDateRangeParams | undefined>({
			query: (arg) => ({
				url: '/api/transfers/summary',
				params: arg && arg.startDate && arg.endDate ? { startDate: arg.startDate, endDate: arg.endDate } : undefined
			})
		}),
		getAdjustmentsSummary: build.query<any, ReportDateRangeParams | undefined>({
			query: (arg) => ({
				url: '/api/adjustments/summary',
				params: arg && arg.startDate && arg.endDate ? { startDate: arg.startDate, endDate: arg.endDate } : undefined
			})
		}),
		getAuditLogsForRange: build.query<any, ReportDateRangeParams | undefined>({
			query: (arg) => {
				const params: Record<string, string | number> = { limit: 200 };
				if (arg?.startDate && arg?.endDate) {
					params.startDate = arg.startDate;
					params.endDate = arg.endDate;
				}
				return { url: '/api/audit-logs', params };
			}
		}),
		getAccountantPack: build.query<
			{
				range?: { start: string; end: string };
				files?: { filename: string; content: string }[];
				counts?: { sales: number; purchases: number; expenses: number };
			},
			ReportDateRangeParams | undefined
		>({
			query: (arg) => ({
				url: '/api/dashboard/accountant-pack',
				params: arg?.startDate && arg?.endDate ? { startDate: arg.startDate, endDate: arg.endDate } : undefined
			})
		})
	}),
	overrideExisting: false
});

export const {
	useGetProfitAndLossQuery,
	useGetCashbookQuery,
	useLazyGetCashbookQuery,
	useCreateCashbookEntryMutation,
	useGetStockSummaryQuery,
	useGetSlowMovingQuery,
	useGetSalesSummaryQuery,
	useGetTopProductsQuery,
	useGetCustomersReportQuery,
	useGetUsersSummaryQuery,
	useGetPurchasesSuppliersSummaryQuery,
	useGetTransfersSummaryQuery,
	useGetAdjustmentsSummaryQuery,
	useGetAuditLogsForRangeQuery,
	useLazyGetAccountantPackQuery
} = ReportsApi;

export default ReportsApi;
