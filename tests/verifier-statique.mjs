/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const readText = (rel) => fs.readFileSync(path.join(ROOT, ...rel.split('/')), 'utf8');
const existsRel = (rel) => {
  const full = path.join(ROOT, ...rel.split('/'));
  return fs.existsSync(full) && fs.statSync(full).isFile();
};

function listFiles(dirRel, extFilter = null) {
  const start = path.join(ROOT, ...dirRel.split('/'));
  if (!fs.existsSync(start)) return [];
  const results = [];
  const walk = (absDir, relPrefix) => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const abs = path.join(absDir, entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(abs, rel);
      else if (entry.isFile() && (!extFilter || extFilter(rel))) results.push(rel);
    }
  };
  walk(start, dirRel.replace(/\/+$/, ''));
  return results.sort();
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function parsePngInfo(rel, { decodeAlpha = false } = {}) {
  const buf = fs.readFileSync(path.join(ROOT, ...rel.split('/')));
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.subarray(0, 8).equals(sig), `${rel} : signature PNG invalide`);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let hasTrns = false;
  const idatChunks = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data.readUInt8(8);
      colorType = data.readUInt8(9);
    } else if (type === 'tRNS') {
      hasTrns = true;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }

  let minAlpha = (colorType === 4 || colorType === 6 || hasTrns) ? 0 : 255;
  if (decodeAlpha) {
    if (colorType === 2 && !hasTrns) {
      minAlpha = 255;
    } else if (colorType === 6 && bitDepth === 8 && idatChunks.length > 0) {
      const raw = zlib.inflateSync(Buffer.concat(idatChunks));
      const bpp = 4;
      const stride = width * bpp;
      let prev = Buffer.alloc(stride);
      let minSeen = 255;
      let offset = 0;
      for (let y = 0; y < height; y += 1) {
        const filter = raw[offset];
        offset += 1;
        const row = Buffer.alloc(stride);
        for (let i = 0; i < stride; i += 1) {
          const x = raw[offset + i];
          const a = i >= bpp ? row[i - bpp] : 0;
          const b = prev[i];
          const c = i >= bpp ? prev[i - bpp] : 0;
          let val = x;
          if (filter === 1) val = (x + a) & 0xff;
          else if (filter === 2) val = (x + b) & 0xff;
          else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
          else if (filter === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
          row[i] = val;
          if ((i & 3) === 3 && val < minSeen) minSeen = val;
        }
        offset += stride;
        prev = row;
      }
      minAlpha = minSeen;
    }
  }

  return {
    width,
    height,
    bitDepth,
    colorType,
    hasAlphaChannel: colorType === 4 || colorType === 6 || hasTrns,
    minAlpha,
    size: buf.length,
  };
}

function stripHtmlComments(html) { return html.replace(/<!--[\s\S]*?-->/g, ''); }
function stripCssComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ''); }
function stripJsComments(js) {
  let out = '';
  let i = 0;
  const n = js.length;
  let lastSig = '';
  const isRegexStart = () => !lastSig || '([{=,:;!&|?+-*%~^<>'.includes(lastSig)
    || /\b(?:return|throw|case|in|of|typeof|void|delete|await|yield|else|do)$/.test(out.slice(-12));
  while (i < n) {
    const ch = js[i];
    const next = js[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch; out += ch; i += 1;
      while (i < n) {
        const c = js[i]; out += c;
        if (c === '\\') { i += 1; if (i < n) out += js[i++]; continue; }
        i += 1; if (c === q) break;
      }
      lastSig = q; continue;
    }
    if (ch === '/' && next === '/') { i += 2; while (i < n && js[i] !== '\n' && js[i] !== '\r') i += 1; continue; }
    if (ch === '/' && next === '*') { i += 2; while (i < n && !(js[i] === '*' && js[i + 1] === '/')) i += 1; i += 2; out += ' '; continue; }
    if (ch === '/' && isRegexStart()) {
      out += ch; i += 1; let inClass = false;
      while (i < n) {
        const c = js[i]; out += c;
        if (c === '\\') { i += 1; if (i < n) out += js[i++]; continue; }
        if (c === '[') inClass = true; else if (c === ']' && inClass) inClass = false;
        else if (c === '/' && !inClass) { i += 1; break; }
        if (c === '\n' || c === '\r') { i += 1; break; }
        i += 1;
      }
      lastSig = '/'; continue;
    }
    out += ch;
    if (!/\s/.test(ch)) lastSig = ch;
    i += 1;
  }
  return out;
}

function maskJsConstBlock(code, constName) {
  const re = new RegExp(`const\\s+${constName}\\s*=\\s*\\[([\\s\\S]*?)\\](?:\\.join\\([^)]*\\))?\\s*;`, 'g');
  return code.replace(re, `const ${constName} = [];`);
}

const RUNTIME_JS_RACINE = [
  'version.js',
  'theme-init.js',
  'environnement.js',
  'stockage.js',
  'sauvegarde.js',
  'app.js',
];

const checks = [
  {
    name: 'LICENSE intact (taille LF 43 184 o et SHA-256)',
    run() {
      const raw = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
      const data = Buffer.from(raw.replace(/\r\n/g, '\n'), 'utf8');
      assert.equal(data.length, 43184);
      const sha = crypto.createHash('sha256').update(data).digest('hex');
      assert.equal(sha, '0483fae80ead6506beafd3258fea07f5ff23bb81e2fbd41daf137d58798a14fb');
    },
  },
  {
    name: 'Cohérence version 2.3.0 / versionCode 230 et source unique version.js',
    run() {
      const versionJs = readText('version.js');
      assert.match(versionJs, /REFUGE_VERSION\s*=\s*'2\.3\.0'/);
      const version = require('../version.js');
      assert.equal(version, '2.3.0');

      const rootPkg = JSON.parse(readText('package.json'));
      const desktopPkg = JSON.parse(readText('desktop/package.json'));
      assert.equal(rootPkg.version, version);
      assert.equal(desktopPkg.version, version);
      assert.equal(rootPkg.license, 'CC-BY-NC-ND-4.0');
      assert.equal(desktopPkg.license, 'CC-BY-NC-ND-4.0');

      const html = readText('index.html');
      assert.match(html, /id="numero-version"[^>]*>[^<]*2\.3\.0</);
      assert.ok(readText('README.md').includes('2.3.0'));
      assert.ok(readText('MULTI-TARGET-PREP.md').includes('2.3.0'));
      assert.ok(readText('MULTI-TARGET-PREP.md').includes('230'));

      const gradle = readText('android/app/build.gradle');
      assert.match(gradle, /namespace\s+"com\.omnisysteme\.refuge"/);
      assert.match(gradle, /applicationId\s+"com\.omnisysteme\.refuge"/);
      assert.match(gradle, /\bversionCode\s+230\b/);
      assert.match(gradle, /\bversionName\s+"2\.3\.0"/);
    },
  },
  {
    name: 'Service Worker complet (SHA-256 refuge-cache-*, refuge-choix) et désactivé en natif',
    run() {
      assert.equal(existsRel('manifest.json'), false, 'manifest.json obsolète doit être supprimé');
      const sw = readText('sw.js');
      assert.ok(sw.includes("'refuge-cache-'"), "sw.js doit définir le préfixe 'refuge-cache-'");
      assert.equal(/const\s+CACHE\s*=\s*'refuge-v\d+'/.test(sw), false, 'sw.js ne doit pas définir de CACHE statique refuge-vN');
      assert.equal(/\bconst\s+VERSION\s*=/.test(sw), false, 'sw.js ne doit pas définir de VERSION manuelle');
      assert.ok(sw.includes('crypto.subtle.digest'), 'sw.js doit utiliser SHA-256');
      assert.ok(sw.includes("'refuge-choix'"), "sw.js doit conserver 'refuge-choix'");
      assert.equal(/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(sw), false, 'sw.js ne doit contenir aucune route Google Fonts');

      const match = sw.match(/const\s+(?:COQUILLE|FICHIERS)\s*=\s*\[([\s\S]*?)\];/);
      assert.ok(match, 'sw.js : tableau COQUILLE/FICHIERS manquant');
      const fichiers = [...match[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
      for (const rel of fichiers) {
        const cible = rel === './' ? 'index.html' : rel.replace(/^\.\//, '');
        assert.ok(existsRel(cible), `Fichier manquant pour sw.js : ${rel}`);
      }
      assert.equal(
        fichiers.some((f) => /store-|(?:^|\/)(?:desktop|android|tests|scripts|www)\//.test(f)),
        false,
        'sw.js ne doit pas inclure store-*, desktop/, android/, tests/, scripts/ ou www/',
      );

      const attendus = [
        './', './index.html', './theme-init.js', './styles.css',
        './version.js', './environnement.js', './stockage.js', './sauvegarde.js', './app.js',
        './manifest.webmanifest',
        './oxanium.woff2', './literata.woff2', './jetbrains-mono.woff2',
        './POLICES-OFL.txt', './LICENSE',
        './icon-192.png', './icon-512.png',
        './maskable-192.png', './maskable-512.png',
        './apple-touch-icon.png',
      ];
      for (const req of attendus) {
        assert.ok(fichiers.includes(req), `${req} absent de sw.js COQUILLE/FICHIERS`);
      }

      const installBlock = sw.match(/addEventListener\('install'[\s\S]*?\r?\n\}\);/);
      assert.ok(installBlock, 'sw.js : listener install manquant');
      assert.equal(/skipWaiting\s*\(/.test(stripJsComments(installBlock[0])), false, 'sw.js ne doit pas appeler skipWaiting() dans install');

      const appJs = readText('app.js');
      assert.ok(appJs.includes('estEnvironnementNatif()'), 'app.js doit désactiver le SW en environnement natif');
      assert.ok(appJs.includes('unregister'), 'app.js doit désinscrire tout SW résiduel en natif');
    },
  },
  {
    name: 'CSP stricte (font-src, media-src blob:), IDs multi-cibles et zéro localStorage/indexedDB/sessionStorage direct',
    run() {
      const html = readText('index.html');
      const cspMatch = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
      assert.ok(cspMatch, 'Balise CSP manquante');
      for (const d of [
        "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'",
        "font-src 'self'", "connect-src 'self'", "media-src 'self' blob:",
        "worker-src 'self'", "manifest-src 'self'",
        "object-src 'none'", "base-uri 'none'", "form-action 'none'",
      ]) {
        assert.ok(cspMatch[1].includes(d), `Directive CSP manquante : ${d}`);
      }
      assert.equal(/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(html), false, 'index.html ne doit contenir aucun lien Google Fonts');

      const clean = stripHtmlComments(html);
      assert.equal(/<style[\s>]/i.test(clean), false, 'Balise <style> interdite dans index.html');
      assert.equal(/\sstyle="/i.test(clean), false, 'Attribut style= interdit dans index.html');
      assert.equal(/\son[a-z]+\s*=/i.test(clean), false, 'Gestionnaire inline on*= interdit dans index.html');

      for (const id of [
        'alerte-stockage', 'alerte-stockage-texte', 'btn-alerte-stockage-fermer',
        'section-sauvegarde-locale', 'info-stockage', 'groupe-desktop-sauvegarde',
        'btn-creer-raccourci', 'btn-ouvrir-dossier-donnees',
        'restaurer-confirmation', 'restaurer-resume',
        'numero-version', 'groupe-installation',
      ]) {
        assert.ok(clean.includes(`id="${id}"`), `index.html : #${id} manquant`);
      }

      // Exemptions explicites uniquement dans environnement.js et stockage.js (migration non destructive 'refuge' v3 & refuge.*)
      for (const jsRel of ['app.js', 'sauvegarde.js', 'theme-init.js', 'version.js']) {
        const code = stripJsComments(readText(jsRel));
        assert.equal(/\blocalStorage\b/.test(code), false, `${jsRel} ne doit pas appeler localStorage directement`);
        assert.equal(/\bindexedDB\b/.test(code), false, `${jsRel} ne doit pas appeler indexedDB directement`);
        assert.equal(/\bsessionStorage\b/.test(code), false, `${jsRel} ne doit pas appeler sessionStorage directement`);
      }
    },
  },
  {
    name: 'Manifeste, polices .woff2, identité Refuge, zéro #a777ff dans styles.css & safe-area-inset',
    run() {
      const manifest = JSON.parse(readText('manifest.webmanifest'));
      assert.equal(manifest.id, '/Refuge/index.html');
      assert.equal(manifest.name, 'Refuge — aide en crise sensorielle');
      assert.equal(manifest.short_name, 'Refuge');
      assert.equal(manifest.start_url, './index.html');
      assert.equal(manifest.display, 'standalone');
      assert.equal(manifest.background_color, '#14111d');
      assert.equal(manifest.theme_color, '#14111d');

      const i192 = parsePngInfo('icon-192.png');
      const i512 = parsePngInfo('icon-512.png');
      const m192 = parsePngInfo('maskable-192.png', { decodeAlpha: true });
      const m512 = parsePngInfo('maskable-512.png', { decodeAlpha: true });
      const apple = parsePngInfo('apple-touch-icon.png', { decodeAlpha: true });
      assert.equal(i192.width, 192); assert.equal(i192.height, 192);
      assert.equal(i512.width, 512); assert.equal(i512.height, 512);
      assert.equal(m192.width, 192); assert.equal(m192.height, 192); assert.equal(m192.minAlpha, 255);
      assert.equal(m512.width, 512); assert.equal(m512.height, 512); assert.equal(m512.minAlpha, 255);
      assert.equal(apple.width, 180); assert.equal(apple.height, 180); assert.equal(apple.minAlpha, 255);

      assert.ok(existsRel('POLICES-OFL.txt'), 'POLICES-OFL.txt manquant');
      for (const fontName of ['oxanium.woff2', 'literata.woff2', 'jetbrains-mono.woff2']) {
        assert.ok(existsRel(fontName), `${fontName} manquant`);
        const buf = fs.readFileSync(path.join(ROOT, fontName));
        assert.equal(buf.readUInt32BE(0), 0x774F4632, `${fontName} : signature wOF2 invalide`);
      }

      const css = stripCssComments(readText('styles.css'));
      for (const tok of ['@font-face', 'Oxanium', 'Literata', 'JetBrains Mono']) {
        assert.ok(css.includes(tok), `styles.css : "${tok}" manquant`);
      }
      assert.equal(/#a777ff\b/i.test(css), false, 'styles.css ne doit jamais contenir #a777ff (bouclier et gammes sensorielles préservés)');
      assert.match(css, /env\(safe-area-inset-top/);
      assert.match(css, /env\(safe-area-inset-bottom/);
      assert.match(css, /env\(safe-area-inset-left/);
      assert.match(css, /env\(safe-area-inset-right/);

      const html = readText('index.html');
      assert.match(html, /Application développée par Johan,\s*avec l'aide de\s*l'intelligence artificielle\./);
      assert.doesNotMatch(html, /href="https?:\/\/[^"]*omni/i);

      const contact = 'omni-systeme.choking513@passmail.net';
      for (const docRel of ['index.html', 'README.md', 'MULTI-TARGET-PREP.md']) {
        const content = readText(docRel);
        assert.ok(content.includes('Ferrus Dantioch'), `${docRel} : Ferrus Dantioch manquant`);
        assert.ok(content.includes('CC BY-NC-ND 4.0') || content.includes('BY-NC-ND 4.0'), `${docRel} : BY-NC-ND 4.0 manquant`);
        assert.ok(content.includes(contact), `${docRel} : contact manquant`);
      }
      assert.match(readText('MULTI-TARGET-PREP.md'), /gratuite[\s\S]{0,160}non convertible[\s\S]{0,100}payante/i);
    },
  },
  {
    name: 'Nettoyage éditorial : zéro navigateur/localStorage/Chrome/Brave/Firefox/Safari/Edge/IndexedDB & tutoiement (exemptions exactes)',
    run() {
      const interdit = /\b(?:Chrome|Brave|Firefox|Safari|localStorage|stockage navigateur|cache du navigateur|dans le navigateur|sur le navigateur|navigation privée|IndexedDB)\b|(?<!-)\bEdge\b(?!-)|navigateur/i;
      const vouvoiement = /\b(vous|votre|vos)\b/i;

      const htmlClean = stripHtmlComments(readText('index.html'));
      const mHtml = interdit.exec(htmlClean);
      assert.equal(mHtml, null, `index.html contient une mention interdite : ${mHtml?.[0]}`);
      // Exemption exacte L408 : « Elles s'adressent aux autres : garde le « vous ». »
      const htmlSansExemption = htmlClean.replace(/garde le «\s*vous\s*»/g, 'garde le « ... »');
      const mHtmlVous = vouvoiement.exec(htmlSansExemption);
      assert.equal(mHtmlVous, null, `index.html contient du vouvoiement non exempté : ${mHtmlVous?.[0]}`);

      for (const [label, content] of [
        ['GUIDE-GITHUB.md', readText('GUIDE-GITHUB.md')],
        ['A-FAIRE.md', readText('A-FAIRE.md')],
        ['MULTI-TARGET-PREP.md', readText('MULTI-TARGET-PREP.md')],
        ['manifest.webmanifest', readText('manifest.webmanifest')],
        ['sw.js', stripJsComments(readText('sw.js'))],
        ['styles.css', readText('styles.css')],
      ]) {
        const m = interdit.exec(content);
        assert.equal(m, null, `${label} contient une mention interdite : ${m?.[0]}`);
        if (label.endsWith('.md')) {
          const mv = vouvoiement.exec(content);
          assert.equal(mv, null, `${label} contient du vouvoiement : ${mv?.[0]}`);
        }
      }

      // README.md et CLAUDE.md : exemptent uniquement les citations documentées de PHRASES_DEFAUT / THEMES_PROTOCOLE / garde le « vous »
      for (const docRel of ['README.md', 'CLAUDE.md']) {
        const raw = readText(docRel);
        const m = interdit.exec(raw);
        assert.equal(m, null, `${docRel} contient une mention interdite : ${m?.[0]}`);
        const sansCitations = raw
          .replace(/«\s*Attendez,\s*s'il vous plaît\s*»|"Attendez,\s*s'il vous plaît"/g, '« ... »')
          .replace(/«\s*Je vous entends même sans répondre\s*»|'Je vous entends même sans répondre'/g, '« ... »')
          .replace(/garde(?:nt)? le «\s*vous\s*»/g, 'garde le « ... »')
          .replace(/«\s*vous\s*»/g, '« ... »');
        const mv = vouvoiement.exec(sansCitations);
        assert.equal(mv, null, `${docRel} contient du vouvoiement hors citations documentées : ${mv?.[0]}`);
      }

      const strRe = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/g;
      for (const jsRel of RUNTIME_JS_RACINE) {
        const clean = stripJsComments(readText(jsRel));
        const isInternalAdapter = jsRel === 'environnement.js' || jsRel === 'stockage.js';
        if (!isInternalAdapter) {
          const mAll = interdit.exec(clean);
          assert.equal(mAll, null, `${jsRel} contient une mention interdite : ${mAll?.[0]}`);
        }
        const interditChaineAdapter = /\b(?:Chrome|Brave|Firefox|Safari|localStorage|navigation privée)\b|(?<!-)\bEdge\b(?!-)|navigateur/i;
        for (const lit of clean.matchAll(strRe)) {
          const val = lit[1].slice(1, -1);
          if (isInternalAdapter) {
            if (val === 'indexeddb') continue;
            const m = interditChaineAdapter.exec(val);
            assert.equal(m, null, `${jsRel} contient une mention interdite dans une chaîne visible : "${val.slice(0, 100)}" (${m?.[0]})`);
          } else {
            const m = interdit.exec(val);
            assert.equal(m, null, `${jsRel} contient une mention interdite dans une chaîne visible : "${val.slice(0, 100)}" (${m?.[0]})`);
          }
        }

        // Vérifier absence de vouvoiement adressé à l'utilisateur dans le JS (exemptions exactes : PHRASES_DEFAUT dans stockage.js/app.js et THEMES_PROTOCOLE dans app.js)
        let forVousCheck = clean;
        if (jsRel === 'stockage.js') {
          forVousCheck = maskJsConstBlock(forVousCheck, 'PHRASES_DEFAUT');
        } else if (jsRel === 'app.js') {
          forVousCheck = maskJsConstBlock(forVousCheck, 'PHRASES_DEFAUT');
          forVousCheck = maskJsConstBlock(forVousCheck, 'THEMES_PROTOCOLE');
        }
        for (const lit of forVousCheck.matchAll(strRe)) {
          const val = lit[1].slice(1, -1);
          const mv = vouvoiement.exec(val);
          assert.equal(mv, null, `${jsRel} contient du vouvoiement non exempté dans une chaîne : "${val.slice(0, 100)}" (${mv?.[0]})`);
        }
      }
    },
  },
  {
    name: 'Racine package.json sans Electron ni type:module, et garde-fous Android Capacitor (24 / 36 / 36, échec si 23/35, edge-to-edge, www/)',
    run() {
      const rootPkg = JSON.parse(readText('package.json'));
      assert.notEqual(rootPkg.type, 'module', 'package.json racine ne doit pas définir "type": "module"');
      for (const sec of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        for (const dep of Object.keys(rootPkg[sec] || {})) {
          assert.ok(!/(?:^|\/)electron\b/i.test(dep), `Dépendance Electron interdite à la racine : ${dep}`);
        }
      }
      for (const capDep of ['@capacitor/core', '@capacitor/android', '@capacitor/filesystem', '@capacitor/preferences']) {
        assert.ok(rootPkg.dependencies?.[capDep], `Dépendance Capacitor manquante : ${capDep}`);
      }
      assert.ok(rootPkg.devDependencies?.['@capacitor/cli'], '@capacitor/cli manquant');

      const capCfg = JSON.parse(readText('capacitor.config.json'));
      assert.equal(capCfg.appId, 'com.omnisysteme.refuge');
      assert.equal(capCfg.appName, 'Refuge');
      assert.equal(capCfg.webDir, 'www');
      assert.equal(capCfg.server?.cleartext, false);
      assert.equal(capCfg.android?.backgroundColor, '#14111d');
      assert.equal(capCfg.android?.allowMixedContent, false);
      assert.equal(capCfg.android?.webContentsDebuggingEnabled, false);
      assert.equal(capCfg.android?.adjustMarginsForEdgeToEdge, 'disable');

      assert.ok(existsRel('android/variables.gradle'), 'android/variables.gradle manquant');
      const vars = readText('android/variables.gradle');
      const appGradle = readText('android/app/build.gradle');
      for (const [gPath, gContent] of [['android/variables.gradle', vars], ['android/app/build.gradle', appGradle]]) {
        assert.doesNotMatch(
          gContent,
          /\b(?:minSdkVersion|compileSdkVersion|targetSdkVersion|minSdk|compileSdk|targetSdk)\s*=?\s*(?:23|35)\b/,
          `${gPath} ne doit jamais contenir 23 ou 35 pour minSdkVersion/compileSdkVersion/targetSdkVersion`,
        );
      }
      assert.match(vars, /\bminSdkVersion\s*=\s*24\b/, 'minSdkVersion doit être 24');
      assert.match(vars, /\bcompileSdkVersion\s*=\s*36\b/, 'compileSdkVersion doit être 36');
      assert.match(vars, /\btargetSdkVersion\s*=\s*36\b/, 'targetSdkVersion doit être 36');

      const manifestXml = readText('android/app/src/main/AndroidManifest.xml');
      assert.match(manifestXml, /android:usesCleartextTraffic\s*=\s*"false"/);
      assert.match(manifestXml, /android:windowSoftInputMode\s*=\s*"adjustResize"/);
      assert.doesNotMatch(manifestXml, /android\.permission\.INTERNET/);

      const mainActivity = readText('android/app/src/main/java/com/omnisysteme/refuge/MainActivity.java');
      assert.match(mainActivity, /WindowInsetsControllerCompat|WindowCompat\.getInsetsController/);
      assert.match(mainActivity, /ViewCompat\.setOnApplyWindowInsetsListener/);
      assert.match(mainActivity, /WindowInsetsCompat\.Type\.systemBars\(\)/);
      assert.match(mainActivity, /WindowInsetsCompat\.Type\.displayCutout\(\)/);
      assert.match(mainActivity, /WindowInsetsCompat\.Type\.ime\(\)/);
      assert.match(mainActivity, /WindowInsetsCompat\.CONSUMED/);

      assert.ok(existsRel('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml'));
      assert.ok(existsRel('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml'));
      assert.ok(existsRel('android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png'));

      for (const dir of ['www', 'android/app/src/main/assets/public']) {
        assert.ok(fs.existsSync(path.join(ROOT, ...dir.split('/'))), `Dossier ${dir}/ manquant`);
        const files = listFiles(dir);
        const prefix = `${dir}/`;
        const forbidden = files.filter((f) => {
          const rel = f.slice(prefix.length);
          return (
            /^(?:tests|desktop|android|node_modules|scripts|\.git|\.github)\//.test(rel)
            || /^assets\/store-/.test(rel)
            || /^store-/.test(rel)
            || /^(?:package(?:-lock)?\.json|capacitor\.config\.json|sw\.js|README\.md|MULTI-TARGET-PREP\.md|CLAUDE\.md|GUIDE-GITHUB\.md|A-FAIRE\.md)$/.test(rel)
          );
        });
        assert.deepEqual(forbidden, [], `Fichiers interdits dans ${dir}/ : ${forbidden.join(', ')}`);
        for (const reqFile of [
          'index.html', 'styles.css', 'theme-init.js', 'version.js',
          'environnement.js', 'stockage.js', 'sauvegarde.js', 'app.js',
          'manifest.webmanifest', 'oxanium.woff2', 'literata.woff2',
          'jetbrains-mono.woff2', 'POLICES-OFL.txt', 'LICENSE',
        ]) {
          assert.ok(files.includes(`${dir}/${reqFile}`), `${dir}/${reqFile} requis`);
        }
      }
    },
  },
  {
    name: 'Visuels Play Store (512x512 opaque, 1024x500 opaque), sécurité Electron, .ico, .cmd et Refuge.exe',
    run() {
      assert.ok(existsRel('assets/store-icon-512.png'), 'assets/store-icon-512.png manquant');
      const icon = parsePngInfo('assets/store-icon-512.png', { decodeAlpha: true });
      assert.equal(icon.width, 512);
      assert.equal(icon.height, 512);
      assert.equal(icon.minAlpha, 255, 'store-icon-512.png doit être 100 % opaque bord à bord (minAlpha === 255)');
      assert.ok(icon.size < 1024 * 1024, 'store-icon-512.png doit faire moins de 1 Mo');

      assert.ok(existsRel('assets/store-feature-1024x500.png'), 'assets/store-feature-1024x500.png manquant');
      const banner = parsePngInfo('assets/store-feature-1024x500.png', { decodeAlpha: true });
      assert.equal(banner.width, 1024);
      assert.equal(banner.height, 500);
      assert.equal(banner.minAlpha, 255, 'store-feature-1024x500.png doit être opaque');
      assert.ok(banner.size < 15 * 1024 * 1024, 'store-feature-1024x500.png doit faire moins de 15 Mo');

      assert.ok(existsRel('desktop/assets/icon.ico'), 'desktop/assets/icon.ico manquant');
      assert.ok(existsRel('desktop/lancer-refuge.cmd'), 'desktop/lancer-refuge.cmd manquant');
      assert.ok(existsRel('desktop/preload.js'), 'desktop/preload.js manquant');
      if (process.platform === 'win32') {
        assert.ok(
          existsRel('desktop/dist/Refuge-win32-x64/Refuge.exe'),
          'desktop/dist/Refuge-win32-x64/Refuge.exe manquant',
        );
      }

      const mainJs = readText('desktop/main.js');
      for (const flag of [
        /contextIsolation\s*:\s*true/,
        /nodeIntegration\s*:\s*false/,
        /sandbox\s*:\s*true/,
        /webSecurity\s*:\s*true/,
        /webviewTag\s*:\s*false/,
        /allowRunningInsecureContent\s*:\s*false/,
        /onBeforeRequest/,
        /setPermissionRequestHandler/,
        /setPermissionCheckHandler/,
        /shortcut:create/,
        /omni:\/\/app/,
      ]) {
        assert.match(mainJs, flag, `desktop/main.js : contrôle manquant (${flag})`);
      }
    },
  },
  {
    name: 'Syntaxe JavaScript / ESM / CJS (node --check) sur tout le projet',
    run() {
      const files = [
        'sw.js',
        ...RUNTIME_JS_RACINE,
        ...listFiles('scripts', (f) => /\.(?:js|mjs|cjs)$/.test(f)),
        ...listFiles('desktop', (f) => !f.startsWith('desktop/node_modules/') && !f.startsWith('desktop/dist/') && !f.startsWith('desktop/.stage-build/') && /\.(?:js|mjs|cjs)$/.test(f)),
        ...listFiles('tests', (f) => /\.(?:js|mjs|cjs)$/.test(f)),
      ];
      for (const rel of files) {
        execFileSync(process.execPath, ['--check', path.join(ROOT, ...rel.split('/'))], { stdio: 'pipe' });
      }
    },
  },
];

let passed = 0;
let failed = 0;

(async () => {
  for (const check of checks) {
    try {
      await check.run();
      passed += 1;
      console.log(`✓ ${check.name}`);
    } catch (error) {
      failed += 1;
      console.error(`✗ ${check.name}`);
      console.error(`  ${error.message}`);
    }
  }
  console.log(`\n${passed}/${checks.length} contrôles statiques réussis.`);
  if (failed > 0) process.exitCode = 1;
})();
