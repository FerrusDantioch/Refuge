/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..');

export const RUNTIME_FILES = [
  'LICENSE',
  'POLICES-OFL.txt',
  'app.js',
  'apple-touch-icon.png',
  'environnement.js',
  'icon-192.png',
  'icon-512.png',
  'index.html',
  'jetbrains-mono.woff2',
  'literata.woff2',
  'manifest.webmanifest',
  'maskable-192.png',
  'maskable-512.png',
  'oxanium.woff2',
  'sauvegarde.js',
  'stockage.js',
  'styles.css',
  'theme-init.js',
  'version.js',
];

export const EXCLUDED_PREFIXES = [
  'assets/store-',
  'desktop/',
  'android/',
  'tests/',
  'scripts/',
  'www/',
  'node_modules/',
];

export const EXCLUDED_EXACT = new Set([
  'sw.js',
  'manifest.json',
  'package.json',
  'package-lock.json',
  'capacitor.config.json',
]);

export function getWebCoreFiles(rootDir = DEFAULT_ROOT) {
  const files = [];

  for (const rel of RUNTIME_FILES) {
    if (EXCLUDED_PREFIXES.some((prefix) => rel.startsWith(prefix))) continue;
    if (EXCLUDED_EXACT.has(rel) || rel.endsWith('.md')) continue;
    if (fs.existsSync(path.join(rootDir, ...rel.split('/')))) {
      files.push(rel);
    }
  }

  return files;
}

export const WEB_CORE_FILES = getWebCoreFiles(DEFAULT_ROOT);
