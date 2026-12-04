import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Apple, ExternalLink, MonitorSmartphone, Play } from "lucide-react";
import { LegalPageShell } from "@/components/landing/legal-page-shell";
import {
  APP_STORE_LIVE,
  APP_STORE_URL,
  DESKTOP_MAC_LIVE,
  DESKTOP_MAC_URL,
  DESKTOP_WINDOWS_LIVE,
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
                href={DESKTOP_WINDOWS_LIVE ? DESKTOP_WINDOWS_URL : "/#contact"}
                className={`rounded-xl border p-4 transition ${DESKTOP_WINDOWS_LIVE ? "border-border hover:bg-muted/40" : "border-dashed border-border/70 opacity-70"}`}
              >
                <div className="font-medium">Windows</div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {DESKTOP_WINDOWS_LIVE ? "Download the Shopynn installer (.exe)" : "Upload the installer and set VITE_DESKTOP_WINDOWS_URL"}
                </div>
              </a>
              <a
                href={DESKTOP_MAC_LIVE ? DESKTOP_MAC_URL : "/#contact"}
                className={`rounded-xl border p-4 transition ${DESKTOP_MAC_LIVE ? "border-border hover:bg-muted/40" : "border-dashed border-border/70 opacity-70"}`}
              >
                <div className="font-medium">Mac</div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {DESKTOP_MAC_LIVE ? "Download the Mac app (.zip)" : "Zip the app, upload it, and set VITE_DESKTOP_MAC_URL"}
                </div>
              </a>
            </div>

            <ul className="mt-6 space-y-2 text-sm text-muted-foreground">
              <li>Windows installs from `Shopynn-Setup.exe` and adds a Desktop shortcut.</li>
              <li>Mac customers should receive a zipped `Shopynn.app`.</li>
              <li>The desktop app uses the live Shopynn server, so internet is still required.</li>
            </ul>
          </section>

          <section className="rounded-2xl border border-border bg-card p-6 shadow-card">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Play className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold">Mobile app</h2>
                <p className="text-sm text-muted-foreground">For customers and staff using Android or iPhone.</p>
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

        <div className="mt-8 rounded-2xl border border-border bg-muted/40 p-5 text-sm text-muted-foreground">
          First release note: unsigned desktop installers may trigger a Windows SmartScreen or macOS first-open warning.
          Users can still open the app after confirming the prompt.
        </div>
      </div>
    </LegalPageShell>
  );
}
