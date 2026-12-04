/** Shopynn API origin, no trailing slash. Vite inlines VITE_* at build time. */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:4001").replace(/\/$/, "");

/** Web app origin for sign-in links. Must be set as VITE_WEB_APP_URL on Vercel, then redeployed. */
export const WEB_APP_URL = (import.meta.env.VITE_WEB_APP_URL || "http://127.0.0.1:3001").replace(/\/$/, "");

export const SIGN_IN_URL = `${WEB_APP_URL}/sign-in`;

/** One-click live demo (Shopynn Demo Store). */
export const DEMO_URL = `${WEB_APP_URL}/demo`;

/** Public app-store URLs; fall back to site mobile section until listings go live. */
export const APP_STORE_URL = (import.meta.env.VITE_APP_STORE_URL || "/#mobile").trim();
export const PLAY_STORE_URL = (import.meta.env.VITE_PLAY_STORE_URL || "/#mobile").trim();
export const APP_STORE_LIVE = Boolean(import.meta.env.VITE_APP_STORE_URL?.trim());
export const PLAY_STORE_LIVE = Boolean(import.meta.env.VITE_PLAY_STORE_URL?.trim());

/** Public desktop installer URLs; keep empty until installers are uploaded. */
export const DESKTOP_WINDOWS_URL = (import.meta.env.VITE_DESKTOP_WINDOWS_URL || "").trim();
export const DESKTOP_MAC_URL = (import.meta.env.VITE_DESKTOP_MAC_URL || "").trim();
export const DESKTOP_WINDOWS_LIVE = Boolean(DESKTOP_WINDOWS_URL);
export const DESKTOP_MAC_LIVE = Boolean(DESKTOP_MAC_URL);

export const SOCIAL_LINKS = [
  { name: "Facebook", href: "https://www.facebook.com/shopynn" },
  { name: "Instagram", href: "https://www.instagram.com/shopynn.app" },
] as const;
