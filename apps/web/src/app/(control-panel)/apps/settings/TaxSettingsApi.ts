import { apiService as api } from 'src/store/apiService';

export type TaxSettings = {
	tenant_id?: string;
	enabled: boolean;
	prices_include_tax: boolean;
	vat_rate: number;
	nhil_rate: number;
	getfund_rate: number;
	updated_at?: string | null;
};

const TaxSettingsApi = api
	.enhanceEndpoints({ addTagTypes: ['TaxSettings'] })
	.injectEndpoints({
		endpoints: (build) => ({
			getTaxSettings: build.query<TaxSettings, void>({
				query: () => ({ url: '/api/tax-settings' }),
				providesTags: ['TaxSettings']
			}),
			updateTaxSettings: build.mutation<TaxSettings, Partial<TaxSettings>>({
				query: (body) => ({
					url: '/api/tax-settings',
					method: 'PUT',
					body
				}),
				invalidatesTags: ['TaxSettings']
			})
		}),
		overrideExisting: false
	});

export const { useGetTaxSettingsQuery, useUpdateTaxSettingsMutation } = TaxSettingsApi;

export default TaxSettingsApi;