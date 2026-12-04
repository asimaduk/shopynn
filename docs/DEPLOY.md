# Shopynn deploy guide

Monorepo layout:

| App | Path | Host |
|-----|------|------|
| API | `apps/api` | Railway (Docker) |
| Merchant / admin web | `apps/web` | Vercel |
| Marketing site | `apps/site` | Vercel |
| Mobile | `apps/mobile` | EAS / App Store / Play |
| Print | `apps/print` | On-prem only (USB printers) |

## Prevent cross-app rebuilds

### Vercel (web + site)

Create **two** Vercel projects from the **same** Git repo:

1. **admin-shopynn** (formerly shopynn-web)
   - Production URL: `https://dashboard.shopynn.app` (Vercel alias `admin-shopynn.vercel.app`)
   - Root Directory: `apps/web`
   - Framework: Next.js
   - Env (Production): set all of these to the new origin after any domain rename:
     - `AUTH_URL=https://dashboard.shopynn.app`
     - `NEXTAUTH_URL=https://dashboard.shopynn.app` (if used)
     - `NEXT_PUBLIC_BASE_URL=https://dashboard.shopynn.app`
     - `NEXT_PUBLIC_MARKETING_SITE_URL=https://shopynn.app` (storefront links)
   - Ignored Build Step:
     ```bash
     bash scripts/vercel-ignore-web.sh
     ```
   - Equivalent: `npx turbo-ignore @shopynn/web`

2. **shopynn-site**
   - Production URL: `https://shopynn.app` (Vercel alias `shopynn.vercel.app`; mobile `MARKETING_SITE_URL` points here)
   - Root Directory: `apps/site`
   - Framework: **TanStack Start** (not Next.js — this app is Vite + TanStack Start)
   - Leave Build Command / Output Directory empty (Nitro writes `.vercel/output`)
   - `apps/site/vercel.json` sets `"framework": "tanstack-start"`
   - Ignored Build Step:
     ```bash
     bash scripts/vercel-ignore-site.sh
     ```
   - Equivalent: `npx turbo-ignore @shopynn/site`
  - Env: `VITE_API_BASE_URL` (Railway API origin), `VITE_WEB_APP_URL` (dashboard origin, `https://dashboard.shopynn.app`)
  - Optional download envs: `VITE_DESKTOP_WINDOWS_URL`, `VITE_DESKTOP_MAC_URL`, `VITE_APP_STORE_URL`, `VITE_PLAY_STORE_URL`
   - These must also be listed under `build.env` in root `turbo.json` (Turbo strips undeclared Vercel envs)

`turbo-ignore` / these scripts exit `0` to **skip** the deploy when the commit does not touch that app (so an API-only push will not rebuild Vercel).

### Railway (API)

- Root Directory / service source: `apps/api`
- Builder: Dockerfile (`apps/api/Dockerfile`)
- Optional: set Railway **Watch Paths** to `apps/api/**` so web/site-only commits do not redeploy the API
- Healthcheck: `GET /health`

Importing production data from the old EC2 Postgres: see [DB_IMPORT_EC2.md](./DB_IMPORT_EC2.md) (latest schema first, then data-only restore).

Local smoke test:

```bash
docker compose up --build api
curl -s http://localhost:4000/health
```

## Environment checklist

### Railway — `@shopynn/api`

Copy from `apps/api/.env.example`. Required at minimum:

- `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` (or Railway `DATABASE_URL`)
- Listen on Railway’s `PORT` (app reads `PORT` then `APP_PORT`; do not hard-pin a different port)
- `JWT_SECRET`
- `PAYSTACK_SECRET_KEY` (production payments / withdrawals)
- `FRONTEND_URL` / `PAYMENT_CALLBACK_URL` (point at the dashboard, `https://dashboard.shopynn.app`; keep the same path the current value uses)
- `CORS_ORIGINS` (optional, comma-separated) — browser origins allowed to call the API. Defaults to `dashboard.shopynn.app`, `admin-shopynn.vercel.app`, `shopynn.vercel.app`, `shopynn.app` and `www.shopynn.app`. If it is set on Railway it replaces the defaults, so it must include `https://dashboard.shopynn.app`. Requests with no Origin header (mobile app, webhooks) are always allowed.
- AWS/S3 keys if uploads are enabled
- `FIREBASE_SERVICE_ACCOUNT_JSON` — stringified Firebase Admin service account JSON (for FCM push). Prefer this over a file path on Railway.
- `RESEND_API_KEY` and `MAIL_DOMAIN` (e.g. `shopynn.app`, verified in Resend) — all email goes through the Resend API. Each email picks a sender mailbox by purpose: `no-reply@` (codes, alerts, invoices, password emails; replies go to `support@`), `support@` (welcome, contact and chat replies), `hello@` (newsletter), `billing@`. Override any of them with `MAIL_FROM_NOREPLY`, `MAIL_FROM_SUPPORT`, `MAIL_FROM_HELLO` or `MAIL_FROM_BILLING`.

Never commit real `.env` files or the Firebase JSON under `secrets/`.

### Vercel — `@shopynn/web`

- Public API base URL pointing at the Railway API (whatever env name the app already uses, e.g. `NEXT_PUBLIC_*` / existing config)
- Auth secrets (`AUTH_SECRET`)
- After renaming the domain, update `AUTH_URL` / `NEXTAUTH_URL` / `NEXT_PUBLIC_BASE_URL` to match (`https://dashboard.shopynn.app`) and redeploy

### Vercel — `@shopynn/site`

- `VITE_API_BASE_URL` — Railway API origin (no trailing slash), e.g. `https://api.shopynn.app`
- `VITE_WEB_APP_URL` — dashboard origin for sign-in links (`https://dashboard.shopynn.app`), then redeploy site
- `VITE_DESKTOP_WINDOWS_URL` — optional override for the default API-proxied Windows installer URL on `shopynn.app/download`
- `VITE_DESKTOP_MAC_URL` — optional override for the default API-proxied Mac zip URL on `shopynn.app/download`
- `VITE_APP_STORE_URL` / `VITE_PLAY_STORE_URL` — mobile store links for `shopynn.app/download`
- Any analytics keys

### Mobile — `@shopynn/mobile`

- Update API base URL to the Railway public URL after cutover
- Rebuild with EAS when the API host changes

## Git cutover (old Bitbucket remotes)

Previously each app was a separate Bitbucket repo (`ims-services`, `ims-web`, `ims-checkr` / Cheqstock mobile, `ims-print-service`).

1. Create a new empty remote for this monorepo (e.g. `shopynn`).
2. Push this repo as the single source of truth.
3. Point Railway + both Vercel projects at the new remote.
4. Archive / mark read-only the old Bitbucket repos.
5. **Rotate any credentials that were ever embedded in Git remote URLs.**

Do not force-push rewritten history onto the old remotes.

## Print service

`apps/print` stays in the monorepo for code unity. Do **not** deploy it to Railway or Vercel; it talks to local USB ESC/POS printers.

### Merchant packages
- **macOS:** `npm run package:mac -w @shopynn/print` → `apps/print/packaging/dist/ShopynnPrint-*.pkg`
- **Windows:** `npm run package:bundle:win -w @shopynn/print`, then compile `apps/print/packaging/windows/shopynn-print.iss` with Inno Setup on a Windows machine → `ShopynnPrintSetup-*.exe`
- **Publish installers (in-app downloads):** `npm run publish:release -w @shopynn/print`  
  Uploads private `print-agent/` objects, updates `apps/web/public/downloads/print-agent/latest.json` (commit that file). Dashboard links go through `https://api.shopynn.app/api/public/print-agent/download/{macos|windows}` so bucket URLs are never shown.

After install, merchants set the checkout PC’s LAN IP in:
- Mobile: **More → Print agent**
- Web: **Apps → Settings → Invoice & Receipt** (Print agent section — includes Windows/macOS download buttons)

**Windows USB:** many printers still need a one-time [Zadig](https://zadig.akeo.ie/) **WinUSB** install so libusb can open the device. The installer finish page and `WINDOWS_USB_DRIVER.txt` cover this.

See [`apps/print/README.md`](../apps/print/README.md) for health checks, firewall, Zadig steps, and uninstall.

## Desktop app

- Build the installers from `apps/desktop`
- Publish with `npm run publish:release --prefix apps/desktop`
- API download URLs stay stable:
  - `https://api.shopynn.app/api/public/desktop/latest`
  - `https://api.shopynn.app/api/public/desktop/download/windows`
  - `https://api.shopynn.app/api/public/desktop/download/macos`
