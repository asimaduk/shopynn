import { apiService as api } from 'src/store/apiService';

export type StockCorrectionPayload = {
	warehouse_id: string;
	product_id: string;
	counted_quantity: number;
	reason: string;
};

export type StockCorrectionResult = {
	adjustment_id: string;
	product_id: string;
	product_name: string;
	warehouse_id: string;
	system_quantity: number;
	counted_quantity: number;
	variance: number;
};

export type CorrectStockProduct = {
	id: string;
	name: string;
	sku: string;
	currentStock: number;
};

function stockForWarehouse(product: Record<string, unknown>, warehouseId: string): number {
	const rows = Array.isArray(product.stores_quantities) ? product.stores_quantities : [];
	const match = rows.find((row) => {
		const item = row as { warehouse_id?: string };
		return String(item.warehouse_id ?? '') === warehouseId;
	}) as { quantity_available?: number } | undefined;
	if (match) return Number(match.quantity_available) || 0;
	return Number(product.inventory) || 0;
}

function normalizeCorrectionProducts(raw: unknown, warehouseId: string): CorrectStockProduct[] {
	const wrapped = raw && typeof raw === 'object' && 'data' in (raw as object) ? (raw as { data: unknown }).data : raw;
	const rows = Array.isArray(wrapped) ? wrapped : [];
	return rows
		.map((row) => {
			const product = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
			return {
				id: String(product.id ?? ''),
				name: String(product.name ?? '—'),
				sku: String(product.sku ?? ''),
				currentStock: stockForWarehouse(product, warehouseId)
			};
		})
		.filter((product) => product.id);
}

const CorrectStockApi = api.injectEndpoints({
	endpoints: (build) => ({
		getProductsForCorrection: build.query<CorrectStockProduct[], { warehouse_id: string }>({
			query: () => ({
				url: '/api/products',
				params: {
					pageNumber: 1,
					pageSize: 5000
				}
			}),
			transformResponse: (raw: unknown, _meta, arg: { warehouse_id: string }) =>
				normalizeCorrectionProducts(raw, arg.warehouse_id)
		}),
		createStockCorrection: build.mutation<StockCorrectionResult, StockCorrectionPayload>({
			query: (body) => ({
				url: '/api/inventories/correct',
				method: 'POST',
				body
			}),
			transformResponse: (raw: unknown) => {
				const wrapped =
					raw && typeof raw === 'object' && 'data' in (raw as object) ? (raw as { data: unknown }).data : raw;
				return wrapped as StockCorrectionResult;
			}
		})
	}),
	overrideExisting: false
});

export const { useCreateStockCorrectionMutation, useGetProductsForCorrectionQuery } = CorrectStockApi;

export default CorrectStockApi;
