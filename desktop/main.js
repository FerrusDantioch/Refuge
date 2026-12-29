/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  app,
  BrowserWindow,
  Menu,
  session,
  ipcMain,
  dialog,
  shell,
  protocol,
} = require('electron');
const { createDesktopStore, writeBufferAtomic } = require('./storage-store');
const {
  SHORTCUT_FILENAME,
  APP_USER_MODEL_ID,
  resolveShortcutTarget,
  createWindowsShortcutWithPowerShell,
} = require('./shortcut-helper');

const DESKTOP_ROOT = __dirname;
const PACKAGED_APP_DIR = path.join(DESKTOP_ROOT, 'app');
const DEV_APP_DIR = path.resolve(DESKTOP_ROOT, '..');
const PRELOAD_PATH = path.join(DESKTOP_ROOT, 'preload.js');
const ICON_ICO = path.join(DESKTOP_ROOT, 'assets', 'icon.ico');
const FALLBACK_ICON_PNG = path.resolve(DESKTOP_ROOT, '..', 'icon-512.png');

const OMNI_ORIGIN = 'omni://app';
const ENTRY_URL = `${OMNI_ORIGIN}/index.html`;
const MAX_JSON_IMPORT_BYTES = 20 * 1024 * 1024;

const ALLOWED_RUNTIME_FILES = new Set([
  'index.html',
  'styles.css',
  'version.js',
  'theme-init.js',
  'environnement.js',
  'stockage.js',
  'sauvegarde.js',
  'app.js',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'maskable-192.png',
  'maskable-512.png',
  'apple-touch-icon.png',
  'oxanium.woff2',
  'literata.woff2',
  'jetbrains-mono.woff2',
  'POLICES-OFL.txt',
  'LICENSE',
]);

const BLOCKED_TOP_DIRS = new Set([
  '.git',
  '.github',
  'assets',
  'desktop',
  'android',
  'tests',
  'node_modules',
  'scripts',
  'www',
]);

const ALLOWED_MAILTO_ADDRESS = 'omni-systeme.choking513@passmail.net';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const isSmokeTest = !app.isPackaged && process.env.REFUGE_SMOKE_TEST === '1';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'omni',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

app.setAppUserModelId(APP_USER_MODEL_ID);

function resolveDataDir() {
  const envDir = process.env.REFUGE_DATA_DIR;
  if (typeof envDir === 'string' && envDir.trim()) {
    return path.resolve(envDir.trim());
  }
  return path.join(app.getPath('appData'), 'Refuge', 'data');
}

const resolvedDataDir = resolveDataDir();
if (isSmokeTest && process.env.REFUGE_DATA_DIR) {
  app.setPath('userData', path.join(resolvedDataDir, '.electron-userdata'));
} else {
  app.setPath('userData', path.join(app.getPath('appData'), 'Refuge', 'electron'));
}

let mainWindow = null;
let store = null;

function getRuntimeAppRoot() {
  if (app.isPackaged || fs.existsSync(path.join(PACKAGED_APP_DIR, 'index.html'))) {
    return PACKAGED_APP_DIR;
  }
  return DEV_APP_DIR;
}

function resolveAppIcon() {
  if (fs.existsSync(ICON_ICO)) return ICON_ICO;
  if (fs.existsSync(FALLBACK_ICON_PNG)) return FALLBACK_ICON_PNG;
  return undefined;
}

function isAllowedExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) return false;
  const lower = trimmed.toLowerCase();

  if (lower.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') return false;
      if (
        parsed.hostname === 'creativecommons.org' &&
        (parsed.pathname === '/licenses/by-nc-nd/4.0' ||
          parsed.pathname === '/licenses/by-nc-nd/4.0/' ||
          parsed.pathname === '/licenses/by-nc-nd/4.0/deed.fr')
      ) {
        return true;
      }
      const data = store ? store.getData() : null;
      const liens = data && Array.isArray(data.liens) ? data.liens : [];
      return liens.some((item) => {
        if (!item || typeof item.url !== 'string') return false;
        const candidate = item.url.trim();
        if (!candidate.toLowerCase().startsWith('https://')) return false;
        try {
          const parsedCandidate = new URL(candidate);
          return (
            parsedCandidate.protocol === 'https:' &&
            (candidate === trimmed || parsedCandidate.href === parsed.href)
          );
        } catch {
          return false;
        }
      });
    } catch {
      return false;
    }
  }

  if (lower.startsWith('sms:') || lower.startsWith('tel:')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'sms:' || parsed.protocol === 'tel:';
    } catch {
      return false;
    }
  }

  if (lower.startsWith('mailto:')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'mailto:') return false;
      if (parsed.hostname || parsed.username || parsed.password) return false;
      if (parsed.pathname.toLowerCase() !== ALLOWED_MAILTO_ADDRESS) return false;
      for (const key of parsed.searchParams.keys()) {
        if (key.toLowerCase() !== 'subject') return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

function isMainEntryUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'omni:' || parsed.hostname !== 'app') return false;
    return parsed.pathname === '/' || parsed.pathname === '/index.html';
  } catch {
    return false;
  }
}

function openLocalDocIfMatched(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ''));
  } catch {
    return false;
  }
  if (parsed.protocol !== 'omni:' || parsed.hostname !== 'app') return false;
  if (parsed.pathname === '/LICENSE') {
    const licensePath = path.join(getRuntimeAppRoot(), 'LICENSE');
    if (fs.existsSync(licensePath)) shell.openPath(licensePath).catch(() => {});
    return true;
  }
  if (parsed.pathname === '/POLICES-OFL.txt') {
    const fontsLicensePath = path.join(getRuntimeAppRoot(), 'POLICES-OFL.txt');
    if (fs.existsSync(fontsLicensePath)) shell.openPath(fontsLicensePath).catch(() => {});
    return true;
  }
  return false;
}

function getHardenedWebPreferences() {
  return {
    preload: PRELOAD_PATH,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    webviewTag: false,
    allowRunningInsecureContent: false,
  };
}

function registerOmniProtocol() {
  const appRoot = path.resolve(getRuntimeAppRoot());

  protocol.handle('omni', async (request) => {
    const method = String(request.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return new Response('Méthode non autorisée.', { status: 405 });
    }

    let parsed;
    try {
      parsed = new URL(request.url);
    } catch {
      return new Response('Requête invalide.', { status: 400 });
    }

    if (parsed.protocol !== 'omni:' || parsed.hostname !== 'app') {
      return new Response('Hôte non autorisé.', { status: 403 });
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(parsed.pathname || '/');
    } catch {
      return new Response('Chemin invalide.', { status: 400 });
    }

    if (decodedPath.includes('\0') || decodedPath.includes('\\')) {
      return new Response('Chemin interdit.', { status: 403 });
    }

    const cleanRel = decodedPath.replace(/^\/+/, '');
    const relPath = cleanRel === '' ? 'index.html' : cleanRel;

    const segments = relPath.split('/');
    if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
      return new Response('Traversée de chemin interdite.', { status: 403 });
    }

    if (BLOCKED_TOP_DIRS.has(segments[0])) {
      return new Response('Accès interdit.', { status: 403 });
    }

    if (!ALLOWED_RUNTIME_FILES.has(relPath)) {
      return new Response('Ressource non autorisée.', { status: 403 });
    }

    const targetPath = path.resolve(appRoot, ...segments);
    if (targetPath !== appRoot && !targetPath.startsWith(appRoot + path.sep)) {
      return new Response('Accès hors racine interdit.', { status: 403 });
    }

    let stat;
    try {
      stat = await fs.promises.stat(targetPath);
    } catch {
      return new Response('Fichier introuvable.', { status: 404 });
    }

    if (!stat.isFile()) {
      return new Response('Ressource invalide.', { status: 403 });
    }

    const baseName = path.basename(targetPath);
    const ext = path.extname(targetPath).toLowerCase();
    const mimeType = baseName === 'LICENSE' ? 'text/plain; charset=utf-8' : MIME_TYPES[ext];
    if (!mimeType) {
      return new Response('Type de fichier non autorisé.', { status: 403 });
    }

    const headers = {
      'Content-Type': mimeType,
      'Content-Length': String(stat.size),
      'Cache-Control': 'no-store',
    };

    if (method === 'HEAD') {
      return new Response(null, { status: 200, headers });
    }

    const body = await fs.promises.readFile(targetPath);
    return new Response(body, { status: 200, headers });
  });
}

function configureNetworkLockdown() {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = String(details.url || '');
    const allowed =
      url.startsWith(`${OMNI_ORIGIN}/`) ||
      url.startsWith('blob:') ||
      url.startsWith('data:') ||
      (!app.isPackaged && url.startsWith('devtools://'));
    callback({ cancel: !allowed });
  });

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const origin = String((details && details.requestingUrl) || (webContents && webContents.getURL()) || '');
    const mediaTypes = Array.isArray(details && details.mediaTypes) ? details.mediaTypes : [];
    const audioOnly = mediaTypes.length === 0 ? true : mediaTypes.every((t) => t === 'audio');
    callback(permission === 'media' && origin.startsWith(`${OMNI_ORIGIN}/`) && audioOnly);
  });

  session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin, details) => {
    const origin = String(requestingOrigin || '');
    const mediaTypeOk = !details || !details.mediaType || details.mediaType === 'audio';
    const mediaTypes = Array.isArray(details && details.mediaTypes) ? details.mediaTypes : [];
    const audioOnly = mediaTypeOk && (mediaTypes.length === 0 ? true : mediaTypes.every((t) => t === 'audio'));
    return permission === 'media' && origin.startsWith(OMNI_ORIGIN) && audioOnly;
  });

  session.defaultSession.on('will-download', (event, item) => {
    const url = String(item.getURL() || '');
    if (!url.startsWith('blob:') && !url.startsWith('data:') && !url.startsWith(`${OMNI_ORIGIN}/`)) {
      event.preventDefault();
      return;
    }
    const suggested = path.basename(item.getFilename() || 'export-refuge');
    item.pause();
    dialog
      .showSaveDialog(mainWindow || undefined, {
        title: 'Enregistrer le fichier',
        defaultPath: path.join(app.getPath('documents'), suggested),
      })
      .then((res) => {
        if (res.canceled || !res.filePath) {
          item.cancel();
          return;
        }
        item.setSavePath(res.filePath);
        item.resume();
      })
      .catch(() => {
        item.cancel();
      });
  });
}

function sendMenuAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('ui:menu-action', action);
  }
}

function buildAppMenu() {
  return Menu.buildFromTemplate([
    {
      label: 'Fichier',
      submenu: [
        { label: 'Accueil', click: () => sendMenuAction('open-accueil') },
        { label: 'Respirer', click: () => sendMenuAction('open-respiration') },
        { label: 'Protocole', click: () => sendMenuAction('open-protocole') },
        { label: 'Journal', click: () => sendMenuAction('open-journal') },
        { type: 'separator' },
        { label: 'Sauvegarde locale…', click: () => sendMenuAction('open-backup') },
        { label: 'Exporter la sauvegarde locale (JSON)…', accelerator: 'CmdOrCtrl+S', click: () => sendMenuAction('export-json') },
        { label: 'Importer un fichier JSON…', accelerator: 'CmdOrCtrl+O', click: () => sendMenuAction('import-json') },
        { type: 'separator' },
        {
          label: 'Ouvrir le dossier de données',
          click: () => {
            if (store) shell.openPath(store.dataDir).catch(() => {});
          },
        },
        { label: 'Créer un raccourci sur le Bureau', click: () => sendMenuAction('create-shortcut') },
        { type: 'separator' },
        { label: 'Quitter', accelerator: 'Alt+F4', role: 'quit' },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { label: 'Réglages', accelerator: 'CmdOrCtrl+,', click: () => sendMenuAction('open-settings') },
        { type: 'separator' },
        { label: 'Plein écran', role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Aide',
      submenu: [
        { label: 'À propos de Refuge', click: () => sendMenuAction('open-about') },
      ],
    },
  ]);
}

function createDesktopShortcutNative() {
  if (process.platform !== 'win32') {
    throw new Error('La création de raccourci Bureau .lnk est réservée à Windows.');
  }

  const shortcutPath = path.join(app.getPath('desktop'), SHORTCUT_FILENAME);
  const spec = resolveShortcutTarget({
    desktopRoot: DESKTOP_ROOT,
    isPackaged: app.isPackaged,
    execPath: process.execPath,
  });

  const operation = fs.existsSync(shortcutPath) ? 'replace' : 'create';
  const written = shell.writeShortcutLink(shortcutPath, operation, {
    target: spec.targetPath,
    args: spec.arguments || undefined,
    cwd: spec.workingDirectory,
    description: spec.description,
    icon: spec.iconPath || undefined,
    iconIndex: 0,
    appUserModelId: APP_USER_MODEL_ID,
  });

  if (!written) {
    return createWindowsShortcutWithPowerShell(spec, { shortcutPath });
  }

  return {
    ok: true,
    shortcutPath,
    targetPath: spec.targetPath,
    workingDirectory: spec.workingDirectory,
    iconPath: spec.iconPath,
  };
}

function resolveSaveFilters(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.png') return [{ name: 'Image PNG', extensions: ['png'] }];
  if (ext === '.csv') return [{ name: 'Tableau CSV', extensions: ['csv'] }];
  if (ext === '.json') return [{ name: 'Fichier JSON', extensions: ['json'] }];
  return [{ name: 'Tous les fichiers', extensions: ['*'] }];
}

function toExportBuffer(payload = {}) {
  if (Buffer.isBuffer(payload.bytes)) return payload.bytes;
  if (payload.bytes instanceof Uint8Array) {
    return Buffer.from(payload.bytes.buffer, payload.bytes.byteOffset, payload.bytes.byteLength);
  }
  if (ArrayBuffer.isView(payload.bytes)) {
    return Buffer.from(payload.bytes.buffer, payload.bytes.byteOffset, payload.bytes.byteLength);
  }
  if (payload.bytes instanceof ArrayBuffer) {
    return Buffer.from(payload.bytes);
  }
  if (Array.isArray(payload.bytes)) {
    return Buffer.from(payload.bytes);
  }
  return Buffer.from(String(payload.content || ''), 'utf8');
}

function registerIpcHandlers() {
  ipcMain.on('storage:get-theme-init-sync', (event) => {
    event.returnValue = store
      ? store.getThemeInitSync()
      : { palette: 'refuge', themeClair: false, echelle: 1, bouclierAuDemarrage: false };
  });
  ipcMain.handle('storage:get-info', () => store.getInfo());
  ipcMain.handle('storage:get-data', () => store.getData());
  ipcMain.handle('storage:save-data', (_event, payload) => store.saveData(payload));
  ipcMain.handle('storage:replace-all', (_event, payload) => store.replaceAll(payload));
  ipcMain.handle('storage:get-voice', (_event, id) => store.getVoiceNote(id));
  ipcMain.handle('storage:save-voice', (_event, id, payload) => store.saveVoiceNote(id, payload));
  ipcMain.handle('storage:delete-voice', (_event, id) => store.deleteVoiceNote(id));
  ipcMain.handle('storage:list-voice-durations', () => store.listVoiceDurations());

  ipcMain.handle('backup:save-json', async (_event, payload = {}) => {
    const rawName =
      typeof payload.defaultFileName === 'string' && payload.defaultFileName.trim()
        ? path.basename(payload.defaultFileName.trim())
        : 'sauvegarde-refuge.json';

    const saveRes = await dialog.showSaveDialog(mainWindow || undefined, {
      title: 'Exporter en JSON',
      defaultPath: path.join(app.getPath('documents'), rawName),
      filters: [{ name: 'Fichier JSON', extensions: ['json'] }],
    });

    if (saveRes.canceled || !saveRes.filePath) {
      return { ok: false, canceled: true };
    }

    writeBufferAtomic(saveRes.filePath, Buffer.from(String(payload.content || ''), 'utf8'));
    return { ok: true, canceled: false, location: saveRes.filePath };
  });

  ipcMain.handle('backup:open-json', async () => {
    const openRes = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Importer un fichier JSON',
      defaultPath: app.getPath('documents'),
      properties: ['openFile'],
      filters: [{ name: 'Fichier JSON', extensions: ['json'] }],
    });

    if (openRes.canceled || !openRes.filePaths || openRes.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }

    const filePath = openRes.filePaths[0];
    const stat = fs.statSync(filePath);
    if (stat.size > MAX_JSON_IMPORT_BYTES) {
      throw new Error('Le fichier JSON sélectionné dépasse 20 Mo.');
    }

    const content = fs.readFileSync(filePath, 'utf8');
    return {
      ok: true,
      canceled: false,
      content,
      fileName: path.basename(filePath),
      location: filePath,
    };
  });

  ipcMain.handle('backup:save-file', async (_event, payload = {}) => {
    const rawName =
      typeof payload.defaultFileName === 'string' && payload.defaultFileName.trim()
        ? path.basename(payload.defaultFileName.trim())
        : 'export-refuge';

    const saveRes = await dialog.showSaveDialog(mainWindow || undefined, {
      title: 'Enregistrer le fichier',
      defaultPath: path.join(app.getPath('documents'), rawName),
      filters: resolveSaveFilters(rawName),
    });

    if (saveRes.canceled || !saveRes.filePath) {
      return { ok: false, canceled: true };
    }

    writeBufferAtomic(saveRes.filePath, toExportBuffer(payload));
    return { ok: true, canceled: false, location: saveRes.filePath };
  });

  ipcMain.handle('shell:open-data-dir', async () => {
    if (!store) return false;
    const errMsg = await shell.openPath(store.dataDir);
    return errMsg === '';
  });

  ipcMain.handle('shortcut:create', () => createDesktopShortcutNative());

  ipcMain.handle('external:open', async (_event, url) => {
    if (!isAllowedExternalUrl(url)) {
      throw new Error('Adresse externe non autorisée.');
    }
    await shell.openExternal(url);
    return true;
  });
}

function createMainWindow() {
  const savedBounds = store.getWindowState();
  mainWindow = new BrowserWindow({
    width: savedBounds ? savedBounds.width : 960,
    height: savedBounds ? savedBounds.height : 780,
    x: savedBounds && Number.isFinite(savedBounds.x) ? savedBounds.x : undefined,
    y: savedBounds && Number.isFinite(savedBounds.y) ? savedBounds.y : undefined,
    minWidth: 420,
    minHeight: 520,
    show: !isSmokeTest,
    backgroundColor: '#14111d',
    title: 'Refuge',
    icon: resolveAppIcon(),
    autoHideMenuBar: false,
    webPreferences: getHardenedWebPreferences(),
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (openLocalDocIfMatched(url)) {
      return { action: 'deny' };
    }
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (isMainEntryUrl(targetUrl)) return;
    event.preventDefault();
    if (openLocalDocIfMatched(targetUrl)) return;
    if (isAllowedExternalUrl(targetUrl)) {
      shell.openExternal(targetUrl).catch(() => {});
    }
  });

  mainWindow.on('close', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.isMinimized() && !mainWindow.isMaximized()) {
      store.saveWindowState(mainWindow.getBounds());
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(ENTRY_URL);
}

async function runSmokeProbe() {
  const externalRequests = [];
  const consoleErrors = [];
  const pageErrors = [];

  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = String(details.url || '');
    if (/^https?:\/\//i.test(url)) externalRequests.push(url);
    const allowed =
      url.startsWith(`${OMNI_ORIGIN}/`) ||
      url.startsWith('blob:') ||
      url.startsWith('data:') ||
      (!app.isPackaged && url.startsWith('devtools://'));
    callback({ cancel: !allowed });
  });

  mainWindow.webContents.on('console-message', (event) => {
    if (event && typeof event.level === 'number' && event.level >= 3) {
      consoleErrors.push(event.message);
    }
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    pageErrors.push(`render-process-gone:${details.reason}`);
  });

  try {
    const probe = await mainWindow.webContents.executeJavaScript(`(async () => {
      const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
      for (let i = 0; i < 120; i += 1) {
        if (document.documentElement && document.documentElement.dataset.pret === 'true') break;
        await wait(100);
      }

      const testPayload = {
        version: 3,
        reglages: {
          nom: 'Sam',
          tel: '0601020304',
          palette: 'lavande',
          themeClair: false,
          echelle: 1.15,
          bouclierAuDemarrage: false,
        },
        crises: [
          { id: 1, ts: 1700000000000, duree: 2, intensite: 3, declencheurs: ['bruit'], note: 'Calme retrouvé' },
        ],
        protocole: { coches: ['lumiere'], libres: [], contactNom: 'Sam', contactTel: '0601020304', fond: 'sombre', monte: { coches: [], libres: [] }, emotions: [], maj: 1700000000000 },
        liens: [{ id: 1, titre: 'Respiration', url: 'https://example.org/calme' }],
        emotionsCoches: { jour: '2026-12-28', coches: {} },
        derniereSauvegarde: 1700000000000,
        nextCriseId: 2,
        nextLienId: 2,
      };

      await window.omniDesktop.storage.saveData(testPayload);
      const readBack = await window.omniDesktop.storage.getData();
      const info = await window.omniDesktop.storage.getInfo();
      const themeInit = window.omniDesktop.storage.getThemeInitSync();

      const voiceBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x55]);
      await window.omniDesktop.storage.saveVoiceNote(1, {
        data: voiceBytes,
        type: 'audio/webm',
        duree: 4.5,
        ts: 1700000000500,
      });
      const readVoice = await window.omniDesktop.storage.getVoiceNote(1);
      const durations = await window.omniDesktop.storage.listVoiceDurations();
      const voiceRoundTripOk = Boolean(
        readVoice &&
        readVoice.type === 'audio/webm' &&
        readVoice.duree === 4.5 &&
        readVoice.data &&
        readVoice.data.length === voiceBytes.length &&
        readVoice.data[0] === 0x1a &&
        readVoice.data[5] === 0x55 &&
        durations &&
        durations['1'] === 4.5
      );
      await window.omniDesktop.storage.deleteVoiceNote(1);
      const afterDeleteVoice = await window.omniDesktop.storage.getVoiceNote(1);

      const ongletReglages = document.getElementById('onglet-reglages');
      if (ongletReglages) ongletReglages.click();
      await wait(80);

      const groupeDesktop = document.getElementById('groupe-desktop-sauvegarde');
      const btnRaccourci = document.getElementById('btn-creer-raccourci');
      const avisMaj = document.getElementById('avis-mise-a-jour');
      const carteMaj = document.getElementById('carte-mise-a-jour');
      const groupeInstall = document.getElementById('groupe-installation');

      let swRegs = [];
      try {
        if (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistrations === 'function') {
          swRegs = await navigator.serviceWorker.getRegistrations();
        }
      } catch {
        swRegs = [];
      }

      const iconRes = await fetch('omni://app/icon-512.png');
      const blockedStoreAssetRes = await fetch('omni://app/assets/store-icon-512.png').catch(() => ({ status: 403 }));
      const blockedDesktopRes = await fetch('omni://app/desktop/main.js').catch(() => ({ status: 403 }));
      const blockedPackageRes = await fetch('omni://app/package.json').catch(() => ({ status: 403 }));

      return {
        locationHref: location.href,
        ready: document.documentElement.dataset.pret === 'true',
        hasDesktopBridge: Boolean(window.omniDesktop && window.omniDesktop.isDesktop),
        hasShortcutApi: Boolean(window.omniDesktop?.shortcut && typeof window.omniDesktop.shortcut.create === 'function'),
        backupDesktopVisible: Boolean(groupeDesktop && !groupeDesktop.hidden && btnRaccourci && btnRaccourci.offsetParent !== null),
        updateBannerHidden: Boolean(
          (!avisMaj || avisMaj.hidden === true || avisMaj.classList.contains('masque')) &&
          (!carteMaj || carteMaj.hidden === true || carteMaj.classList.contains('masque'))
        ),
        installGroupHidden: Boolean(!groupeInstall || groupeInstall.hidden === true || groupeInstall.classList.contains('masque')),
        serviceWorkerDisabled: Boolean((!navigator.serviceWorker || !navigator.serviceWorker.controller) && swRegs.length === 0),
        roundTripOk: Boolean(
          readBack &&
          Array.isArray(readBack.crises) &&
          readBack.crises[0].note === 'Calme retrouvé' &&
          readBack.reglages &&
          readBack.reglages.nom === 'Sam'
        ),
        voiceRoundTripOk: Boolean(voiceRoundTripOk && afterDeleteVoice === null),
        themeInitOk: Boolean(
          themeInit &&
          themeInit.palette === 'lavande' &&
          themeInit.themeClair === false &&
          themeInit.echelle === 1.15 &&
          themeInit.bouclierAuDemarrage === false
        ),
        dataDir: info.dataDir,
        iconStatus: iconRes.status,
        blockedStoreAssetStatus: blockedStoreAssetRes.status,
        blockedDesktopStatus: blockedDesktopRes.status,
        blockedPackageStatus: blockedPackageRes.status,
      };
    })()`);

    await new Promise((ok) => setTimeout(ok, 200));
    const allFiles = fs.readdirSync(store.dataDir, { recursive: true }).map(String);
    const hasStaleTmp = allFiles.some((f) => f.endsWith('.tmp'));
    const storeFileExists = fs.existsSync(store.storePath);

    const ok =
      probe.locationHref.startsWith(`${OMNI_ORIGIN}/`) &&
      probe.ready === true &&
      probe.hasDesktopBridge === true &&
      probe.hasShortcutApi === true &&
      probe.backupDesktopVisible === true &&
      probe.updateBannerHidden === true &&
      probe.installGroupHidden === true &&
      probe.serviceWorkerDisabled === true &&
      probe.roundTripOk === true &&
      probe.voiceRoundTripOk === true &&
      probe.themeInitOk === true &&
      probe.iconStatus === 200 &&
      probe.blockedStoreAssetStatus === 403 &&
      probe.blockedDesktopStatus === 403 &&
      probe.blockedPackageStatus === 403 &&
      storeFileExists &&
      !hasStaleTmp &&
      externalRequests.length === 0 &&
      consoleErrors.length === 0 &&
      pageErrors.length === 0;

    console.log(JSON.stringify({
      ok,
      probe,
      storeFileExists,
      hasStaleTmp,
      externalRequests,
      consoleErrors,
      pageErrors,
    }));
    app.exit(ok ? 0 : 1);
  } catch (error) {
    console.error('Échec du smoke test desktop :', error);
    app.exit(1);
  }
}

const gotSingleInstanceLock = isSmokeTest ? true : app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady()
    .then(() => {
      store = createDesktopStore(resolvedDataDir);
      registerOmniProtocol();
      configureNetworkLockdown();
      Menu.setApplicationMenu(buildAppMenu());
      registerIpcHandlers();
      createMainWindow();

      if (isSmokeTest && mainWindow) {
        mainWindow.webContents.once('did-finish-load', () => {
          runSmokeProbe();
        });
      }
    })
    .catch((error) => {
      console.error('Erreur au démarrage de Refuge desktop :', error);
      app.exit(1);
    });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
