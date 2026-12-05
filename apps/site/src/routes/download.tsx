import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Apple, ExternalLink, MonitorSmartphone, Play } from "lucide-react";
import { LegalPageShell } from "@/components/landing/legal-page-shell";
import {
  APP_STORE_LIVE,
  APP_STORE_URL,
  DESKTOP_MAC_URL,
  DESKTOP_WINDOWS_URL,
  PLAY_STORE_LIVE,
  PLAY_STORE_URL,
} from "@/lib/config";

export const Route = createFileRoute("/download")({
  component: DownloadRoute,
  head: () => ({
    meta: [
      { title: "Download Shopynn" },
      { name: "description", content: "Download Shopynn for Windows, Mac, Android, and iPhone." },
    ],
    links: [{ rel: "canonical", href: "/download" }],
  }),
});

function mobileStoreUrlForDevice(): string | null {
  const ua = navigator.userAgent || "";
  if (/Android/.test(ua) && PLAY_STORE_LIVE) return PLAY_STORE_URL;
  if (/iPad|iPhone|iPod/.test(ua) && APP_STORE_LIVE) return APP_STORE_URL;
  return null;
}

function WindowsIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M3 5.5 10.5 4.4v7.1H3V5.5Zm0 13 7.5 1.1v-7.2H3v6.1Zm8.3 1.2L21 21V12.9h-9.7v6.8ZM11.3 11.5H21V3l-9.7 1.4v7.1Z" />
    </svg>
  );
}

function DownloadRoute() {
  useEffect(() => {
    const target = mobileStoreUrlForDevice();
    if (target) window.location.replace(target);
  }, []);

  return (
    <LegalPageShell>
      <div className="mx-auto max-w-5xl px-4 py-4">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">Download Shopynn</h1>
          <p className="mt-3 text-sm text-muted-foreground sm:text-base">
            Install Shopynn on the shop computer or send the mobile app to a phone.
          </p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-border bg-card p-6 shadow-card">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <MonitorSmartphone className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold">Desktop app</h2>
                <p className="text-sm text-muted-foreground">Best for the main shop computer and daily cashier work.</p>
              </div>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <a
                href={DESKTOP_WINDOWS_URL}
                className="rounded-xl border border-border p-4 transition hover:bg-muted/40"
              >
                <div className="flex items-center gap-2 font-medium">
                  <WindowsIcon className="h-4 w-4" />
                  Windows
                </div>
                <div className="mt-1 text-sm text-muted-foreground">Download for Windows</div>
              </a>
              <a
                href={DESKTOP_MAC_URL}
                className="rounded-xl border border-border p-4 transition hover:bg-muted/40"
              >
                <div className="flex items-center gap-2 font-medium">
                  <Apple className="h-4 w-4" />
                  Mac
                </div>
                <div className="mt-1 text-sm text-muted-foreground">Download for Mac</div>
              </a>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-6 shadow-card">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Play className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold">Mobile app</h2>
                <p className="text-sm text-muted-foreground">For staff and customers on Android or iPhone.</p>
              </div>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {PLAY_STORE_LIVE && (
                <a href={PLAY_STORE_URL} className="rounded-xl border border-border p-4 hover:bg-muted/40">
                  <div className="flex items-center gap-2 font-medium">
                    <Play className="h-4 w-4" />
                    Google Play
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">Open the Play Store listing.</div>
                </a>
              )}
              {APP_STORE_LIVE && (
                <a href={APP_STORE_URL} className="rounded-xl border border-border p-4 hover:bg-muted/40">
                  <div className="flex items-center gap-2 font-medium">
                    <Apple className="h-4 w-4" />
                    App Store
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">Open the App Store listing.</div>
                </a>
              )}
              {!PLAY_STORE_LIVE && !APP_STORE_LIVE && (
                <a href="/#mobile" className="rounded-xl border border-dashed border-border/70 p-4 opacity-70">
                  <div className="font-medium">Mobile app page</div>
                  <div className="mt-1 text-sm text-muted-foreground">Store links will appear here once the listings are live.</div>
                </a>
              )}
            </div>

            <a href="/#mobile" className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-primary underline underline-offset-2">
              Mobile app details
              <ExternalLink className="h-4 w-4" />
            </a>
          </section>
        </div>
      </div>
    </LegalPageShell>
  );
}
