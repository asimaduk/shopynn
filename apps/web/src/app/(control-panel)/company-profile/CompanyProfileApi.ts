import { apiService as api } from 'src/store/apiService';
import { PartialDeep } from 'type-fest';
import { normalizeBulkDiscount, DEFAULT_BULK_DISCOUNT } from '@/utils/bulkDiscount';
import { normalizeFeePayer, type MomoFeePayer } from '@/utils/momoFeePayer';

export const addTagTypes = ['company_profile', 'industries'] as const;

export type BulkDiscountSettings = {
	enabled: boolean;
	quantity_threshold: number;
};

export type CompanyProfile = {
	id?: string;
	companyName: string;
	organization?: string;
	address?: string;
	phone?: string;
	email?: string;
	website?: string;
	industryId?: string | null;
	industryLabel?: string | null;
	/** Image key stored on tenants.logo (served via /api/images?id=…). */
	logo?: string | null;
	bulkDiscount?: BulkDiscountSettings;
	momoFeePayer?: MomoFeePayer;
};

export type IndustryOption = {
	id: string;
	name: string;
	description?: string | null;
};

type MeCompany = {
	name?: string | null;
	address?: string | null;
	phone?: string | null;
	email?: string | null;
	organization?: string | null;
	website?: string | null;
	industry?: string | null;
	industry_id?: string | null;
	logo?: string | null;
	settings?: {
		bulk_discount?: Partial<BulkDiscountSettings> | null;
		momo_fee_payer?: string | null;
	} | null;
};

type MeResponse = {
	company?: MeCompany | null;
};

function mapMeToCompanyProfile(me: MeResponse | null | undefined): CompanyProfile | null {
	const bulkDiscount = normalizeBulkDiscount(me?.company?.settings?.bulk_discount);
	const momoFeePayer = normalizeFeePayer(me?.company?.settings?.momo_fee_payer);
	const logo = me?.company?.logo ?? null;
	const base: CompanyProfile = {
		id: 'tenant',
		companyName: me?.company?.name?.trim() || '',
		organization: me?.company?.organization ?? undefined,
		address: me?.company?.address ?? undefined,
		phone: me?.company?.phone ?? undefined,
		email: me?.company?.email ?? undefined,
		website: me?.company?.website ?? undefined,
		industryId: me?.company?.industry_id ?? null,
		industryLabel: me?.company?.industry && me.company.industry !== 'Not set' ? me.company.industry : null,
		logo,
		bulkDiscount,
		momoFeePayer
	};
	return base;
}

const CompanyProfileApi = api
	.enhanceEndpoints({
		addTagTypes
	})
	.injectEndpoints({
		endpoints: (build) => ({
			getCompanyProfile: build.query<CompanyProfile | null, void>({
				query: () => ({ url: `/api/users/me` }),
				providesTags: ['company_profile'],
				transformResponse: (raw: MeResponse) => mapMeToCompanyProfile(raw) ?? null
			}),
			getIndustriesForCompany: build.query<IndustryOption[], void>({
				query: () => ({ url: `/api/industries` }),
				providesTags: ['industries'],
				transformResponse: (raw: unknown): IndustryOption[] => {
					const list = Array.isArray(raw) ? raw : [];
					return list
						.map((row) => {
							const r = row as {
								id?: string;
								name?: string;
								code?: string;
								description?: string | null;
							};
							return {
								id: String(r.id || r.code || ''),
								name: String(r.name || r.code || 'Industry'),
								description: r.description ?? null
							};
						})
						.filter((row) => row.id);
				}
			}),
			uploadCompanyLogo: build.mutation<{ ids?: string[] }, FormData>({
				query: (body) => ({
					url: `/api/images`,
					method: 'POST',
					body
				})
			}),
			updateCompanyProfile: build.mutation<CompanyProfile, PartialDeep<CompanyProfile> & { industryOther?: string }>({
				query: (body) => {
					const industryId =
						body.industryId === 'other'
							? body.industryOther || undefined
							: body.industryId || undefined;
					const payload: Record<string, unknown> = {};
					// Identity fields — only include when the client explicitly sends them (first-time setup).
					if (body.companyName !== undefined) payload.name = body.companyName;
					if (body.organization !== undefined) payload.organization = body.organization;
					if (body.address !== undefined) payload.address = body.address;
					if (body.phone !== undefined) payload.phone = body.phone;
					if (body.email !== undefined) payload.email = body.email;
					if (body.website !== undefined) payload.website = body.website;
					if (industryId !== undefined) payload.industry_id = industryId;
					if (body.logo !== undefined) payload.logo = body.logo;
					if (body.bulkDiscount || body.momoFeePayer) {
						payload.settings = {
							...(body.bulkDiscount
								? { bulk_discount: normalizeBulkDiscount(body.bulkDiscount) }
								: {}),
							...(body.momoFeePayer
								? { momo_fee_payer: normalizeFeePayer(body.momoFeePayer) }
								: {})
						};
					}
					return {
						url: `/api/tenants/update-my-company-info`,
						method: 'PUT',
						body: payload
					};
				},
				invalidatesTags: ['company_profile']
			})
		}),
		overrideExisting: false
	});

export default CompanyProfileApi;

export const {
	useGetCompanyProfileQuery,
	useGetIndustriesForCompanyQuery,
	useUpdateCompanyProfileMutation,
	useUploadCompanyLogoMutation
} = CompanyProfileApi;

export type CompanyProfileApiType = {
	[CompanyProfileApi.reducerPath]: ReturnType<typeof CompanyProfileApi.reducer>;
};

/** Consider profile "set" if company name is present */
export function isCompanyProfileSet(profile: CompanyProfile | null | undefined): boolean {
	return Boolean(profile?.companyName?.trim());
}

export { DEFAULT_BULK_DISCOUNT };
