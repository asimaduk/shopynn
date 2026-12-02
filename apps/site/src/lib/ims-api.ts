import { apiPost } from "./api-client";

export type SubscribeNewsletterResult = {
  subscriber?: { email: string; status: string };
  alreadySubscribed?: boolean;
  reactivated?: boolean;
};

export type ContactRequestResult = {
  request?: { id: string; name: string; email: string };
};

export type TenantOnboardPayload = {
  name: string;
  phone: string;
  email: string;
  address: string;
  city?: string;
  state?: string;
  country?: string;
  postal_code?: string;
  website?: string;
  notes?: string;
  subscription_type: number;
  first_name: string;
  last_name: string;
  owner_email: string;
  owner_phone: string;
  password?: string;
  registration_method?: string;
  organization?: string;
  verification_token: string;
};

export type EmailOtpSendResult = {
  email: string;
  expires_in_seconds: number;
};

export type EmailOtpVerifyResult = {
  email: string;
  verification_token: string;
  expires_in_seconds: number;
};

export function sendShopOwnerSignupEmailOtp(email: string) {
  return apiPost<EmailOtpSendResult>("/api/users/shop-owner-signup/send-email-otp", { email });
}

export function verifyShopOwnerSignupEmailOtp(email: string, otp: string) {
  return apiPost<EmailOtpVerifyResult>("/api/users/shop-owner-signup/verify-email-otp", { email, otp });
}

export type TenantOnboardResult = {
  tenant: { id: string; name: string | null };
  subscription: { id: string; name: string | null; status: string | null };
  user: { id: string };
};

export function subscribeNewsletter(email: string, source = "shopynn-landing") {
  return apiPost<SubscribeNewsletterResult>("/api/public/newsletter/subscribe", { email, source });
}

export function unsubscribeNewsletter(email: string, token: string) {
  return apiPost<null>("/api/public/newsletter/unsubscribe", { email, token });
}

export function submitContactRequest(payload: { name: string; email: string; message: string }) {
  return apiPost<ContactRequestResult>("/api/public/contact", payload);
}

/** Public self-serve signup — same as POST /api/tenants/setup */
export function createTenantTrial(payload: TenantOnboardPayload) {
  return apiPost<TenantOnboardResult>("/api/tenants/setup", {
    ...payload,
    registration_method: payload.registration_method ?? "manual",
  });
}

export const SUBSCRIPTION_PLANS = [
  {
    value: 1,
    slug: "free",
    label: "Free — 14 days",
    description: "Active immediately. Explore Shopynn with Free-tier limits for 14 days. No payment required.",
    activatesImmediately: true,
  },
  {
    value: 5,
    slug: "solo",
    label: "Solo — GHS 99/mo",
    description: "Account is created now. One branch and one login. Access starts after you complete payment in the app.",
    activatesImmediately: false,
  },
  {
    value: 2,
    slug: "basic",
    label: "Starter — GHS 149/mo",
    description: "Account is created now. Access starts after you complete payment in the app (subscription stays pending until then).",
    activatesImmediately: false,
  },
  {
    value: 3,
    slug: "standard",
    label: "Business — GHS 349/mo",
    description: "Account is created now. Complete payment in the app to activate Business features.",
    activatesImmediately: false,
  },
  {
    value: 4,
    slug: "premium",
    label: "Scale — GHS 649/mo",
    description: "Account is created now. Complete payment in the app to activate Scale features.",
    activatesImmediately: false,
  },
] as const;

export function getSubscriptionPlan(value: number) {
  return SUBSCRIPTION_PLANS.find((p) => p.value === value) ?? SUBSCRIPTION_PLANS[0];
}

export type BillingCatalogGrouped = {
  items: { code: string; item_type: string; plan_tier: string | null; label: string; amount_ghs: number }[];
  plans: Record<string, Record<string, { amount_ghs: number; regular_amount_ghs?: number; label: string }>>;
  addons: { code: string; label: string; amount_ghs: number }[];
  pilot?: { price_ghs: number; ends_at: string } | null;
};

/** "Then GHS 149/month from 1 Jan 2027" while pilot pricing is on, else null. */
export function pilotNoteFromCatalog(catalog: BillingCatalogGrouped | null, tier: string): string | null {
  const regular = catalog?.plans?.[tier]?.subscription_monthly?.regular_amount_ghs;
  if (!catalog?.pilot || !regular) return null;
  const ends = new Date(catalog.pilot.ends_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `Pilot price. Then GHS ${Number(regular).toFixed(0)}/month from ${ends}`;
}

export function planPriceFromCatalog(catalog: BillingCatalogGrouped | null, tier: string): string {
  const monthly = catalog?.plans?.[tier]?.subscription_monthly;
  if (monthly) return `GHS ${Number(monthly.amount_ghs).toFixed(0)}`;
  const fallback: Record<string, string> = { solo: "GHS 99", basic: "GHS 149", standard: "GHS 349", premium: "GHS 649" };
  return fallback[tier] || "—";
}

export function planLabelFromCatalog(
  catalog: BillingCatalogGrouped | null,
  plan: (typeof SUBSCRIPTION_PLANS)[number],
): string {
  if (plan.slug === "free" || !catalog?.plans?.[plan.slug]?.subscription_monthly) return plan.label;
  const name = plan.label.split(" — ")[0];
  const pilot = catalog.pilot ? " (pilot)" : "";
  return `${name} — ${planPriceFromCatalog(catalog, plan.slug)}/mo${pilot}`;
}

export async function fetchPublicBillingCatalog(): Promise<BillingCatalogGrouped | null> {
  const base = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:4001").replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/api/public/billing/catalog`, { headers: { Accept: "application/json" } });
    const json = await res.json();
    return (json?.data ?? json) as BillingCatalogGrouped;
  } catch {
    return null;
  }
}

export type ChatMessage = {
  id: string;
  body: string;
  sender_type: "visitor" | "staff";
  is_staff: boolean;
  created_at: string;
};

export type ChatSession = {
  id: string;
  visitor_token: string;
  name: string;
  email: string;
  status: string;
};

export type ChatSessionPayload = {
  session: ChatSession;
  messages: ChatMessage[];
  visitor_token: string;
};

export function startSiteChat(payload: {
  visitor_token?: string;
  name: string;
  email: string;
  message: string;
}) {
  return apiPost<ChatSessionPayload>("/api/public/chat/session", payload);
}

export async function fetchSiteChat(visitorToken: string): Promise<ChatSessionPayload | null> {
  const { apiGet } = await import("./api-client");
  try {
    return await apiGet<ChatSessionPayload>(`/api/public/chat/session/${visitorToken}`);
  } catch {
    return null;
  }
}

export function sendSiteChatMessage(visitorToken: string, message: string) {
  return apiPost<ChatSessionPayload>(`/api/public/chat/session/${visitorToken}/messages`, { message });
}

export function subscriptionTypeFromSlug(slug: string | undefined): number {
  const normalized = (slug || "free").toLowerCase();
  const found = SUBSCRIPTION_PLANS.find((p) => p.slug === normalized);
  return found?.value ?? 1;
}
