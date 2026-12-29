/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const DESKTOP_ROOT = path.resolve(__dirname, '..');
const APP_ROOT = path.resolve(DESKTOP_ROOT, '..');
const ASSETS_DIR = path.join(DESKTOP_ROOT, 'assets');
const SRC_ICON_PNG = path.join(APP_ROOT, 'icon-512.png');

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

function encodePngRgba(size, rgba) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([PNG_SIG, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function encodeIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dir = Buffer.alloc(16 * entries.length);
  let offset = 6 + dir.length;

  entries.forEach((entry, index) => {
    const base = index * 16;
    dir[base] = entry.size >= 256 ? 0 : entry.size;
    dir[base + 1] = entry.size >= 256 ? 0 : entry.size;
    dir[base + 2] = 0;
    dir[base + 3] = 0;
    dir.writeUInt16LE(1, base + 4);
    dir.writeUInt16LE(32, base + 6);
    dir.writeUInt32LE(entry.png.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += entry.png.length;
  });

  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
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

function decodePngToRgba(buffer) {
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

function resizeRgba(src, targetSize) {
  const dst = Buffer.alloc(targetSize * targetSize * 4);
  const scaleX = src.width / targetSize;
  const scaleY = src.height / targetSize;

  for (let y = 0; y < targetSize; y += 1) {
    const sy0 = y * scaleY;
    const sy1 = (y + 1) * scaleY;
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(src.height - 1, Math.floor(sy1 - 1e-6));

    for (let x = 0; x < targetSize; x += 1) {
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

      const outIdx = (y * targetSize + x) * 4;
      const avgA = weightTotal > 0 ? sumA / weightTotal : 0;
      if (avgA > 0) {
        dst[outIdx] = Math.round(Math.max(0, Math.min(255, sumR / sumA)));
        dst[outIdx + 1] = Math.round(Math.max(0, Math.min(255, sumG / sumA)));
        dst[outIdx + 2] = Math.round(Math.max(0, Math.min(255, sumB / sumA)));
        dst[outIdx + 3] = Math.round(Math.max(0, Math.min(255, avgA * 255)));
      }
    }
  }

  return dst;
}

function generateIcons() {
  const icoPath = path.join(ASSETS_DIR, 'icon.ico');
  const png256Path = path.join(ASSETS_DIR, 'icon.png');
  if (!fs.existsSync(SRC_ICON_PNG)) {
    throw new Error(`Icône source introuvable : ${SRC_ICON_PNG}`);
  }
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  const src = decodePngToRgba(fs.readFileSync(SRC_ICON_PNG));
  const sizes = [256, 64, 48, 32, 16];
  const entries = sizes.map((size) => ({
    size,
    png: encodePngRgba(size, resizeRgba(src, size)),
  }));

  fs.writeFileSync(png256Path, entries[0].png);
  fs.writeFileSync(icoPath, encodeIco(entries));
  return { png256Path, icoPath };
}

if (require.main === module) {
  const out = generateIcons();
  console.log(`Icônes desktop prêtes : ${out.png256Path} et ${out.icoPath}`);
}

module.exports = { generateIcons };
