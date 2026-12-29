// =====================================================================
// Refuge — © 2026 Ferrus Dantioch
// Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans LICENSE)
// https://creativecommons.org/licenses/by-nc-nd/4.0/
// =====================================================================

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const RES_DIR = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const ICON_SRC = path.join(ROOT, 'icon-512.png');
const MASKABLE_SRC = path.join(ROOT, 'maskable-512.png');
const APPLE_TOUCH_OUT = path.join(ROOT, 'apple-touch-icon.png');

const BG = [0x14, 0x11, 0x1d, 0xff];   // #14111d
const AURA = [0xa7, 0x77, 0xff, 0xff]; // #a777ff
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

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

export function encodePngRgba(width, height, rgba) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([PNG_SIG, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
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

export function decodePngToRgba(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Signature PNG invalide.');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let plte = null;
  let trns = null;
  const idatChunks = [];

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') {
      plte = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || interlace !== 0) {
    throw new Error(`Format PNG non supporté (bitDepth=${bitDepth}, interlace=${interlace}).`);
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 3 ? 1 : 0;
  if (!bpp) {
    throw new Error(`Type de couleur PNG non supporté (${colorType}).`);
  }

  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const rowLen = width * bpp;
  const raw = Buffer.alloc(rowLen * height);

  for (let y = 0; y < height; y += 1) {
    const filter = inflated[y * (rowLen + 1)];
    const srcStart = y * (rowLen + 1) + 1;
    const dstStart = y * rowLen;
    for (let i = 0; i < rowLen; i += 1) {
      const x = inflated[srcStart + i];
      const a = i >= bpp ? raw[dstStart + i - bpp] : 0;
      const b = y > 0 ? raw[dstStart - rowLen + i] : 0;
      const c = y > 0 && i >= bpp ? raw[dstStart - rowLen + i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + Math.floor((a + b) / 2)) & 0xff;
      else if (filter === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
      raw[dstStart + i] = val;
    }
  }

  const rgba = Buffer.alloc(width * height * 4);
  if (colorType === 6) {
    raw.copy(rgba);
  } else if (colorType === 2) {
    for (let i = 0, j = 0; i < width * height; i += 1, j += 3) {
      rgba[i * 4] = raw[j];
      rgba[i * 4 + 1] = raw[j + 1];
      rgba[i * 4 + 2] = raw[j + 2];
      rgba[i * 4 + 3] = 255;
    }
  } else if (colorType === 3) {
    if (!plte) throw new Error('Palette PLTE manquante dans le PNG indexé.');
    for (let i = 0; i < width * height; i += 1) {
      const idx = raw[i];
      rgba[i * 4] = plte[idx * 3] ?? 0;
      rgba[i * 4 + 1] = plte[idx * 3 + 1] ?? 0;
      rgba[i * 4 + 2] = plte[idx * 3 + 2] ?? 0;
      rgba[i * 4 + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
  }

  return { width, height, rgba };
}

export function resizeRgba(src, targetW, targetH) {
  const dst = Buffer.alloc(targetW * targetH * 4);
  const scaleX = src.width / targetW;
  const scaleY = src.height / targetH;

  for (let y = 0; y < targetH; y += 1) {
    const sy0 = y * scaleY;
    const sy1 = (y + 1) * scaleY;
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(src.height - 1, Math.floor(sy1 - 1e-6));

    for (let x = 0; x < targetW; x += 1) {
      const sx0 = x * scaleX;
      const sx1 = (x + 1) * scaleX;
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(src.width - 1, Math.floor(sx1 - 1e-6));

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;
      let weightTotal = 0;

      for (let sy = iy0; sy <= iy1; sy += 1) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0) continue;
        for (let sx = ix0; sx <= ix1; sx += 1) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          const w = wx * wy;
          if (w <= 0) continue;
          const idx = (sy * src.width + sx) * 4;
          const a = src.rgba[idx + 3] / 255;
          sumR += src.rgba[idx] * a * w;
          sumG += src.rgba[idx + 1] * a * w;
          sumB += src.rgba[idx + 2] * a * w;
          sumA += a * w;
          weightTotal += w;
        }
      }

      const outIdx = (y * targetW + x) * 4;
      const avgA = weightTotal > 0 ? sumA / weightTotal : 0;
      if (avgA > 0) {
        dst[outIdx] = Math.round(Math.max(0, Math.min(255, sumR / sumA)));
        dst[outIdx + 1] = Math.round(Math.max(0, Math.min(255, sumG / sumA)));
        dst[outIdx + 2] = Math.round(Math.max(0, Math.min(255, sumB / sumA)));
        dst[outIdx + 3] = Math.round(Math.max(0, Math.min(255, avgA * 255)));
      }
    }
  }

  return { width: targetW, height: targetH, rgba: dst };
}

function blendOver(dst, src, alphaMul = 1) {
  const sa = (src[3] / 255) * alphaMul;
  if (sa <= 0) return dst;
  const da = dst[3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return [0, 0, 0, 0];
  return [
    (src[0] * sa + dst[0] * da * (1 - sa)) / outA,
    (src[1] * sa + dst[1] * da * (1 - sa)) / outA,
    (src[2] * sa + dst[2] * da * (1 - sa)) / outA,
    outA * 255,
  ];
}

function renderRoundIcon(src, size) {
  const scaled = resizeRgba(src, size, size);
  const out = Buffer.alloc(size * size * 4);
  const half = size / 2;
  const outerR = size * 0.485;
  const ringR = size * 0.455;
  const ringHalfW = Math.max(0.8, size * 0.012);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dist = Math.hypot(x + 0.5 - half, y + 0.5 - half);
      const mask = Math.max(0, Math.min(1, outerR + 0.5 - dist));
      if (mask <= 0) continue;

      const idx = (y * size + x) * 4;
      let col = [scaled.rgba[idx], scaled.rgba[idx + 1], scaled.rgba[idx + 2], scaled.rgba[idx + 3]];
      const ringAlpha = Math.max(0, Math.min(1, ringHalfW + 0.5 - Math.abs(dist - ringR)));
      if (ringAlpha > 0) {
        col = blendOver(col, AURA, 0.45 * ringAlpha);
      }

      out[idx] = Math.round(col[0]);
      out[idx + 1] = Math.round(col[1]);
      out[idx + 2] = Math.round(col[2]);
      out[idx + 3] = Math.round(col[3] * mask);
    }
  }
  return encodePngRgba(size, size, out);
}

function renderAdaptiveForeground(maskableSrc, size) {
  const scaled = resizeRgba(maskableSrc, size, size);
  return encodePngRgba(size, size, scaled.rgba);
}

function renderSplashPng(iconSrc, width, height) {
  const buf = Buffer.alloc(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = BG[0];
    buf[i + 1] = BG[1];
    buf[i + 2] = BG[2];
    buf[i + 3] = 255;
  }

  const iconSize = Math.max(96, Math.round(Math.min(width, height) * 0.34));
  const scaled = resizeRgba(iconSrc, iconSize, iconSize);
  const x0 = Math.floor((width - iconSize) / 2);
  const y0 = Math.floor((height - iconSize) / 2);

  for (let y = 0; y < iconSize; y += 1) {
    const py = y0 + y;
    if (py < 0 || py >= height) continue;
    for (let x = 0; x < iconSize; x += 1) {
      const px = x0 + x;
      if (px < 0 || px >= width) continue;
      const sIdx = (y * iconSize + x) * 4;
      const a = scaled.rgba[sIdx + 3] / 255;
      if (a <= 0) continue;
      const blended = blendOver(BG, [scaled.rgba[sIdx], scaled.rgba[sIdx + 1], scaled.rgba[sIdx + 2], 255], a);
      const dIdx = (py * width + px) * 4;
      buf[dIdx] = Math.round(blended[0]);
      buf[dIdx + 1] = Math.round(blended[1]);
      buf[dIdx + 2] = Math.round(blended[2]);
      buf[dIdx + 3] = 255;
    }
  }

  return encodePngRgba(width, height, buf);
}

export function renderOpaqueIcon(src, size) {
  const scaled = resizeRgba(src, size, size);
  const out = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    const idx = i * 4;
    const blended = blendOver(BG, [scaled.rgba[idx], scaled.rgba[idx + 1], scaled.rgba[idx + 2], scaled.rgba[idx + 3]]);
    out[idx] = Math.round(blended[0]);
    out[idx + 1] = Math.round(blended[1]);
    out[idx + 2] = Math.round(blended[2]);
    out[idx + 3] = 255;
  }
  return encodePngRgba(size, size, out);
}

function isOpaque180(pngPath) {
  if (!fs.existsSync(pngPath)) return false;
  const decoded = decodePngToRgba(fs.readFileSync(pngPath));
  if (decoded.width !== 180 || decoded.height !== 180) return false;
  for (let i = 3; i < decoded.rgba.length; i += 4) {
    if (decoded.rgba[i] !== 255) return false;
  }
  return true;
}

export function verifyOrSyncAppleTouchIcon(rootDir = ROOT) {
  const outPath = path.join(rootDir, 'apple-touch-icon.png');
  if (isOpaque180(outPath)) {
    return outPath;
  }
  const maskablePath = path.join(rootDir, 'maskable-512.png');
  const iconPath = path.join(rootDir, 'icon-512.png');
  const srcPath = fs.existsSync(maskablePath) ? maskablePath : iconPath;
  const src = decodePngToRgba(fs.readFileSync(srcPath));
  fs.writeFileSync(outPath, renderOpaqueIcon(src, 180));
  return outPath;
}

export function syncAndroidIcons() {
  const iconSrc = decodePngToRgba(fs.readFileSync(ICON_SRC));
  const maskableSrc = fs.existsSync(MASKABLE_SRC)
    ? decodePngToRgba(fs.readFileSync(MASKABLE_SRC))
    : iconSrc;

  verifyOrSyncAppleTouchIcon(ROOT);
  if (!isOpaque180(APPLE_TOUCH_OUT)) {
    throw new Error(`apple-touch-icon.png doit être opaque 180×180 : ${APPLE_TOUCH_OUT}`);
  }

  if (!fs.existsSync(RES_DIR)) {
    throw new Error(`Dossier res Android introuvable : ${RES_DIR}. Lance d'abord npx.cmd cap add android.`);
  }

  const densities = [
    ['mdpi', 48, 108],
    ['hdpi', 72, 162],
    ['xhdpi', 96, 216],
    ['xxhdpi', 144, 324],
    ['xxxhdpi', 192, 432],
  ];

  for (const [density, legacySize, fgSize] of densities) {
    const dir = path.join(RES_DIR, `mipmap-${density}`);
    fs.mkdirSync(dir, { recursive: true });
    const legacy = resizeRgba(iconSrc, legacySize, legacySize);
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), encodePngRgba(legacySize, legacySize, legacy.rgba));
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), renderRoundIcon(maskableSrc, legacySize));
    fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), renderAdaptiveForeground(maskableSrc, fgSize));
  }

  const anydpiDir = path.join(RES_DIR, 'mipmap-anydpi-v26');
  fs.mkdirSync(anydpiDir, { recursive: true });
  const adaptiveXml = '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n';
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

  const valuesDir = path.join(RES_DIR, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#14111D</color>\n</resources>\n',
    'utf8',
  );

  fs.writeFileSync(
    path.join(valuesDir, 'colors.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="colorPrimary">#14111D</color>\n    <color name="colorPrimaryDark">#14111D</color>\n    <color name="colorAccent">#A777FF</color>\n</resources>\n',
    'utf8',
  );

  fs.writeFileSync(
    path.join(valuesDir, 'strings.xml'),
    `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">Refuge</string>
    <string name="title_activity_main">Refuge</string>
    <string name="package_name">com.omnisysteme.refuge</string>
    <string name="custom_url_scheme">com.omnisysteme.refuge</string>
</resources>
`,
    'utf8',
  );

  fs.writeFileSync(
    path.join(valuesDir, 'styles.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>

    <!-- Base application theme. -->
    <style name="AppTheme" parent="Theme.AppCompat.Light.DarkActionBar">
        <item name="colorPrimary">@color/colorPrimary</item>
        <item name="colorPrimaryDark">@color/colorPrimaryDark</item>
        <item name="colorAccent">@color/colorAccent</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowBackground">@color/colorPrimary</item>
        <item name="android:statusBarColor">@color/colorPrimary</item>
        <item name="android:navigationBarColor">@color/colorPrimary</item>
        <item name="android:windowLightStatusBar">false</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:windowBackground">@color/colorPrimary</item>
        <item name="android:background">@drawable/splash</item>
        <item name="android:statusBarColor">@color/colorPrimary</item>
        <item name="android:navigationBarColor">@color/colorPrimary</item>
    </style>
</resources>
`,
    'utf8',
  );

  const splashDirs = fs
    .readdirSync(RES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && (d.name === 'drawable' || d.name.startsWith('drawable-')));
  for (const d of splashDirs) {
    const splashPath = path.join(RES_DIR, d.name, 'splash.png');
    if (!fs.existsSync(splashPath)) continue;
    const existing = fs.readFileSync(splashPath);
    if (existing.length >= 24 && existing.subarray(0, 8).equals(PNG_SIG)) {
      const w = existing.readUInt32BE(16);
      const h = existing.readUInt32BE(20);
      if (w > 0 && h > 0 && w <= 4096 && h <= 4096) {
        fs.writeFileSync(splashPath, renderSplashPng(iconSrc, w, h));
      }
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  syncAndroidIcons();
  console.log('Icônes, splash et thème Android Refuge synchronisés.');
}
