'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { app, BrowserWindow, ipcMain, shell, globalShortcut } = require('electron');

const { scanApplications } = require('./lib/scanner');
const { getIcon } = require('./lib/icons');
const { diagnoseApp, diagnoseSystem } = require('./lib/spotlight');

const isDev = process.env.LAUNCHPAD_DEV === '1';
const DEV_SERVER = 'http://localhost:5173';

let mainWindow = null;

/** Apps found by the last scan, keyed by path — the allowlist for launching. */
let knownApps = new Map();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 720,
    minHeight: 520,
    show: false,
    titleBarStyle: 'hiddenInset',
    vibrancy: 'under-window',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());

  if (isDev) {
    mainWindow.loadURL(DEV_SERVER);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  // Anything that is not the app itself belongs in the user's browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/**
 * Only launch bundles that a scan actually returned.
 *
 * The renderer is local, but this keeps the IPC surface honest: an arbitrary
 * path from the UI can never be handed to the shell.
 */
function resolveKnownApp(appPath) {
  const app_ = knownApps.get(appPath);
  if (!app_) throw new Error(`Unknown application: ${appPath}`);
  return app_;
}

function registerIpc() {
  ipcMain.handle('apps:scan', async (_event, options) => {
    const apps = await scanApplications(options ?? {});
    knownApps = new Map(apps.map((entry) => [entry.path, entry]));
    return apps;
  });

  ipcMain.handle('apps:icon', async (_event, appPath) => {
    const target = resolveKnownApp(appPath);
    const cacheDir = path.join(app.getPath('userData'), 'icon-cache');
    return getIcon(target, cacheDir);
  });

  ipcMain.handle('apps:launch', async (_event, appPath) => {
    const target = resolveKnownApp(appPath);
    // openPath resolves the bundle through Launch Services, the same way the
    // Finder does, so document handlers and app state behave normally.
    const error = await shell.openPath(target.path);
    if (error) throw new Error(error);
    return true;
  });

  ipcMain.handle('apps:reveal', async (_event, appPath) => {
    const target = resolveKnownApp(appPath);
    shell.showItemInFolder(target.path);
    return true;
  });

  ipcMain.handle('diagnostics:app', async (_event, appPath) => {
    const target = resolveKnownApp(appPath);
    return diagnoseApp(target);
  });

  ipcMain.handle('diagnostics:system', async () => diagnoseSystem());

  ipcMain.handle('icons:clear-cache', async () => {
    const cacheDir = path.join(app.getPath('userData'), 'icon-cache');
    await fs.rm(cacheDir, { recursive: true, force: true });
    return true;
  });
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();

  // A launcher you cannot summon is not much of a launcher. Failure to bind is
  // not fatal — the shortcut may already be taken by another app.
  const bound = globalShortcut.register('Option+Space', () => {
    if (!mainWindow) return createWindow();
    if (mainWindow.isVisible()) mainWindow.hide();
    else mainWindow.show();
  });
  if (!bound) console.warn('Could not bind Option+Space; another app holds it.');

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => globalShortcut.unregisterAll());

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
