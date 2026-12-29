// =====================================================================
// Refuge — © 2026 Ferrus Dantioch
// Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans LICENSE)
// https://creativecommons.org/licenses/by-nc-nd/4.0/
// =====================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUNTIME_FILES, getWebCoreFiles } from './web-assets.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export function prepareWebDir(rootDir = ROOT, { strict = true } = {}) {
  const wwwDir = path.join(rootDir, 'www');
  const files = getWebCoreFiles(rootDir);

  if (strict) {
    const missing = RUNTIME_FILES.filter((rel) => !files.includes(rel));
    if (missing.length > 0) {
      throw new Error(`Fichiers runtime manquants : ${missing.join(', ')}`);
    }
  }

  fs.rmSync(wwwDir, { recursive: true, force: true });
  fs.mkdirSync(wwwDir, { recursive: true });

  for (const rel of files) {
    const src = path.join(rootDir, ...rel.split('/'));
    if (!fs.existsSync(src)) {
      throw new Error(`Fichier socle manquant : ${rel}`);
    }
    const dest = path.join(wwwDir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }

  return { wwwDir, count: files.length, files };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const nonStrict = process.argv.includes('--non-strict');
  const { wwwDir, count } = prepareWebDir(ROOT, { strict: !nonStrict });
  console.log(`Socle web prêt pour Capacitor (${count} fichiers) : ${wwwDir}`);
}
