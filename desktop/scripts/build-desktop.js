/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { packager } = require('@electron/packager');

const DESKTOP_ROOT = path.resolve(__dirname, '..');
const APP_ROOT = path.resolve(DESKTOP_ROOT, '..');
const pkg = require('../package.json');
const electronPkg = require('../node_modules/electron/package.json');

const FALLBACK_RUNTIME_FILES = [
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
];

async function resolveRuntimeWebFiles() {
  const webAssetsPath = path.join(APP_ROOT, 'scripts', 'web-assets.mjs');
  if (fs.existsSync(webAssetsPath)) {
    const mod = await import(pathToFileURL(webAssetsPath).href);
    const list = mod.RUNTIME_FILES || mod.WEB_CORE_FILES || mod.WEB_RUNTIME_FILES || mod.WEB_ASSETS || mod.default;
    if (Array.isArray(list) && list.length > 0) {
      return list;
    }
  }
  return FALLBACK_RUNTIME_FILES;
}

function hasReadableCachedElectronZip(version) {
  const zipName = `electron-v${version}-win32-x64.zip`;
  const candidates = [];
  if (process.env.electron_config_cache && process.env.electron_config_cache.trim()) {
    candidates.push(path.resolve(process.env.electron_config_cache.trim()));
  }
  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'electron', 'Cache'));
  }

  for (const cacheRoot of candidates) {
    try {
      const directZip = path.join(cacheRoot, zipName);
      if (fs.existsSync(directZip)) {
        fs.accessSync(directZip, fs.constants.R_OK);
        return true;
      }
      for (const entry of fs.readdirSync(cacheRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const nestedZip = path.join(cacheRoot, entry.name, zipName);
        if (fs.existsSync(nestedZip)) {
          fs.accessSync(nestedZip, fs.constants.R_OK);
          return true;
        }
      }
    } catch {
      // Cache non accessible : bascule sur dist/ local
    }
  }
  return false;
}

function createElectronZipFallback(distDir, zipPath) {
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  fs.rmSync(zipPath, { force: true });
  const srcB64 = Buffer.from(path.resolve(distDir), 'utf8').toString('base64');
  const dstB64 = Buffer.from(path.resolve(zipPath), 'utf8').toString('base64');
  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    `$src = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${srcB64}'))`,
    `$dst = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${dstB64}'))`,
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    '[System.IO.Compression.ZipFile]::CreateFromDirectory($src, $dst, [System.IO.Compression.CompressionLevel]::Fastest, $false)',
  ].join('\n');
  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { windowsHide: true },
  );
}

async function buildDesktop() {
  const iconPath = path.join(DESKTOP_ROOT, 'assets', 'icon.ico');
  if (!fs.existsSync(iconPath)) {
    throw new Error(`Icône desktop introuvable : ${iconPath}. Lance d'abord scripts/generate-icon.js.`);
  }

  const runtimeWebFiles = await resolveRuntimeWebFiles();
  const stageDir = path.join(DESKTOP_ROOT, '.stage-build');
  const tempZipDir = path.join(DESKTOP_ROOT, '.electron-zip-cache');
  const outDir = path.join(DESKTOP_ROOT, 'dist');
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.rmSync(tempZipDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(stageDir, 'app'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'assets'), { recursive: true });

  for (const file of ['main.js', 'preload.js', 'storage-store.js', 'shortcut-helper.js', 'package.json']) {
    fs.copyFileSync(path.join(DESKTOP_ROOT, file), path.join(stageDir, file));
  }
  fs.copyFileSync(iconPath, path.join(stageDir, 'assets', 'icon.ico'));
  const pngIcon = path.join(DESKTOP_ROOT, 'assets', 'icon.png');
  if (fs.existsSync(pngIcon)) {
    fs.copyFileSync(pngIcon, path.join(stageDir, 'assets', 'icon.png'));
  }

  for (const rel of runtimeWebFiles) {
    if (rel === 'sw.js') continue;
    const src = path.join(APP_ROOT, ...rel.split('/'));
    if (!fs.existsSync(src)) {
      throw new Error(`Fichier runtime web introuvable : ${rel}`);
    }
    const dest = path.join(stageDir, 'app', ...rel.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }

  const packagerOptions = {
    dir: stageDir,
    out: outDir,
    name: 'Refuge',
    executableName: 'Refuge',
    platform: 'win32',
    arch: 'x64',
    electronVersion: electronPkg.version,
    appVersion: pkg.version,
    appCopyright: '© 2026 Ferrus Dantioch — CC BY-NC-ND 4.0',
    icon: iconPath,
    overwrite: true,
    asar: false,
    prune: false,
    win32metadata: {
      CompanyName: 'Ferrus Dantioch — Omni-Système',
      FileDescription: 'Refuge — Repères de calme, bouclier sensoriel et journal personnel',
      ProductName: 'Refuge',
      OriginalFilename: 'Refuge.exe',
    },
  };

  if (process.env.ELECTRON_ZIP_DIR && process.env.ELECTRON_ZIP_DIR.trim()) {
    packagerOptions.electronZipDir = path.resolve(process.env.ELECTRON_ZIP_DIR.trim());
  } else if (!hasReadableCachedElectronZip(electronPkg.version)) {
    const localDistDir = path.join(DESKTOP_ROOT, 'node_modules', 'electron', 'dist');
    if (fs.existsSync(path.join(localDistDir, 'electron.exe'))) {
      const zipPath = path.join(tempZipDir, `electron-v${electronPkg.version}-win32-x64.zip`);
      createElectronZipFallback(localDistDir, zipPath);
      packagerOptions.electronZipDir = tempZipDir;
    }
  }

  try {
    const appPaths = await packager(packagerOptions);
    let bundleDir = appPaths[0];
    const expectedBundleDir = path.join(outDir, 'Refuge-win32-x64');
    if (bundleDir !== expectedBundleDir && fs.existsSync(bundleDir)) {
      if (fs.existsSync(expectedBundleDir)) {
        fs.rmSync(expectedBundleDir, { recursive: true, force: true });
      }
      fs.renameSync(bundleDir, expectedBundleDir);
      bundleDir = expectedBundleDir;
    }
    const exePath = path.join(bundleDir, 'Refuge.exe');
    if (!fs.existsSync(exePath)) {
      throw new Error(`Exécutable attendu introuvable : ${exePath}`);
    }
    const sizeMb = (fs.statSync(exePath).size / (1024 * 1024)).toFixed(1);
    console.log(`Build PC terminé : ${exePath} (${sizeMb} Mo)`);
    return exePath;
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
    fs.rmSync(tempZipDir, { recursive: true, force: true });
  }
}

if (require.main === module) {
  buildDesktop().catch((err) => {
    console.error('Échec du build desktop Refuge :', err);
    process.exit(1);
  });
}

module.exports = { buildDesktop };
