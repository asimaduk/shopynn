const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

const DEFAULT_URL = 'https://dashboard.shopynn.app';
const startUrl = process.env.SHOPYNN_DESKTOP_URL || DEFAULT_URL;
const appOrigin = new URL(startUrl).origin;

function isAllowedInWindow(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.origin === appOrigin) return true;
  const host = parsed.hostname;
  return host === 'paystack.com' || host.endsWith('.paystack.com');
}

function openOutside(url) {
  if (/^https?:\/\//i.test(url)) {
    shell.openExternal(url);
  }
}

function isMarketingSite(url) {
  try {
    const host = new URL(url).hostname;
    return host === 'shopynn.app' || host === 'www.shopynn.app';
  } catch {
    return false;
  }
}

// Demo sign-out sends the browser to the marketing site. In the till window that
// must stay on the dashboard sign-in page instead of opening Chrome.
function keepLogoutInApp(win, event, url) {
  if (isAllowedInWindow(url)) return false;
  event.preventDefault();
  if (isMarketingSite(url)) {
    win.loadURL(`${appOrigin}/sign-in`);
    return true;
  }
  openOutside(url);
  return true;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    title: 'Shopynn',
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      partition: 'persist:shopynn',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const chromeLike =
    process.platform === 'darwin'
      ? 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  win.webContents.setUserAgent(chromeLike);

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedInWindow(url)) return { action: 'allow' };
    openOutside(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    keepLogoutInApp(win, event, url);
  });

  win.webContents.on('will-redirect', (event, url) => {
    keepLogoutInApp(win, event, url);
  });

  if (process.env.SHOPYNN_DESKTOP_SMOKE === '1') {
    win.webContents.once('did-finish-load', () => {
      console.log(`SHOPYNN_DESKTOP_READY ${win.webContents.getURL()}`);
      app.quit();
    });
    win.webContents.once('did-fail-load', (_event, code, description) => {
      console.error(`SHOPYNN_DESKTOP_FAIL ${code} ${description}`);
      app.exit(1);
    });
  }

  win.loadURL(startUrl);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: 'Shopynn',
          submenu: [{ role: 'reload' }, { role: 'forceReload' }, { type: 'separator' }, { role: 'quit' }]
        }
      ])
    );
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
