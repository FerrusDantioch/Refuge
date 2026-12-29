/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

if (!process.versions.electron) {
  const electronExe =
    process.platform === 'win32'
      ? path.join(ROOT, 'desktop', 'node_modules', 'electron', 'dist', 'electron.exe')
      : path.join(ROOT, 'desktop', 'node_modules', '.bin', 'electron');
  if (!fs.existsSync(electronExe)) {
    console.error("Electron n'est pas installé dans desktop/. Lance : npm.cmd run desktop:install");
    process.exit(1);
  }
  const res = spawnSync(electronExe, [__filename], { stdio: 'inherit' });
  process.exit(res.status === null ? 1 : res.status);
}

const assert = require('node:assert/strict');
const os = require('node:os');
const zlib = require('node:zlib');
const { app, BrowserWindow } = require('electron');

const ASSETS_DIR = path.join(ROOT, 'assets');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.commandLine.appendSwitch('high-dpi-support', '1');
app.on('window-all-closed', (e) => e.preventDefault());

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c ^= buffer[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba32(width, height, bgraBitmap) {
  const expectedLen = width * height * 4;
  assert.equal(bgraBitmap.length, expectedLen, `Taille bitmap inattendue (${bgraBitmap.length} != ${expectedLen})`);

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const src = (y * width + x) * 4;
      const dst = rowStart + 1 + x * 4;
      raw[dst] = bgraBitmap[src + 2];
      raw[dst + 1] = bgraBitmap[src + 1];
      raw[dst + 2] = bgraBitmap[src];
      raw[dst + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function resolveFontBase64(relPath) {
  const candidates = [
    path.join(ROOT, ...relPath.split('/')),
    path.resolve(ROOT, '..', 'Cap', ...relPath.split('/')),
    path.resolve(ROOT, '..', 'omni-courses', ...relPath.split('/')),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate).toString('base64');
    }
  }
  throw new Error(`Police locale introuvable : ${candidates[0]}`);
}

/* Emblème vectoriel Refuge : dôme protecteur, anneau d'abri et cœur apaisant
   en charte Violet Nuit (#14111d / #a777ff) + touche dorée sobre (#c9a24a). */
function refugeEmblemSvg(size) {
  return `<svg viewBox="0 0 512 512" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="refugeBg" cx="50%" cy="46%" r="58%">
        <stop offset="0%" stop-color="#34235e"/>
        <stop offset="65%" stop-color="#1d172e"/>
        <stop offset="100%" stop-color="#14111d"/>
      </radialGradient>
      <radialGradient id="coreOrb" cx="44%" cy="38%" r="62%">
        <stop offset="0%" stop-color="#ebe1ff"/>
        <stop offset="46%" stop-color="#b78fff"/>
        <stop offset="100%" stop-color="#8352ea"/>
      </radialGradient>
      <linearGradient id="domeArc" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#9e74f7"/>
        <stop offset="50%" stop-color="#e3d5ff"/>
        <stop offset="100%" stop-color="#c9a24a"/>
      </linearGradient>
      <filter id="calmGlow" x="-24%" y="-24%" width="148%" height="148%">
        <feDropShadow dx="0" dy="4" stdDeviation="14" flood-color="#a777ff" flood-opacity="0.48"/>
      </filter>
    </defs>
    <rect width="512" height="512" fill="url(#refugeBg)"/>
    <!-- Cercle extérieur doux -->
    <circle cx="256" cy="256" r="204" fill="none" stroke="#a777ff" stroke-width="5" opacity="0.24"/>
    <circle cx="256" cy="256" r="182" fill="none" stroke="#c8b3f4" stroke-width="8" opacity="0.58"/>
    <!-- Arc protecteur supérieur (dôme Refuge) -->
    <path d="M 118 228 A 144 144 0 0 1 394 228" fill="none" stroke="url(#domeArc)" stroke-width="20" stroke-linecap="round" opacity="0.92"/>
    <!-- Second arc discret de respiration -->
    <path d="M 164 338 A 120 120 0 0 0 348 338" fill="none" stroke="#a777ff" stroke-width="7" stroke-linecap="round" opacity="0.42"/>
    <!-- Cœur central apaisant -->
    <g filter="url(#calmGlow)">
      <circle cx="256" cy="264" r="78" fill="url(#coreOrb)" stroke="#ebe1ff" stroke-width="2.5"/>
      <circle cx="256" cy="264" r="26" fill="#19132b" stroke="#c9a24a" stroke-width="5"/>
      <circle cx="256" cy="264" r="8" fill="#c9a24a"/>
    </g>
  </svg>`;
}

/* Icône Google Play Store 512×512 : fond plein Violet Nuit opaque bord à bord, sans coins arrondis. */
function buildStoreIconHtml() {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 512px;
    height: 512px;
    overflow: hidden;
    background: #14111d;
  }
  .canvas {
    position: relative;
    width: 512px;
    height: 512px;
    background:
      radial-gradient(circle at 256px 252px, rgba(167, 119, 255, 0.32) 0%, rgba(49, 34, 88, 0.68) 46%, #14111d 86%),
      #14111d;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .emblem {
    width: 376px;
    height: 376px;
    border-radius: 88px;
    overflow: hidden;
    box-shadow: 0 18px 36px rgba(8, 5, 16, 0.82), 0 0 36px rgba(167, 119, 255, 0.32);
    border: 2px solid rgba(214, 194, 255, 0.28);
  }
  .emblem svg { width: 100%; height: 100%; display: block; }
  .ring {
    position: absolute;
    inset: 14px;
    width: 484px;
    height: 484px;
    pointer-events: none;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="emblem">${refugeEmblemSvg(376)}</div>
    <svg class="ring" viewBox="0 0 484 484" xmlns="http://www.w3.org/2000/svg">
      <circle cx="242" cy="242" r="230" fill="none" stroke="#a777ff" stroke-opacity="0.22" stroke-width="2"/>
      <path d="M 152 38 A 224 224 0 0 1 332 38" fill="none" stroke="#c9a24a" stroke-opacity="0.48" stroke-width="3" stroke-linecap="round"/>
    </svg>
  </div>
</body>
</html>`;
}

/* Bannière Google Play Store 1024×500 : charte Violet Nuit #14111d / #a777ff, marges >= 68 px. */
function buildFeatureHtml(fonts) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: "Oxanium";
    src: url("data:font/woff2;base64,${fonts.oxanium}") format("woff2");
    font-weight: 200 800;
    font-style: normal;
  }
  @font-face {
    font-family: "Literata";
    src: url("data:font/woff2;base64,${fonts.literata}") format("woff2");
    font-weight: 400 900;
    font-style: normal;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1024px;
    height: 500px;
    overflow: hidden;
    background: #14111d;
  }
  .banner {
    position: relative;
    width: 1024px;
    height: 500px;
    background:
      radial-gradient(circle at 204px 250px, rgba(167, 119, 255, 0.32) 0%, rgba(43, 33, 72, 0.72) 32%, rgba(20, 17, 29, 0.96) 64%, #0e0b16 100%),
      radial-gradient(circle at 820px 240px, rgba(124, 92, 255, 0.14) 0%, rgba(14, 11, 22, 0) 58%),
      #14111d;
    display: flex;
    align-items: center;
    padding: 68px 72px 68px 76px;
    gap: 44px;
  }
  .ambient {
    position: absolute;
    inset: 0;
    width: 1024px;
    height: 500px;
    pointer-events: none;
  }
  .emblem-wrap {
    position: relative;
    flex: 0 0 auto;
    width: 224px;
    height: 224px;
    z-index: 1;
    border-radius: 52px;
    overflow: hidden;
    box-shadow: 0 18px 34px rgba(8, 5, 16, 0.84), 0 0 32px rgba(167, 119, 255, 0.3);
    border: 2px solid rgba(214, 194, 255, 0.24);
  }
  .emblem-wrap svg { width: 100%; height: 100%; display: block; }
  .copy {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    min-width: 0;
  }
  h1 {
    font-family: "Oxanium", sans-serif;
    font-weight: 800;
    font-size: 72px;
    line-height: 1.05;
    letter-spacing: 0.02em;
    color: #e9e4f2;
    text-shadow: 0 8px 28px rgba(7, 5, 12, 0.85), 0 0 28px rgba(167, 119, 255, 0.26);
    white-space: nowrap;
  }
  h1 span { color: #a777ff; }
  .accent-bar {
    width: 220px;
    height: 5px;
    margin-top: 18px;
    margin-bottom: 22px;
    border-radius: 999px;
    background: linear-gradient(90deg, #c9a24a 0%, #a777ff 56%, rgba(167, 119, 255, 0) 100%);
    box-shadow: 0 0 18px rgba(167, 119, 255, 0.48);
  }
  .subtitle {
    font-family: "Literata", serif;
    font-weight: 400;
    font-size: 17px;
    line-height: 1.4;
    letter-spacing: 0.005em;
    color: #d9d1ea;
    white-space: nowrap;
  }
  .badge {
    margin-top: 24px;
    font-family: "Oxanium", sans-serif;
    font-weight: 700;
    font-size: 13px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: #d6c2ff;
    border: 1px solid rgba(167, 119, 255, 0.42);
    background: rgba(167, 119, 255, 0.12);
    border-radius: 999px;
    padding: 7px 14px;
  }
</style>
</head>
<body>
  <div class="banner">
    <svg class="ambient" viewBox="0 0 1024 500" xmlns="http://www.w3.org/2000/svg">
      <circle cx="188" cy="250" r="160" fill="none" stroke="#a777ff" stroke-opacity="0.18" stroke-width="1.8"/>
      <path d="M 110 112 A 158 158 0 0 1 266 112" fill="none" stroke="#c9a24a" stroke-opacity="0.38" stroke-width="2" stroke-linecap="round"/>

      <line x1="396" y1="76" x2="952" y2="76" stroke="#a777ff" stroke-opacity="0.14" stroke-width="1"/>
      <line x1="396" y1="424" x2="952" y2="424" stroke="#a777ff" stroke-opacity="0.14" stroke-width="1"/>

      <!-- Motif apaisant de respiration & abri dans la zone sûre inférieure droite -->
      <g opacity="0.46" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="910" cy="382" r="22" stroke="#a777ff" stroke-opacity="0.36"/>
        <path d="M 894 378 A 18 18 0 0 1 926 378" stroke="#c9a24a"/>
        <circle cx="910" cy="384" r="6" fill="#d6c2ff" fill-opacity="0.72" stroke="none"/>
      </g>

      <circle cx="464" cy="120" r="1.8" fill="#d9c6ff" fill-opacity="0.3"/>
      <circle cx="924" cy="148" r="2.2" fill="#c9a24a" fill-opacity="0.38"/>
      <circle cx="932" cy="316" r="1.8" fill="#d9c6ff" fill-opacity="0.24"/>
      <circle cx="640" cy="388" r="1.6" fill="#a777ff" fill-opacity="0.28"/>
    </svg>

    <div class="emblem-wrap">${refugeEmblemSvg(224)}</div>

    <div class="copy">
      <h1><span>R</span>efuge</h1>
      <div class="accent-bar" aria-hidden="true"></div>
      <p class="subtitle">Bouclier sensoriel · Respiration guidée · Protocole · 100 % hors ligne</p>
      <div class="badge">Écosystème Omni-Système</div>
    </div>
  </div>
</body>
</html>`;
}

async function renderHtmlToPng(html, width, height, outputPath, checkFonts) {
  const win = new BrowserWindow({
    width,
    height,
    useContentSize: true,
    show: false,
    frame: false,
    backgroundColor: '#14111d',
    webPreferences: {
      offscreen: true,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'refuge-store-asset-'));
  const tmpHtml = path.join(tmpDir, 'render.html');
  fs.writeFileSync(tmpHtml, html, 'utf8');

  try {
    await win.loadFile(tmpHtml);
    const meta = await win.webContents.executeJavaScript(`
      (async () => {
        await document.fonts.ready;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return {
          oxanium: ${checkFonts ? 'document.fonts.check(\'800 72px "Oxanium"\')' : 'true'},
          literata: ${checkFonts ? 'document.fonts.check(\'400 17px "Literata"\')' : 'true'},
          w: document.documentElement.clientWidth,
          h: document.documentElement.clientHeight
        };
      })()
    `);

    const image = await win.webContents.capturePage({ x: 0, y: 0, width, height });
    const size = image.getSize();
    assert.equal(size.width, width, `Largeur capturée incorrecte : ${size.width}`);
    assert.equal(size.height, height, `Hauteur capturée incorrecte : ${size.height}`);

    const png = encodePngRgba32(width, height, image.toBitmap());
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, png);
    return { outputPath, width, height, bytes: png.length, meta };
  } finally {
    if (!win.isDestroyed()) win.destroy();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 50 });
    } catch {
      // Ignore Windows delayed handle release
    }
  }
}

app.whenReady()
  .then(async () => {
    const fonts = {
      oxanium: resolveFontBase64('oxanium.woff2'),
      literata: resolveFontBase64('literata.woff2'),
    };

    const iconOut = await renderHtmlToPng(
      buildStoreIconHtml(),
      512,
      512,
      path.join(ASSETS_DIR, 'store-icon-512.png'),
      false,
    );

    const featureOut = await renderHtmlToPng(
      buildFeatureHtml(fonts),
      1024,
      500,
      path.join(ASSETS_DIR, 'store-feature-1024x500.png'),
      true,
    );

    console.log(JSON.stringify({ iconOut, featureOut }, null, 2));
    app.exit(0);
  })
  .catch((err) => {
    console.error(err);
    app.exit(1);
  });
