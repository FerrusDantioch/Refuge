/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_PALETTES = new Set(['refuge', 'bleu', 'sauge', 'lavande', 'sable', 'peche', 'miel', 'rose']);
const VOICE_ID_RE = /^[1-9]\d{0,15}$/;
const MAX_VOICE_BYTES = 2 * 1024 * 1024;

let tmpSeq = 0;

function isPlainObject(value) {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    !ArrayBuffer.isView(value) &&
    !(value instanceof ArrayBuffer)
  );
}

function hasForbiddenKey(value, seen = new Set()) {
  if (!value || typeof value !== 'object') return false;
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return false;
  if (seen.has(value)) return true;
  seen.add(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      if (hasForbiddenKey(value[i], seen)) return true;
    }
    return false;
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (hasForbiddenKey(value[key], seen)) return true;
  }
  return false;
}

function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4);
  const view = new Int32Array(sab);
  Atomics.wait(view, 0, 0, ms);
}

function renameWithRetrySync(tmpPath, targetPath, maxRetries = 6) {
  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      fs.renameSync(tmpPath, targetPath);
      return;
    } catch (error) {
      lastErr = error;
      const code = error && error.code;
      if (attempt < maxRetries && (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES')) {
        sleepSync(20 * (attempt + 1));
        continue;
      }
      throw error;
    }
  }
  if (lastErr) throw lastErr;
}

function writeBufferAtomic(filePath, buffer) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${++tmpSeq}.tmp`;
  try {
    fs.writeFileSync(tmpPath, buffer);
    renameWithRetrySync(tmpPath, filePath);
  } catch (error) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // Ignore cleanup error
    }
    throw error;
  }
}

function writeJsonAtomic(filePath, data) {
  writeBufferAtomic(filePath, Buffer.from(JSON.stringify(data, null, 2), 'utf8'));
}

function cleanupStaleTmpFiles(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  try {
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.tmp')) continue;
      try {
        fs.rmSync(path.join(dirPath, entry.name), { force: true });
      } catch {
        // Ignore locked temporary file
      }
    }
  } catch {
    // Ignore directory read errors
  }
}

function quarantineCorruptFile(filePath) {
  const backupPath = `${filePath}.corrupt-${Date.now()}`;
  try {
    fs.renameSync(filePath, backupPath);
  } catch {
    // Do not block startup
  }
}

function isValidStoreShape(data) {
  if (!isPlainObject(data)) return false;
  return (
    isPlainObject(data.reglages) ||
    Array.isArray(data.crises) ||
    isPlainObject(data.protocole) ||
    Array.isArray(data.liens) ||
    isPlainObject(data.emotionsCoches) ||
    isPlainObject(data.donnees)
  );
}

function extractThemeInit(data) {
  const src = data && isPlainObject(data.donnees) ? data.donnees : data;
  const reg = src && isPlainObject(src.reglages) ? src.reglages : {};
  const palette = ALLOWED_PALETTES.has(reg.palette) ? reg.palette : 'refuge';
  const themeClair = Boolean(reg.themeClair);
  const rawEchelle = Number(reg.echelle);
  const echelle = Number.isFinite(rawEchelle) && rawEchelle >= 0.5 && rawEchelle <= 2 ? rawEchelle : 1;
  const bouclierAuDemarrage = Boolean(reg.bouclierAuDemarrage);
  return { palette, themeClair, echelle, bouclierAuDemarrage };
}

function normalizeVoiceId(id) {
  let raw = '';
  if (typeof id === 'number') {
    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new Error('Identifiant de note vocale invalide.');
    }
    raw = String(id);
  } else if (typeof id === 'string') {
    raw = id.trim();
  } else {
    throw new Error('Identifiant de note vocale invalide.');
  }
  if (!VOICE_ID_RE.test(raw)) {
    throw new Error('Identifiant de note vocale invalide.');
  }
  return raw;
}

function toVoiceBuffer(data) {
  let buf = null;
  if (Buffer.isBuffer(data)) {
    buf = Buffer.from(data);
  } else if (data instanceof Uint8Array) {
    buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  } else if (ArrayBuffer.isView(data)) {
    buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  } else if (data instanceof ArrayBuffer) {
    buf = Buffer.from(data);
  }
  if (!buf || buf.length === 0) {
    throw new Error('Contenu audio de la note vocale manquant.');
  }
  if (buf.length > MAX_VOICE_BYTES) {
    throw new Error('La note vocale dépasse la taille maximale autorisée (2 Mo).');
  }
  return buf;
}

function createDesktopStore(dataDir) {
  const resolvedDir = path.resolve(dataDir);
  const storePath = path.join(resolvedDir, 'refuge-store.json');
  const windowStatePath = path.join(resolvedDir, 'window-state.json');
  const voiceDir = path.join(resolvedDir, 'voix');

  fs.mkdirSync(resolvedDir, { recursive: true });
  fs.mkdirSync(voiceDir, { recursive: true });
  cleanupStaleTmpFiles(resolvedDir);
  cleanupStaleTmpFiles(voiceDir);

  function readJsonFile(filePath) {
    if (!fs.existsSync(filePath)) return null;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      if (!raw.trim()) return null;
      if (/"(?:__proto__|constructor|prototype)"\s*:/.test(raw)) {
        quarantineCorruptFile(filePath);
        return null;
      }
      const parsed = JSON.parse(raw);
      if (hasForbiddenKey(parsed) || !isPlainObject(parsed)) {
        quarantineCorruptFile(filePath);
        return null;
      }
      return parsed;
    } catch {
      quarantineCorruptFile(filePath);
      return null;
    }
  }

  let currentData = readJsonFile(storePath);
  if (currentData !== null && !isValidStoreShape(currentData)) {
    quarantineCorruptFile(storePath);
    currentData = null;
  }

  function voicePaths(voiceId) {
    const binPath = path.resolve(voiceDir, `${voiceId}.bin`);
    const metaPath = path.resolve(voiceDir, `${voiceId}.meta.json`);
    if (!binPath.startsWith(voiceDir + path.sep) || !metaPath.startsWith(voiceDir + path.sep)) {
      throw new Error('Chemin de note vocale interdit.');
    }
    return { binPath, metaPath };
  }

  function listVoiceDurations() {
    const out = {};
    if (!fs.existsSync(voiceDir)) return out;
    let entries = [];
    try {
      entries = fs.readdirSync(voiceDir, { withFileTypes: true });
    } catch {
      return out;
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.meta.json')) continue;
      const baseId = entry.name.slice(0, -'.meta.json'.length);
      if (!VOICE_ID_RE.test(baseId)) continue;
      const { binPath, metaPath } = voicePaths(baseId);
      if (!fs.existsSync(binPath)) continue;
      const meta = readJsonFile(metaPath);
      if (!meta) continue;
      const duree = Number(meta.duree);
      out[baseId] = Number.isFinite(duree) && duree >= 0 ? duree : 0;
    }
    return out;
  }

  function getVoiceNote(id) {
    const voiceId = normalizeVoiceId(id);
    const { binPath, metaPath } = voicePaths(voiceId);
    if (!fs.existsSync(binPath)) return null;
    const stat = fs.statSync(binPath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_VOICE_BYTES) {
      return null;
    }
    const meta = readJsonFile(metaPath);
    const bin = fs.readFileSync(binPath);
    const type = meta && typeof meta.type === 'string' && meta.type.trim() ? meta.type.trim() : 'audio/webm';
    const rawDuree = meta ? Number(meta.duree) : 0;
    const duree = Number.isFinite(rawDuree) && rawDuree >= 0 ? rawDuree : 0;
    const rawTs = meta ? Number(meta.ts) : 0;
    const ts = Number.isFinite(rawTs) && rawTs > 0 ? rawTs : 0;
    const binView = new Uint8Array(bin.buffer, bin.byteOffset, bin.byteLength);
    return {
      data: binView,
      audio: binView,
      type,
      duree,
      ts,
    };
  }

  function saveVoiceNote(id, payload = {}) {
    const voiceId = normalizeVoiceId(id);
    if (!isPlainObject(payload) || hasForbiddenKey(payload)) {
      throw new Error('Métadonnées de note vocale invalides.');
    }
    const rawAudio = payload.data !== undefined ? payload.data : payload.audio;
    const bin = toVoiceBuffer(rawAudio);
    const type = typeof payload.type === 'string' && payload.type.trim() ? payload.type.trim().slice(0, 120) : 'audio/webm';
    const rawDuree = Number(payload.duree);
    const duree = Number.isFinite(rawDuree) && rawDuree >= 0 ? rawDuree : 0;
    const rawTs = Number(payload.ts);
    const ts = Number.isFinite(rawTs) && rawTs > 0 ? Math.round(rawTs) : Date.now();
    const { binPath, metaPath } = voicePaths(voiceId);
    writeBufferAtomic(binPath, bin);
    writeJsonAtomic(metaPath, { type, duree, ts });
    return true;
  }

  function deleteVoiceNote(id) {
    const voiceId = normalizeVoiceId(id);
    const { binPath, metaPath } = voicePaths(voiceId);
    let existed = false;
    if (fs.existsSync(binPath)) {
      existed = true;
      fs.rmSync(binPath, { force: true });
    }
    if (fs.existsSync(metaPath)) {
      existed = true;
      fs.rmSync(metaPath, { force: true });
    }
    return existed;
  }

  function getInfo() {
    const src = currentData && isPlainObject(currentData.donnees) ? currentData.donnees : currentData;
    const crisesCount = src && Array.isArray(src.crises) ? src.crises.length : 0;
    const liensCount = src && Array.isArray(src.liens) ? src.liens.length : 0;
    const voiceNotesCount = Object.keys(listVoiceDurations()).length;
    const { palette, themeClair, echelle, bouclierAuDemarrage } = extractThemeInit(currentData);
    return {
      dataDir: resolvedDir,
      storePath,
      voiceDir,
      crisesCount,
      liensCount,
      voiceNotesCount,
      palette,
      themeClair,
      echelle,
      bouclierAuDemarrage,
    };
  }

  function getThemeInitSync() {
    return extractThemeInit(currentData);
  }

  function getData() {
    return currentData ? structuredClone(currentData) : null;
  }

  function saveData(payload) {
    if (!isPlainObject(payload) || hasForbiddenKey(payload)) {
      throw new Error('Données principales invalides.');
    }
    const copy = structuredClone(payload);
    writeJsonAtomic(storePath, copy);
    currentData = copy;
    return true;
  }

  function replaceAll(payload = {}) {
    if (!isPlainObject(payload) || hasForbiddenKey(payload)) {
      throw new Error('Charge de remplacement invalide.');
    }
    const nextData = payload.data !== undefined ? payload.data : payload;
    if (!isPlainObject(nextData) || hasForbiddenKey(nextData)) {
      throw new Error('Données de remplacement invalides.');
    }
    const copy = structuredClone(nextData);
    writeJsonAtomic(storePath, copy);
    currentData = copy;
    return true;
  }

  function getWindowState() {
    const parsed = readJsonFile(windowStatePath);
    if (!parsed) return null;
    const width = Number(parsed.width);
    const height = Number(parsed.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 420 || height < 520) return null;
    const out = { width: Math.round(width), height: Math.round(height) };
    if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      out.x = Math.round(parsed.x);
      out.y = Math.round(parsed.y);
    }
    return out;
  }

  function saveWindowState(bounds) {
    if (!bounds || !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return;
    try {
      writeJsonAtomic(windowStatePath, {
        width: Math.round(bounds.width),
        height: Math.round(bounds.height),
        x: Number.isFinite(bounds.x) ? Math.round(bounds.x) : undefined,
        y: Number.isFinite(bounds.y) ? Math.round(bounds.y) : undefined,
      });
    } catch {
      // Optional window geometry persistence
    }
  }

  return {
    dataDir: resolvedDir,
    storePath,
    windowStatePath,
    voiceDir,
    getInfo,
    getThemeInitSync,
    getData,
    saveData,
    replaceAll,
    getVoiceNote,
    saveVoiceNote,
    deleteVoiceNote,
    listVoiceDurations,
    getWindowState,
    saveWindowState,
  };
}

module.exports = {
  FORBIDDEN_KEYS,
  ALLOWED_PALETTES,
  MAX_VOICE_BYTES,
  VOICE_ID_RE,
  extractThemeInit,
  renameWithRetrySync,
  writeBufferAtomic,
  writeJsonAtomic,
  createDesktopStore,
};
