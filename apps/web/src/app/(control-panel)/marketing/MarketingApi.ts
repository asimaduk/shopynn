import { apiService as api } from 'src/store/apiService';

export const marketingTagTypes = [
	'newsletterSubscribers',
	'newsletterCampaigns',
	'contactRequests',
	'siteChats',
	'broadcastAudience',
	'platformAnnouncements',
	'activePlatformAnnouncements',
	'platformArticles'
] as const;

export type NewsletterSubscriber = {
	id: string;
	email: string;
	status: string;
	source: string | null;
	subscribed_at: string | null;
	unsubscribed_at: string | null;
	created_at: string;
};

export type NewsletterCampaign = {
	id: string;
	subject: string;
	body_html: string | null;
	body_text: string | null;
	status: string;
	sent_at: string | null;
	sent_by: string | null;
	recipient_count: number;
	created_at: string;
	updated_at: string;
	sent_by_first_name?: string | null;
	sent_by_last_name?: string | null;
};

export type NewsletterCampaignRecipient = {
	id: string;
	email: string;
	status: string;
	sent_at: string | null;
	error_message: string | null;
};

export type ContactRequestRow = {
	id: string;
	name: string;
	email: string;
	message: string;
	status: string;
	admin_notes: string | null;
	replied_at: string | null;
	created_at: string;
};

export type ContactRequestReply = {
	id: string;
	message: string;
	is_staff: boolean;
	created_at: string;
	first_name?: string | null;
	last_name?: string | null;
};

export type SiteChatSessionRow = {
	id: string;
	name: string;
	email: string;
	status: string;
	source: string | null;
	last_message_at: string | null;
	created_at: string;
	last_message_preview?: string | null;
	message_count?: number;
};

export type SiteChatMessage = {
	id: string;
	body: string;
	sender_type: string;
	is_staff: boolean;
	created_at: string;
	staff_name?: string | null;
};

export type SiteChatSessionDetail = SiteChatSessionRow & {
	admin_notes?: string | null;
	replied_at?: string | null;
};

export type BroadcastAudienceId =
	| 'myself'
	| 'all'
	| 'inactive_quiet'
	| 'inactive_never_activated'
	| 'inactive_expired_recent'
	| 'inactive_expiring_soon'
	| 'inactive_cold_login'
	| 'inactive_all';

export type BroadcastAudienceCounts = {
	audience: BroadcastAudienceId | string;
	recipients: number;
	shops?: number;
	push: number;
	email: number;
	sms: number;
	sms_configured: boolean;
	audiences?: { id: string; label: string; needsConfirm?: boolean }[];
};

export type BroadcastChannelResult = {
	attempted: number;
	success: number;
	failure: number;
	skipped_unconfigured?: number;
};

export type BroadcastSendResult = {
	audience: BroadcastAudienceId | string;
	recipients: number;
	push: BroadcastChannelResult;
	email: BroadcastChannelResult;
	sms: BroadcastChannelResult;
	in_app: { created: number };
};

export type PlatformArticle = {
	id: string;
	slug: string;
	title: string;
	summary: string | null;
	body: string;
	cover_image_key: string | null;
	status: 'draft' | 'published' | 'archived' | string;
	published_at: string | null;
	created_at: string;
	updated_at: string;
};

export type PlatformArticleInput = {
	title: string;
	slug?: string | null;
	summary?: string | null;
	body: string;
	cover_image_key?: string | null;
	status?: 'draft' | 'published' | 'archived' | string;
};

export type AnnouncementImageSpec = {
	width: number;
	height: number;
	label: string;
	aspect?: string;
};

export type PlatformAnnouncement = {
	id: string;
	title: string;
	body: string | null;
	severity: 'info' | 'critical' | string;
	status: 'draft' | 'published' | 'archived' | string;
	cta_label: string | null;
	cta_url: string | null;
	web_image_key: string | null;
	mobile_image_key: string | null;
	dismissible: boolean;
	starts_at: string;
	ends_at: string | null;
	published_at: string | null;
	created_at: string;
	updated_at: string;
	image_specs?: {
		web: AnnouncementImageSpec;
		mobile: AnnouncementImageSpec;
	};
};

export type PlatformAnnouncementInput = {
	title: string;
	body?: string | null;
	severity?: 'info' | 'critical' | string;
	status?: 'draft' | 'published' | 'archived' | string;
	cta_label?: string | null;
	cta_url?: string | null;
	web_image_key?: string | null;
	mobile_image_key?: string | null;
	dismissible?: boolean;
	starts_at?: string | null;
	ends_at?: string | null;
};

const MarketingApi = api
	.enhanceEndpoints({ addTagTypes: marketingTagTypes })
	.injectEndpoints({
		endpoints: (build) => ({
			getNewsletterSubscribers: build.query<{ subscribers: NewsletterSubscriber[] }, { q?: string; status?: string } | void>({
				query: (arg) => ({
					url: '/api/newsletter/subscribers',
					params: arg && typeof arg === 'object' ? arg : undefined
				}),
				providesTags: ['newsletterSubscribers']
			}),
			updateNewsletterSubscriber: build.mutation<{ subscriber: NewsletterSubscriber }, { id: string; status: string }>({
				query: ({ id, status }) => ({
					url: `/api/newsletter/subscribers/${id}`,
					method: 'PATCH',
					body: { status }
				}),
				invalidatesTags: ['newsletterSubscribers']
			}),
			getNewsletterCampaigns: build.query<{ campaigns: NewsletterCampaign[] }, { status?: string } | void>({
				query: (arg) => ({
					url: '/api/newsletter/campaigns',
					params: arg && typeof arg === 'object' ? arg : undefined
				}),
				providesTags: ['newsletterCampaigns']
			}),
			getNewsletterCampaign: build.query<
				{ campaign: NewsletterCampaign; recipients: NewsletterCampaignRecipient[] },
				string
			>({
				query: (id) => ({ url: `/api/newsletter/campaigns/${id}` }),
				providesTags: ['newsletterCampaigns']
			}),
			createNewsletterCampaign: build.mutation<
				{ campaign: NewsletterCampaign },
				{ subject: string; body_html?: string; body_text?: string }
			>({
				query: (body) => ({
					url: '/api/newsletter/campaigns',
					method: 'POST',
					body
				}),
				invalidatesTags: ['newsletterCampaigns']
			}),
			updateNewsletterCampaign: build.mutation<
				{ campaign: NewsletterCampaign },
				{ id: string; subject?: string; body_html?: string; body_text?: string }
			>({
				query: ({ id, ...body }) => ({
					url: `/api/newsletter/campaigns/${id}`,
					method: 'PUT',
					body
				}),
				invalidatesTags: ['newsletterCampaigns']
			}),
			sendNewsletterCampaign: build.mutation<
				{ campaign: NewsletterCampaign; sentCount: number; totalSubscribers: number },
				string
			>({
				query: (id) => ({
					url: `/api/newsletter/campaigns/${id}/send`,
					method: 'POST'
				}),
				invalidatesTags: ['newsletterCampaigns', 'newsletterSubscribers']
			}),
			getContactRequests: build.query<{ requests: ContactRequestRow[] }, { q?: string; status?: string } | void>({
				query: (arg) => ({
					url: '/api/contact-requests',
					params: arg && typeof arg === 'object' ? arg : undefined
				}),
				providesTags: ['contactRequests']
			}),
			getContactRequest: build.query<
				{ request: ContactRequestRow; replies: ContactRequestReply[] },
				string
			>({
				query: (id) => ({ url: `/api/contact-requests/${id}` }),
				providesTags: ['contactRequests']
			}),
			updateContactRequest: build.mutation<
				{ request: ContactRequestRow },
				{ id: string; status?: string; admin_notes?: string }
			>({
				query: ({ id, ...body }) => ({
					url: `/api/contact-requests/${id}`,
					method: 'PATCH',
					body
				}),
				invalidatesTags: ['contactRequests']
			}),
			replyToContactRequest: build.mutation<
				{ request: ContactRequestRow; replies: ContactRequestReply[] },
				{ id: string; message: string }
			>({
				query: ({ id, message }) => ({
					url: `/api/contact-requests/${id}/reply`,
					method: 'POST',
					body: { message }
				}),
				invalidatesTags: ['contactRequests']
			}),
			getSiteChats: build.query<{ sessions: SiteChatSessionRow[] }, { q?: string; status?: string } | void>({
				query: (arg) => ({
					url: '/api/site-chats',
					params: arg && typeof arg === 'object' ? arg : undefined
				}),
				providesTags: ['siteChats']
			}),
			getSiteChat: build.query<{ session: SiteChatSessionDetail; messages: SiteChatMessage[] }, string>({
				query: (id) => ({ url: `/api/site-chats/${id}` }),
				providesTags: ['siteChats']
			}),
			updateSiteChat: build.mutation<
				{ session: SiteChatSessionDetail },
				{ id: string; status?: string; admin_notes?: string }
			>({
				query: ({ id, ...body }) => ({
					url: `/api/site-chats/${id}`,
					method: 'PATCH',
					body
				}),
				invalidatesTags: ['siteChats']
			}),
			replyToSiteChat: build.mutation<
				{ session: SiteChatSessionDetail; messages: SiteChatMessage[] },
				{ id: string; message: string }
			>({
				query: ({ id, message }) => ({
					url: `/api/site-chats/${id}/reply`,
					method: 'POST',
					body: { message }
				}),
				invalidatesTags: ['siteChats']
			}),
			getBroadcastAudience: build.query<BroadcastAudienceCounts, { audience?: BroadcastAudienceId | string } | void>({
				query: (arg) => ({
					url: '/api/broadcasts/audience',
					params: { audience: arg?.audience || 'myself' }
				}),
				providesTags: ['broadcastAudience']
			}),
			sendBroadcast: build.mutation<
				BroadcastSendResult,
				{
					title: string;
					body: string;
					channels: { push?: boolean; email?: boolean; sms?: boolean };
					audience: BroadcastAudienceId | string;
					confirm_all?: boolean;
					create_in_app?: boolean;
				}
			>({
				query: (body) => ({
					url: '/api/broadcasts/send',
					method: 'POST',
					body
				}),
				invalidatesTags: ['broadcastAudience']
			}),
			getPlatformAnnouncements: build.query<
				{
					announcements: PlatformAnnouncement[];
					image_specs: { web: AnnouncementImageSpec; mobile: AnnouncementImageSpec };
				},
				{ status?: string } | void
			>({
				query: (arg) => ({
					url: '/api/platform-announcements',
					params: arg && typeof arg === 'object' ? arg : undefined
				}),
				providesTags: ['platformAnnouncements']
			}),
			getActivePlatformAnnouncements: build.query<
				{
					announcements: PlatformAnnouncement[];
					image_specs: { web: AnnouncementImageSpec; mobile: AnnouncementImageSpec };
				},
				void
			>({
				query: () => ({ url: '/api/platform-announcements/active' }),
				providesTags: ['activePlatformAnnouncements']
			}),
			createPlatformAnnouncement: build.mutation<PlatformAnnouncement, PlatformAnnouncementInput>({
				query: (body) => ({
					url: '/api/platform-announcements',
					method: 'POST',
					body
				}),
				invalidatesTags: ['platformAnnouncements', 'activePlatformAnnouncements']
			}),
			updatePlatformAnnouncement: build.mutation<
				PlatformAnnouncement,
				{ id: string; body: Partial<PlatformAnnouncementInput> }
			>({
				query: ({ id, body }) => ({
					url: `/api/platform-announcements/${id}`,
					method: 'PUT',
					body
				}),
				invalidatesTags: ['platformAnnouncements', 'activePlatformAnnouncements']
			}),
			uploadPlatformAnnouncementImage: build.mutation<
				{ key: string; target: string; required: AnnouncementImageSpec },
				FormData
			>({
				query: (body) => ({
					url: '/api/platform-announcements/upload-image',
					method: 'POST',
					body
				})
			}),
			getPlatformArticles: build.query<{ articles: PlatformArticle[] }, { status?: string } | void>({
				query: (arg) => ({
					url: '/api/platform-articles',
					params: arg && typeof arg === 'object' ? arg : undefined
				}),
				providesTags: ['platformArticles']
			}),
			createPlatformArticle: build.mutation<PlatformArticle, PlatformArticleInput>({
				query: (body) => ({
					url: '/api/platform-articles',
					method: 'POST',
					body
				}),
				invalidatesTags: ['platformArticles']
			}),
			updatePlatformArticle: build.mutation<
				PlatformArticle,
				{ id: string; body: Partial<PlatformArticleInput> }
			>({
				query: ({ id, body }) => ({
					url: `/api/platform-articles/${id}`,
					method: 'PUT',
					body
				}),
				invalidatesTags: ['platformArticles']
			}),
			deletePlatformArticle: build.mutation<{ deleted: boolean }, string>({
				query: (id) => ({
					url: `/api/platform-articles/${id}`,
					method: 'DELETE'
				}),
				invalidatesTags: ['platformArticles']
			}),
			uploadPlatformArticleImage: build.mutation<{ key: string }, FormData>({
				query: (body) => ({
					url: '/api/platform-articles/upload-image',
					method: 'POST',
					body
				})
			})
		}),
		overrideExisting: false
	});

export default MarketingApi;

export const {
	useGetNewsletterSubscribersQuery,
	useUpdateNewsletterSubscriberMutation,
	useGetNewsletterCampaignsQuery,
	useGetNewsletterCampaignQuery,
	useLazyGetNewsletterCampaignQuery,
	useCreateNewsletterCampaignMutation,
	useUpdateNewsletterCampaignMutation,
	useSendNewsletterCampaignMutation,
	useGetContactRequestsQuery,
	useGetContactRequestQuery,
	useLazyGetContactRequestQuery,
	useUpdateContactRequestMutation,
	useReplyToContactRequestMutation,
	useGetSiteChatsQuery,
	useGetSiteChatQuery,
	useUpdateSiteChatMutation,
	useReplyToSiteChatMutation,
	useGetBroadcastAudienceQuery,
	useSendBroadcastMutation,
	useGetPlatformAnnouncementsQuery,
	useGetActivePlatformAnnouncementsQuery,
	useCreatePlatformAnnouncementMutation,
	useUpdatePlatformAnnouncementMutation,
	useUploadPlatformAnnouncementImageMutation,
	useGetPlatformArticlesQuery,
	useCreatePlatformArticleMutation,
	useUpdatePlatformArticleMutation,
	useDeletePlatformArticleMutation,
	useUploadPlatformArticleImageMutation
} = MarketingApi;
