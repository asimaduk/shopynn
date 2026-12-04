# Shopynn desktop

Electron wrapper for the live Shopynn dashboard.

## What it does

- Opens `https://dashboard.shopynn.app` by default
- Keeps merchants signed in with a persistent session partition
- Leaves external links in the system browser, except allowed in-app payment flows
- Builds a Windows installer with a Desktop and Start Menu shortcut

## Local run

```bash
npm --prefix apps/desktop install
npm run dev:desktop
```

## Smoke test

```bash
cd apps/desktop
SHOPYNN_DESKTOP_SMOKE=1 node_modules/.bin/electron .
```

Expected output:

```text
SHOPYNN_DESKTOP_READY https://dashboard.shopynn.app/sign-in
```

## Build artifacts

### Windows

```bash
cd apps/desktop
npm run pack:win
```

Output:

- `dist/Shopynn-Setup.exe`

### Mac

```bash
cd apps/desktop
npx electron-builder --mac dir
cd dist/mac-arm64
ditto -c -k --sequesterRsrc --keepParent Shopynn.app Shopynn-mac-arm64.zip
```

Output:

- `dist/mac-arm64/Shopynn.app`
- `dist/mac-arm64/Shopynn-mac-arm64.zip`

## Marketing site download links

Set these on the `@shopynn/site` deploy and redeploy the site:

- `VITE_DESKTOP_WINDOWS_URL`
- `VITE_DESKTOP_MAC_URL`

Optional mobile links on the same page:

- `VITE_APP_STORE_URL`
- `VITE_PLAY_STORE_URL`
