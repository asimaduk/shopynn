import { apiService as api } from 'src/store/apiService';

export type LowStockItem = Record<string, any>;
export type ExpiringItem = Record<string, any>;
export type NegativeStockItem = Record<string, any>;

const listTransform = (raw: any) => {
	const data = raw?.data ?? raw;
	if (Array.isArray(data)) return data;
	if (Array.isArray(data?.data)) return data.data;
	return [];
};

const InventoryAlertsApi = api.injectEndpoints({
	endpoints: (build) => ({
		getLowStockItems: build.query<LowStockItem[], void>({
			query: () => ({ url: '/api/inventories/low-stock' }),
			transformResponse: listTransform
		}),
		getNegativeStockItems: build.query<NegativeStockItem[], void>({
			query: () => ({ url: '/api/inventories/negative-stock' }),
			transformResponse: listTransform
		}),
		getExpiringItems: build.query<ExpiringItem[], { days?: number } | void>({
			query: (arg) => {
				const days = typeof (arg as any)?.days === 'number' ? (arg as any).days : 30;
				return { url: '/api/inventories/expiring', params: { days } as any };
			},
			transformResponse: listTransform
		})
	}),
	overrideExisting: false
});

export const {
	useGetLowStockItemsQuery,
	useGetNegativeStockItemsQuery,
	useGetExpiringItemsQuery
} = InventoryAlertsApi;

export default InventoryAlertsApi;

