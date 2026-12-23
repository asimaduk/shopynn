import { apiService as api } from 'src/store/apiService';

export type PurchaseOrderLine = {
	id: string;
	product_id: string;
	qty_ordered: number | string;
	qty_received: number | string;
	unit_cost: number | string;
	product_name?: string;
	sku?: string;
};

export type PurchaseOrder = {
	id: string;
	supplier_id?: string | null;
	warehouse_id: string;
	status: 'draft' | 'ordered' | 'partial' | 'received' | 'cancelled';
	expected_date?: string | null;
	notes?: string | null;
	purchase_id?: string | null;
	created_at: string;
	updated_at?: string;
	supplier_name?: string;
	warehouse_name?: string;
	lines?: PurchaseOrderLine[];
	line_count?: number;
};

export type PurchaseOrderListParams = {
	status?: string;
	supplier_id?: string;
	warehouse_id?: string;
};

const PurchaseOrdersApi = api
	.enhanceEndpoints({ addTagTypes: ['PurchaseOrder', 'PurchaseOrders'] })
	.injectEndpoints({
		endpoints: (build) => ({
			listPurchaseOrders: build.query<PurchaseOrder[], PurchaseOrderListParams | void>({
				query: (params) => ({
					url: '/api/purchase-orders',
					params: params || undefined
				}),
				providesTags: ['PurchaseOrders']
			}),
			getPurchaseOrder: build.query<PurchaseOrder, string>({
				query: (id) => ({ url: `/api/purchase-orders/${encodeURIComponent(id)}` }),
				providesTags: (result, _e, id) => [
					{ type: 'PurchaseOrder', id },
					...(result?.id && result.id !== id ? [{ type: 'PurchaseOrder' as const, id: result.id }] : [])
				]
			}),
			createPurchaseOrder: build.mutation<PurchaseOrder, Record<string, unknown>>({
				query: (body) => ({
					url: '/api/purchase-orders',
					method: 'POST',
					body
				}),
				invalidatesTags: ['PurchaseOrders']
			}),
			updatePurchaseOrder: build.mutation<
				PurchaseOrder,
				{ id: string; body: Record<string, unknown> }
			>({
				query: ({ id, body }) => ({
					url: `/api/purchase-orders/${id}`,
					method: 'PUT',
					body
				}),
				invalidatesTags: ['PurchaseOrders', 'PurchaseOrder']
			}),
			cancelPurchaseOrder: build.mutation<PurchaseOrder, string>({
				query: (id) => ({
					url: `/api/purchase-orders/${id}/cancel`,
					method: 'POST'
				}),
				invalidatesTags: ['PurchaseOrders', 'PurchaseOrder']
			}),
			receivePurchaseOrder: build.mutation<
				{ purchase_order: PurchaseOrder; purchase_id?: string | null },
				{ id: string; lines: { line_id?: string; product_id?: string; qty: number }[] }
			>({
				query: ({ id, lines }) => ({
					url: `/api/purchase-orders/${id}/receive`,
					method: 'POST',
					body: { lines }
				}),
				invalidatesTags: ['PurchaseOrders', 'PurchaseOrder']
			})
		}),
		overrideExisting: false
	});

export const {
	useListPurchaseOrdersQuery,
	useGetPurchaseOrderQuery,
	useCreatePurchaseOrderMutation,
	useUpdatePurchaseOrderMutation,
	useCancelPurchaseOrderMutation,
	useReceivePurchaseOrderMutation
} = PurchaseOrdersApi;

export default PurchaseOrdersApi;