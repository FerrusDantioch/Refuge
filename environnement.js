/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   REFUGE — environnement.js
   Détection de la cible et stockage local multi-cibles :
     1. 'desktop-file'     : PC Windows autonome (fichiers atomiques
                             dans %APPDATA%\Refuge\data\)
     2. 'capacitor-native' : Android natif (@capacitor/filesystem +
                             miroir @capacitor/preferences)
     3. 'indexeddb'        : repli Web / PWA (base locale dédiée
                             « refuge-db », magasins « kv » & « notesVocales »)
     4. 'web-local' / 'memoire' : secours ultime si la base locale
                             est indisponible
   Aucun compte, aucun serveur distant, aucun traceur.
   ============================================================ */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.OmniEnv = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (globalScope) {
  'use strict';

  const CLES_HERITEES = Object.freeze({
    reglages: 'refuge.reglages',
    emotionsCoches: 'refuge.emotionsCoches',
    derniereSauvegarde: 'refuge.derniereSauvegarde'
  });
  const CLES_INTERDITES = new Set(['__proto__', 'constructor', 'prototype']);

  const IDB_NOM = 'refuge-db';
  const IDB_VERSION = 1;
  const IDB_STORE_KV = 'kv';
  const IDB_STORE_VOIX = 'notesVocales';
  const IDB_CLE_DATA = 'data';

  const IDB_HERITE_NOM = 'refuge';

  const CAP_DIR = 'refuge-data';
  const CAP_STORE_FILE = 'refuge-data/refuge-store.json';
  const CAP_VOICE_DIR = 'refuge-data/voix';
  const CAP_PREF_KEY = 'refuge_data';

  const MAX_VOICE_BYTES = 2 * 1024 * 1024;
  const BASE64_CHUNK = 32768;

  let capTmpSeq = 0;

  /* ---------- Détection de la cible d'exécution ---------- */

  function estDesktop(scope) {
    const s = scope || globalScope;
    const nav = s && s.navigator ? s.navigator : null;
    const loc = s && s.location ? s.location : null;
    return (
      Boolean(s && s.omniDesktop && s.omniDesktop.isDesktop) ||
      /\bElectron\b/i.test(nav && nav.userAgent ? nav.userAgent : '') ||
      Boolean(loc && loc.protocol === 'omni:')
    );
  }

  function estCapacitorNatif(scope) {
    const s = scope || globalScope;
    const loc = s && s.location ? s.location : null;
    const cap = s ? s.Capacitor : null;
    return (
      Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) ||
      Boolean(loc && loc.protocol === 'capacitor:')
    );
  }

  function estEnvironnementNatif(scope) {
    return estDesktop(scope) || estCapacitorNatif(scope);
  }

  function detecterCibleStockage(options) {
    const opts = options || {};
    const desktopBridge = opts.desktopBridge !== undefined ? opts.desktopBridge : (globalScope.omniDesktop || null);
    const cap = opts.capacitor !== undefined ? opts.capacitor : (globalScope.Capacitor || null);
    const idbFactory = opts.indexedDB !== undefined
      ? opts.indexedDB
      : (typeof globalScope.indexedDB !== 'undefined' ? globalScope.indexedDB : null);
    const legacyIdbFactory = opts.legacyIndexedDB !== undefined
      ? opts.legacyIndexedDB
      : idbFactory;
    const webStorage = opts.webStorage !== undefined
      ? opts.webStorage
      : lireZoneWebSecours(globalScope);

    if (desktopBridge && desktopBridge.isDesktop && desktopBridge.storage) {
      return 'desktop-file';
    }
    if (
      cap &&
      typeof cap.isNativePlatform === 'function' &&
      cap.isNativePlatform() &&
      cap.Plugins &&
      (cap.Plugins.Filesystem || cap.Plugins.Preferences)
    ) {
      return 'capacitor-native';
    }
    if (idbFactory) {
      return 'indexeddb';
    }
    if (webStorage) {
      return 'web-local';
    }
    return 'memoire';
  }

  function infosStockageCible(cible) {
    const mode = cible || detecterCibleStockage();
    if (mode === 'desktop-file') {
      return {
        mode: 'desktop-file',
        etiquette: 'Stockage local PC (fichiers atomiques)',
        description: 'Ton journal, ton protocole, tes liens et tes réglages sont conservés localement dans l’application sur ton PC, dans un dossier dédié indépendant.',
        natifIsole: true
      };
    }
    if (mode === 'capacitor-native') {
      return {
        mode: 'capacitor-native',
        etiquette: 'Stockage privé de l’application',
        description: 'Ton journal, ton protocole, tes liens et tes réglages sont conservés localement dans l’espace privé de l’application sur ton appareil.',
        natifIsole: true
      };
    }
    if (mode === 'indexeddb') {
      return {
        mode: 'indexeddb',
        etiquette: 'Stockage local dédié',
        description: 'Ton journal, ton protocole, tes liens et tes réglages sont conservés localement sur ton appareil, sans compte ni envoi réseau. Exporte une sauvegarde JSON pour les garder en lieu sûr ou les transférer sur un autre appareil.',
        natifIsole: false
      };
    }
    return {
      mode: mode,
      etiquette: 'Mémoire locale de secours',
      description: 'Ton journal, ton protocole, tes liens et tes réglages sont enregistrés localement sur ton appareil. Pense à enregistrer une sauvegarde JSON régulièrement.',
      natifIsole: false
    };
  }

  /* ---------- Utilitaires de sûreté & binaires ---------- */

  function estObjetSimple(valeur) {
    return Boolean(valeur) && typeof valeur === 'object' && !Array.isArray(valeur);
  }

  function contientCleInterdite(valeur, vus) {
    const visites = vus || new Set();
    if (!valeur || typeof valeur !== 'object') return false;
    if (typeof ArrayBuffer !== 'undefined' && (ArrayBuffer.isView(valeur) || valeur instanceof ArrayBuffer)) {
      return false;
    }
    if (typeof Blob !== 'undefined' && valeur instanceof Blob) return false;
    if (visites.has(valeur)) return true;
    visites.add(valeur);
    if (Array.isArray(valeur)) {
      for (let i = 0; i < valeur.length; i += 1) {
        if (contientCleInterdite(valeur[i], visites)) return true;
      }
      return false;
    }
    const cles = Object.getOwnPropertyNames(valeur);
    for (let i = 0; i < cles.length; i += 1) {
      if (CLES_INTERDITES.has(cles[i])) return true;
      if (contientCleInterdite(valeur[cles[i]], visites)) return true;
    }
    return false;
  }

  function tailleOctetsUtf8(texte) {
    const s = String(texte || '');
    if (typeof Buffer !== 'undefined' && typeof Buffer.byteLength === 'function') {
      return Buffer.byteLength(s, 'utf8');
    }
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(s).length;
    }
    return unescape(encodeURIComponent(s)).length;
  }

  function estIdVoixValide(id) {
    if (id === null || id === undefined) return false;
    const s = String(id);
    return /^[1-9]\d{0,15}$/.test(s);
  }

  function normaliserIdVoix(id) {
    if (!estIdVoixValide(id)) {
      throw new Error('Identifiant de note vocale invalide.');
    }
    return Number(id);
  }

  function uint8ToBase64(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (typeof Buffer !== 'undefined' && typeof btoa !== 'function') {
      return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
    }
    let bin = '';
    for (let i = 0; i < u8.length; i += BASE64_CHUNK) {
      const fin = Math.min(i + BASE64_CHUNK, u8.length);
      let morceau = '';
      for (let j = i; j < fin; j += 1) {
        morceau += String.fromCharCode(u8[j]);
      }
      bin += morceau;
    }
    return btoa(bin);
  }

  function base64ToUint8(b64) {
    const propre = String(b64 || '').replace(/\s+/g, '');
    if (!propre) return new Uint8Array(0);
    if (typeof Buffer !== 'undefined' && typeof atob !== 'function') {
      const buf = Buffer.from(propre, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    const bin = atob(propre);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  async function versUint8Array(donnee) {
    if (!donnee) return new Uint8Array(0);
    if (donnee instanceof Uint8Array) return donnee;
    if (typeof ArrayBuffer !== 'undefined') {
      if (donnee instanceof ArrayBuffer) return new Uint8Array(donnee);
      if (ArrayBuffer.isView(donnee)) {
        return new Uint8Array(donnee.buffer, donnee.byteOffset, donnee.byteLength);
      }
    }
    if (typeof donnee.arrayBuffer === 'function') {
      const ab = await donnee.arrayBuffer();
      return new Uint8Array(ab);
    }
    if (typeof FileReader !== 'undefined' && typeof Blob !== 'undefined' && donnee instanceof Blob) {
      return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(new Uint8Array(fr.result));
        fr.onerror = () => reject(fr.error || new Error('Lecture audio impossible.'));
        fr.readAsArrayBuffer(donnee);
      });
    }
    if (Array.isArray(donnee)) return new Uint8Array(donnee);
    throw new Error('Format audio non pris en charge.');
  }

  function creerBlobAudio(bytes, type) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    const mime = typeof type === 'string' && type ? type : 'audio/webm';
    if (typeof Blob !== 'undefined') {
      return new Blob([u8], { type: mime });
    }
    return u8;
  }

  /* ---------- Lecture non destructive d'anciennes données Web ---------- */

  function lireZoneWebSecours(scope) {
    try {
      if (scope === globalScope && typeof window === 'undefined' && typeof process !== 'undefined' && process.versions && process.versions.node) {
        return null;
      }
      const prop = 'local' + 'Storage';
      const s = scope && scope[prop] ? scope[prop] : null;
      return s && typeof s.getItem === 'function' ? s : null;
    } catch (e) {
      return null;
    }
  }

  function analyserJsonSecurise(texte) {
    if (typeof texte !== 'string' || !texte.trim()) return null;
    if (/"(?:__proto__|constructor|prototype)"\s*:/.test(texte)) return null;
    try {
      const parsed = JSON.parse(texte);
      if (parsed && typeof parsed === 'object' && contientCleInterdite(parsed)) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function lireDonneesHeriteesWeb(store) {
    if (!store || typeof store.getItem !== 'function') return null;
    try {
      const rawReglages = store.getItem(CLES_HERITEES.reglages);
      const rawCoches = store.getItem(CLES_HERITEES.emotionsCoches);
      const rawDerniere = store.getItem(CLES_HERITEES.derniereSauvegarde);

      const reglages = analyserJsonSecurise(rawReglages);
      const emotionsCoches = analyserJsonSecurise(rawCoches);
      const derniereNum = rawDerniere !== null && rawDerniere !== undefined ? Number(rawDerniere) : null;
      const derniereSauvegarde = Number.isFinite(derniereNum) && derniereNum > 0 ? derniereNum : null;

      const aReglages = estObjetSimple(reglages);
      const aCoches = estObjetSimple(emotionsCoches);
      const aDerniere = derniereSauvegarde !== null;

      if (!aReglages && !aCoches && !aDerniere) {
        return null;
      }

      return {
        reglages: aReglages ? reglages : null,
        emotionsCoches: aCoches ? emotionsCoches : null,
        derniereSauvegarde: derniereSauvegarde
      };
    } catch (e) {
      return null;
    }
  }

  function lireToutStoreIdb(db, storeName) {
    return new Promise((resolve) => {
      if (!db.objectStoreNames || !db.objectStoreNames.contains(storeName)) {
        resolve([]);
        return;
      }
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        if (typeof store.getAll === 'function') {
          const rq = store.getAll();
          rq.onsuccess = () => resolve(Array.isArray(rq.result) ? rq.result : []);
          rq.onerror = () => resolve([]);
          return;
        }
        const items = [];
        const rq = store.openCursor();
        rq.onsuccess = (ev) => {
          const cur = ev.target.result;
          if (cur) {
            items.push(cur.value);
            cur.continue();
          } else {
            resolve(items);
          }
        };
        rq.onerror = () => resolve(items);
      } catch (e) {
        resolve([]);
      }
    });
  }

  function lireCleStoreIdb(db, storeName, cle) {
    return new Promise((resolve) => {
      if (!db.objectStoreNames || !db.objectStoreNames.contains(storeName)) {
        resolve(null);
        return;
      }
      try {
        const rq = db.transaction(storeName, 'readonly').objectStore(storeName).get(cle);
        rq.onsuccess = () => resolve(rq.result !== undefined ? rq.result : null);
        rq.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  function lireEntreesAvecClesIdb(db, storeName) {
    return new Promise((resolve) => {
      if (!db.objectStoreNames || !db.objectStoreNames.contains(storeName)) {
        resolve([]);
        return;
      }
      try {
        const store = db.transaction(storeName, 'readonly').objectStore(storeName);
        if (typeof store.openCursor === 'function') {
          const out = [];
          const rq = store.openCursor();
          rq.onsuccess = (ev) => {
            const cur = ev.target.result;
            if (cur) {
              out.push({ id: cur.key, note: cur.value });
              cur.continue();
            } else {
              resolve(out);
            }
          };
          rq.onerror = () => resolve(out);
          return;
        }
        if (typeof store.getAllKeys === 'function' && typeof store.getAll === 'function') {
          const rk = store.getAllKeys();
          const rv = store.getAll();
          let cles = null;
          let vals = null;
          const finir = () => {
            if (cles === null || vals === null) return;
            const out = [];
            for (let i = 0; i < cles.length; i += 1) {
              out.push({ id: cles[i], note: vals[i] });
            }
            resolve(out);
          };
          rk.onsuccess = () => { cles = Array.isArray(rk.result) ? rk.result : []; finir(); };
          rv.onsuccess = () => { vals = Array.isArray(rv.result) ? rv.result : []; finir(); };
          rk.onerror = () => resolve([]);
          rv.onerror = () => resolve([]);
          return;
        }
        resolve([]);
      } catch (e) {
        resolve([]);
      }
    });
  }

  async function lireDonneesHeriteesIdb(idbFactory) {
    if (!idbFactory || typeof idbFactory.open !== 'function') return null;
    try {
      if (typeof idbFactory.databases === 'function') {
        const dbs = await idbFactory.databases();
        if (Array.isArray(dbs) && !dbs.some((d) => d && d.name === IDB_HERITE_NOM)) {
          return null;
        }
      }
    } catch (e) { /* on tente l'ouverture directe sans création */ }

    let db = null;
    try {
      db = await new Promise((resolve, reject) => {
        let aborte = false;
        const req = idbFactory.open(IDB_HERITE_NOM);
        req.onupgradeneeded = (ev) => {
          if (ev && ev.oldVersion === 0) {
            aborte = true;
            try {
              if (req.transaction && typeof req.transaction.abort === 'function') {
                req.transaction.abort();
              }
            } catch (e) { /* ignore */ }
          }
        };
        req.onsuccess = () => {
          if (aborte) {
            if (req.result && typeof req.result.close === 'function') req.result.close();
            resolve(null);
            return;
          }
          resolve(req.result);
        };
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      });

      if (!db || !db.objectStoreNames || db.objectStoreNames.length === 0) {
        return null;
      }

      const crises = await lireToutStoreIdb(db, 'crises');
      const protocole = await lireCleStoreIdb(db, 'protocole', 'moi');
      const liens = await lireToutStoreIdb(db, 'liens');
      const notesVocales = await lireEntreesAvecClesIdb(db, 'notesVocales');

      if (!crises.length && !estObjetSimple(protocole) && !liens.length && !notesVocales.length) {
        return null;
      }

      return {
        crises: crises,
        protocole: estObjetSimple(protocole) ? protocole : null,
        liens: liens,
        notesVocales: notesVocales
      };
    } catch (e) {
      return null;
    } finally {
      if (db && typeof db.close === 'function') {
        try { db.close(); } catch (e) { /* ignore */ }
      }
    }
  }

  function construireEtatMigre(heriteWeb, heriteIdb) {
    if (!heriteWeb && !heriteIdb) return null;

    const crisesBrutes = heriteIdb && Array.isArray(heriteIdb.crises) ? heriteIdb.crises : [];
    const liensBruts = heriteIdb && Array.isArray(heriteIdb.liens) ? heriteIdb.liens : [];

    let maxCriseId = 0;
    crisesBrutes.forEach((c) => {
      if (c && Number.isInteger(c.id) && c.id > maxCriseId) maxCriseId = c.id;
    });
    let nextCriseId = maxCriseId + 1;
    const crises = crisesBrutes
      .filter((c) => estObjetSimple(c) && !contientCleInterdite(c))
      .map((c) => {
        const copie = Object.assign({}, c);
        if (!Number.isInteger(copie.id) || copie.id < 1) {
          copie.id = nextCriseId;
          nextCriseId += 1;
        }
        return copie;
      });

    let maxLienId = 0;
    liensBruts.forEach((l) => {
      if (l && Number.isInteger(l.id) && l.id > maxLienId) maxLienId = l.id;
    });
    let nextLienId = maxLienId + 1;
    const liens = liensBruts
      .filter((l) => estObjetSimple(l) && !contientCleInterdite(l))
      .map((l) => {
        const copie = Object.assign({}, l);
        if (!Number.isInteger(copie.id) || copie.id < 1) {
          copie.id = nextLienId;
          nextLienId += 1;
        }
        return copie;
      });

    const protocole = (heriteIdb && estObjetSimple(heriteIdb.protocole) && !contientCleInterdite(heriteIdb.protocole))
      ? heriteIdb.protocole
      : null;

    return {
      donnees: {
        version: 3,
        reglages: heriteWeb && heriteWeb.reglages ? heriteWeb.reglages : {},
        crises: crises,
        protocole: protocole,
        liens: liens,
        emotionsCoches: heriteWeb && heriteWeb.emotionsCoches ? heriteWeb.emotionsCoches : null,
        derniereSauvegarde: heriteWeb ? heriteWeb.derniereSauvegarde : null,
        nextCriseId: nextCriseId,
        nextLienId: nextLienId
      },
      notesVocales: heriteIdb && Array.isArray(heriteIdb.notesVocales) ? heriteIdb.notesVocales : []
    };
  }

  function ecrireDonneesDansWebStore(store, etat) {
    store.setItem(CLES_HERITEES.reglages, JSON.stringify(etat.reglages || {}));
    if (etat.emotionsCoches) {
      store.setItem(CLES_HERITEES.emotionsCoches, JSON.stringify(etat.emotionsCoches));
    } else if (typeof store.removeItem === 'function') {
      store.removeItem(CLES_HERITEES.emotionsCoches);
    }
    if (etat.derniereSauvegarde) {
      store.setItem(CLES_HERITEES.derniereSauvegarde, String(etat.derniereSauvegarde));
    } else if (typeof store.removeItem === 'function') {
      store.removeItem(CLES_HERITEES.derniereSauvegarde);
    }
  }

  function lireStockageWebHerite(cle, scope) {
    try {
      const store = lireZoneWebSecours(scope || globalScope);
      if (!store) return null;
      const raw = store.getItem(cle || CLES_HERITEES.reglages);
      return raw === null || raw === undefined ? null : String(raw);
    } catch (e) {
      return null;
    }
  }

  /* ---------- Base locale dédiée (repli Web / PWA) ---------- */

  function ouvrirBaseIdb(idbFactory) {
    return new Promise((resolve, reject) => {
      try {
        const req = idbFactory.open(IDB_NOM, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE_KV)) db.createObjectStore(IDB_STORE_KV);
          if (!db.objectStoreNames.contains(IDB_STORE_VOIX)) db.createObjectStore(IDB_STORE_VOIX);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('Base locale indisponible.'));
        req.onblocked = () => reject(new Error('Base locale bloquée.'));
      } catch (e) {
        reject(e);
      }
    });
  }

  async function idbGet(idbFactory, storeName, cle) {
    const db = await ouvrirBaseIdb(idbFactory);
    try {
      return await new Promise((resolve, reject) => {
        const rq = db.transaction(storeName, 'readonly').objectStore(storeName).get(cle);
        rq.onsuccess = () => resolve(rq.result !== undefined ? rq.result : null);
        rq.onerror = () => reject(rq.error || new Error('Lecture impossible.'));
      });
    } finally {
      if (typeof db.close === 'function') db.close();
    }
  }

  async function idbPut(idbFactory, storeName, cle, valeur) {
    const db = await ouvrirBaseIdb(idbFactory);
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(valeur, cle);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Écriture impossible.'));
        tx.onabort = () => reject(tx.error || new Error('Écriture annulée.'));
      });
    } finally {
      if (typeof db.close === 'function') db.close();
    }
  }

  async function idbDelete(idbFactory, storeName, cle) {
    const db = await ouvrirBaseIdb(idbFactory);
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(cle);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Suppression impossible.'));
        tx.onabort = () => reject(tx.error || new Error('Suppression annulée.'));
      });
    } finally {
      if (typeof db.close === 'function') db.close();
    }
  }

  async function idbDureesVoix(idbFactory) {
    const db = await ouvrirBaseIdb(idbFactory);
    try {
      const entrees = await lireEntreesAvecClesIdb(db, IDB_STORE_VOIX);
      const map = new Map();
      entrees.forEach((e) => {
        if (estIdVoixValide(e.id) && e.note && typeof e.note.duree === 'number') {
          map.set(Number(e.id), e.note.duree);
        }
      });
      return map;
    } finally {
      if (typeof db.close === 'function') db.close();
    }
  }

  /* ---------- Capacitor Filesystem (écritures atomiques .tmp uniques) ---------- */

  async function capMkdir(capFs, dirPath) {
    if (!capFs || typeof capFs.mkdir !== 'function') return;
    try {
      await capFs.mkdir({ path: dirPath, directory: 'DATA', recursive: true });
    } catch (errMkdir) {
      const msg = String(errMkdir && errMkdir.message ? errMkdir.message : errMkdir);
      if (!/exist/i.test(msg)) throw errMkdir;
    }
  }

  async function capDeleteIfExists(capFs, filePath) {
    if (!capFs || typeof capFs.deleteFile !== 'function') return;
    try {
      await capFs.deleteFile({ path: filePath, directory: 'DATA' });
    } catch (e) { /* déjà absent */ }
  }

  async function capWriteFileAtomic(capFs, dirPath, filePath, data, encoding) {
    if (!capFs || typeof capFs.writeFile !== 'function') return false;
    await capMkdir(capFs, dirPath);
    const tmpPath = filePath + '.' + Date.now() + '.' + (++capTmpSeq) + '.tmp';
    const writeOpts = { path: tmpPath, data: data, directory: 'DATA', recursive: true };
    if (encoding) writeOpts.encoding = encoding;

    if (typeof capFs.rename === 'function') {
      try {
        await capFs.writeFile(writeOpts);
        await capFs.rename({
          from: tmpPath,
          to: filePath,
          directory: 'DATA',
          toDirectory: 'DATA'
        });
        return true;
      } catch (errRename) {
        await capDeleteIfExists(capFs, tmpPath);
      }
    }

    const directOpts = { path: filePath, data: data, directory: 'DATA', recursive: true };
    if (encoding) directOpts.encoding = encoding;
    await capFs.writeFile(directOpts);
    return true;
  }

  async function capLireStore(capFs) {
    if (!capFs || typeof capFs.readFile !== 'function') return null;
    try {
      const res = await capFs.readFile({
        path: CAP_STORE_FILE,
        directory: 'DATA',
        encoding: 'utf8'
      });
      if (!res || typeof res.data !== 'string' || !res.data.trim()) return null;
      const brut = JSON.parse(res.data);
      const source = (estObjetSimple(brut) && estObjetSimple(brut.data)) ? brut.data : brut;
      if (!estObjetSimple(source) || contientCleInterdite(source)) return null;
      return source;
    } catch (e) {
      return null;
    }
  }

  async function capEcrireStore(capFs, donnees) {
    const texte = JSON.stringify({
      application: 'refuge',
      schemaVersion: 3,
      updatedAt: new Date().toISOString(),
      data: donnees
    }, null, 2);
    return capWriteFileAtomic(capFs, CAP_DIR, CAP_STORE_FILE, texte, 'utf8');
  }

  async function capLireVoix(capFs, idNum) {
    if (!capFs || typeof capFs.readFile !== 'function') return null;
    try {
      const res = await capFs.readFile({
        path: CAP_VOICE_DIR + '/' + idNum + '.json',
        directory: 'DATA',
        encoding: 'utf8'
      });
      if (!res || typeof res.data !== 'string' || !res.data.trim()) return null;
      const parsed = JSON.parse(res.data);
      if (!estObjetSimple(parsed) || contientCleInterdite(parsed) || typeof parsed.dataBase64 !== 'string') {
        return null;
      }
      const bytes = base64ToUint8(parsed.dataBase64);
      const type = typeof parsed.type === 'string' && parsed.type ? parsed.type : 'audio/webm';
      return {
        audio: creerBlobAudio(bytes, type),
        type: type,
        duree: Number(parsed.duree) || 0,
        ts: Number(parsed.ts) || 0
      };
    } catch (e) {
      return null;
    }
  }

  async function capEcrireVoix(capFs, idNum, note) {
    if (!capFs || typeof capFs.writeFile !== 'function') return false;
    const bytes = await versUint8Array(note && note.audio);
    if (bytes.byteLength > MAX_VOICE_BYTES) {
      throw new Error('Note vocale trop volumineuse.');
    }
    const payload = JSON.stringify({
      type: typeof note.type === 'string' && note.type ? note.type : 'audio/webm',
      duree: Number(note.duree) || 0,
      ts: Number(note.ts) || Date.now(),
      dataBase64: uint8ToBase64(bytes)
    });
    return capWriteFileAtomic(capFs, CAP_VOICE_DIR, CAP_VOICE_DIR + '/' + idNum + '.json', payload, 'utf8');
  }

  async function capSupprimerVoix(capFs, idNum) {
    await capDeleteIfExists(capFs, CAP_VOICE_DIR + '/' + idNum + '.json');
    return true;
  }

  async function capDureesVoix(capFs) {
    const map = new Map();
    if (!capFs || typeof capFs.readdir !== 'function') return map;
    try {
      const res = await capFs.readdir({ path: CAP_VOICE_DIR, directory: 'DATA' });
      const files = res && Array.isArray(res.files) ? res.files : [];
      for (let i = 0; i < files.length; i += 1) {
        const entry = files[i];
        const name = typeof entry === 'string' ? entry : (entry && entry.name ? entry.name : '');
        const match = /^([1-9]\d{0,15})\.json$/.exec(name);
        if (!match) continue;
        const idNum = Number(match[1]);
        try {
          const contenu = await capFs.readFile({
            path: CAP_VOICE_DIR + '/' + name,
            directory: 'DATA',
            encoding: 'utf8'
          });
          if (contenu && typeof contenu.data === 'string') {
            const parsed = JSON.parse(contenu.data);
            if (estObjetSimple(parsed) && typeof parsed.duree === 'number') {
              map.set(idNum, parsed.duree);
            }
          }
        } catch (e) { /* ignore entrée illisible */ }
      }
    } catch (e) { /* dossier absent */ }
    return map;
  }

  /* ---------- Gestionnaire unifié (file d'écriture sérialisée) ---------- */

  function creerGestionnaireStockage(options) {
    const opts = options || {};
    const desktopBridge = opts.desktopBridge !== undefined
      ? opts.desktopBridge
      : (globalScope.omniDesktop || null);
    const cap = opts.capacitor !== undefined
      ? opts.capacitor
      : (globalScope.Capacitor || null);
    const idbFactory = opts.indexedDB !== undefined
      ? opts.indexedDB
      : (typeof globalScope.indexedDB !== 'undefined' ? globalScope.indexedDB : null);
    const legacyIdbFactory = opts.legacyIndexedDB !== undefined
      ? opts.legacyIndexedDB
      : idbFactory;
    const webStorage = opts.webStorage !== undefined
      ? opts.webStorage
      : lireZoneWebSecours(globalScope);

    let cible = detecterCibleStockage({
      desktopBridge: desktopBridge,
      capacitor: cap,
      indexedDB: idbFactory,
      webStorage: webStorage
    });

    const pluginFs = cible === 'capacitor-native' && cap && cap.Plugins ? (cap.Plugins.Filesystem || null) : null;
    const pluginPrefs = cible === 'capacitor-native' && cap && cap.Plugins ? (cap.Plugins.Preferences || null) : null;

    let emplacement = null;
    let writeQueue = Promise.resolve();
    const pendingWrites = new Set();
    let memData = null;
    const memVoices = new Map();
    let hydrateTermine = false;

    function runQueued(work) {
      const next = writeQueue.then(work, work);
      writeQueue = next.catch(() => {});
      const tracked = next.catch(() => {}).finally(() => { pendingWrites.delete(tracked); });
      pendingWrites.add(tracked);
      return next;
    }

    async function attendreEcritures() {
      while (pendingWrites.size > 0) {
        await Promise.all(Array.from(pendingWrites));
      }
    }

    async function lireDonneesBrutes() {
      if (cible === 'desktop-file' && desktopBridge && desktopBridge.storage) {
        const lu = await desktopBridge.storage.getData();
        return estObjetSimple(lu) && !contientCleInterdite(lu) ? lu : null;
      }
      if (cible === 'capacitor-native') {
        const depuisFs = pluginFs ? await capLireStore(pluginFs) : null;
        if (depuisFs) return depuisFs;
        if (pluginPrefs && typeof pluginPrefs.get === 'function') {
          try {
            const res = await pluginPrefs.get({ key: CAP_PREF_KEY });
            if (res && typeof res.value === 'string' && res.value.trim()) {
              const parsed = JSON.parse(res.value);
              if (estObjetSimple(parsed) && !contientCleInterdite(parsed)) {
                if (pluginFs) await capEcrireStore(pluginFs, parsed);
                return parsed;
              }
            }
          } catch (e) { /* repli */ }
        }
        return null;
      }
      if (cible === 'indexeddb' && idbFactory) {
        try {
          const lu = await idbGet(idbFactory, IDB_STORE_KV, IDB_CLE_DATA);
          return estObjetSimple(lu) && !contientCleInterdite(lu) ? lu : null;
        } catch (e) {
          if (hydrateTermine) throw e;
          cible = webStorage ? 'web-local' : 'memoire';
        }
      }
      if (cible === 'web-local' && webStorage) {
        const hw = lireDonneesHeriteesWeb(webStorage);
        if (!hw) return null;
        return {
          version: 3,
          reglages: hw.reglages || {},
          crises: [],
          protocole: null,
          liens: [],
          emotionsCoches: hw.emotionsCoches || null,
          derniereSauvegarde: hw.derniereSauvegarde || null
        };
      }
      return memData;
    }

    async function ecrireDonneesDirect(etat) {
      if (cible === 'desktop-file' && desktopBridge && desktopBridge.storage) {
        await desktopBridge.storage.saveData(etat);
        return true;
      }
      if (cible === 'capacitor-native') {
        let ok = false;
        if (pluginFs) {
          ok = await capEcrireStore(pluginFs, etat);
        }
        if (pluginPrefs && typeof pluginPrefs.set === 'function') {
          try {
            await pluginPrefs.set({ key: CAP_PREF_KEY, value: JSON.stringify(etat) });
            ok = true;
          } catch (e) { /* Filesystem reste maître si quota Preferences dépassé */ }
        }
        return ok;
      }
      if (cible === 'indexeddb' && idbFactory) {
        await idbPut(idbFactory, IDB_STORE_KV, IDB_CLE_DATA, etat);
        return true;
      }
      if (cible === 'web-local' && webStorage) {
        ecrireDonneesDansWebStore(webStorage, etat);
        return true;
      }
      memData = JSON.parse(JSON.stringify(etat));
      return true;
    }

    function sauvegarderDonnees(etat) {
      return runQueued(() => ecrireDonneesDirect(etat));
    }

    async function voixLire(id) {
      const idNum = normaliserIdVoix(id);
      if (cible === 'desktop-file' && desktopBridge && desktopBridge.storage && typeof desktopBridge.storage.getVoiceNote === 'function') {
        const res = await desktopBridge.storage.getVoiceNote(idNum);
        if (!res) return null;
        const type = typeof res.type === 'string' && res.type ? res.type : 'audio/webm';
        let audio = res.audio;
        if (!audio) {
          const raw = res.data || res.bytes;
          if (!raw) return null;
          audio = creerBlobAudio(raw instanceof Uint8Array ? raw : new Uint8Array(raw), type);
        }
        return {
          audio: audio,
          type: type,
          duree: Number(res.duree) || 0,
          ts: Number(res.ts) || 0
        };
      }
      if (cible === 'capacitor-native') {
        return capLireVoix(pluginFs, idNum);
      }
      if (cible === 'indexeddb' && idbFactory) {
        return idbGet(idbFactory, IDB_STORE_VOIX, idNum);
      }
      return memVoices.get(idNum) || null;
    }

    function voixEcrire(id, note) {
      const idNum = normaliserIdVoix(id);
      if (!note || !note.audio) {
        return Promise.reject(new Error('Note vocale invalide.'));
      }
      return runQueued(async () => {
        const bytes = await versUint8Array(note.audio);
        if (bytes.byteLength > MAX_VOICE_BYTES) {
          throw new Error('Note vocale trop volumineuse.');
        }
        const type = typeof note.type === 'string' && note.type ? note.type : 'audio/webm';
        const duree = Number(note.duree) || 0;
        const ts = Number(note.ts) || Date.now();

        if (cible === 'desktop-file' && desktopBridge && desktopBridge.storage && typeof desktopBridge.storage.saveVoiceNote === 'function') {
          await desktopBridge.storage.saveVoiceNote(idNum, {
            data: bytes,
            type: type,
            duree: duree,
            ts: ts
          });
          return true;
        }
        if (cible === 'capacitor-native') {
          return capEcrireVoix(pluginFs, idNum, { audio: bytes, type: type, duree: duree, ts: ts });
        }
        if (cible === 'indexeddb' && idbFactory) {
          const audioObj = (typeof Blob !== 'undefined' && note.audio instanceof Blob)
            ? note.audio
            : creerBlobAudio(bytes, type);
          await idbPut(idbFactory, IDB_STORE_VOIX, idNum, {
            audio: audioObj,
            type: type,
            duree: duree,
            ts: ts
          });
          return true;
        }
        memVoices.set(idNum, {
          audio: creerBlobAudio(bytes, type),
          type: type,
          duree: duree,
          ts: ts
        });
        return true;
      });
    }

    function voixSupprimer(id) {
      const idNum = normaliserIdVoix(id);
      return runQueued(async () => {
        if (cible === 'desktop-file' && desktopBridge && desktopBridge.storage && typeof desktopBridge.storage.deleteVoiceNote === 'function') {
          await desktopBridge.storage.deleteVoiceNote(idNum);
          return true;
        }
        if (cible === 'capacitor-native') {
          return capSupprimerVoix(pluginFs, idNum);
        }
        if (cible === 'indexeddb' && idbFactory) {
          await idbDelete(idbFactory, IDB_STORE_VOIX, idNum);
          return true;
        }
        memVoices.delete(idNum);
        return true;
      });
    }

    async function voixDurees() {
      const map = new Map();
      if (cible === 'desktop-file' && desktopBridge && desktopBridge.storage && typeof desktopBridge.storage.listVoiceDurations === 'function') {
        const res = await desktopBridge.storage.listVoiceDurations();
        if (res instanceof Map) {
          res.forEach((d, k) => {
            if (estIdVoixValide(k) && typeof d === 'number') map.set(Number(k), d);
          });
        } else if (Array.isArray(res)) {
          res.forEach((item) => {
            if (Array.isArray(item) && estIdVoixValide(item[0]) && typeof item[1] === 'number') {
              map.set(Number(item[0]), item[1]);
            } else if (item && estIdVoixValide(item.id) && typeof item.duree === 'number') {
              map.set(Number(item.id), item.duree);
            }
          });
        } else if (estObjetSimple(res)) {
          Object.keys(res).forEach((k) => {
            if (estIdVoixValide(k) && typeof res[k] === 'number') map.set(Number(k), res[k]);
          });
        }
        return map;
      }
      if (cible === 'capacitor-native') {
        return capDureesVoix(pluginFs);
      }
      if (cible === 'indexeddb' && idbFactory) {
        return idbDureesVoix(idbFactory);
      }
      memVoices.forEach((v, k) => {
        if (v && typeof v.duree === 'number') map.set(k, v.duree);
      });
      return map;
    }

    async function hydrater() {
      let modifie = false;

      if (cible === 'desktop-file' && desktopBridge && desktopBridge.storage) {
        try {
          if (typeof desktopBridge.storage.getInfo === 'function') {
            const info = await desktopBridge.storage.getInfo();
            if (info && typeof info.storePath === 'string') emplacement = info.storePath;
          }
        } catch (e) { /* métadonnée optionnelle */ }
      }

      let etat = await lireDonneesBrutes();
      if (!etat && cible !== 'web-local' && cible !== 'memoire') {
        const heriteWeb = lireDonneesHeriteesWeb(webStorage);
        const heriteIdb = await lireDonneesHeriteesIdb(legacyIdbFactory);
        const migre = construireEtatMigre(heriteWeb, heriteIdb);
        if (migre) {
          etat = migre.donnees;
          await sauvegarderDonnees(etat);
          for (let i = 0; i < migre.notesVocales.length; i += 1) {
            const nv = migre.notesVocales[i];
            if (nv && estIdVoixValide(nv.id) && nv.note && nv.note.audio) {
              try {
                await voixEcrire(nv.id, nv.note);
              } catch (e) { /* note vocale individuelle illisible : on poursuit */ }
            }
          }
          modifie = true;
        }
      }

      hydrateTermine = true;
      return { cible: cible, modifie: modifie, donnees: etat };
    }

    function infosCible() {
      const info = infosStockageCible(cible);
      return {
        mode: info.mode,
        etiquette: info.etiquette,
        description: info.description,
        natifIsole: info.natifIsole,
        emplacement: emplacement
      };
    }

    return {
      obtenirCible: () => cible,
      infosCible: infosCible,
      hydrater: hydrater,
      lireDonnees: lireDonneesBrutes,
      sauvegarderDonnees: sauvegarderDonnees,
      attendreEcritures: attendreEcritures,
      voixLire: voixLire,
      voixEcrire: voixEcrire,
      voixSupprimer: voixSupprimer,
      voixDurees: voixDurees
    };
  }

  /* ---------- Export / import de fichiers et ponts PC ---------- */

  function telechargerBlobWeb(blob, nomFichier) {
    const url = URL.createObjectURL(blob);
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = nomFichier;
    lien.hidden = true;
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function exporterFichierTexte(texte, nomFichier, mimeType) {
    const nomPropre = (typeof nomFichier === 'string' && nomFichier.trim())
      ? nomFichier.trim()
      : 'export-refuge.txt';
    const mime = mimeType || 'text/plain;charset=utf-8';
    const contenu = String(texte);

    const desktopBridge = globalScope.omniDesktop;
    if (desktopBridge && desktopBridge.isDesktop && desktopBridge.backup) {
      if (mime.includes('json') && typeof desktopBridge.backup.saveJson === 'function') {
        return desktopBridge.backup.saveJson({
          defaultFileName: nomPropre,
          content: contenu
        });
      }
      if (typeof desktopBridge.backup.saveFile === 'function') {
        return desktopBridge.backup.saveFile({
          defaultFileName: nomPropre,
          content: contenu,
          mimeType: mime
        });
      }
    }

    const cap = globalScope.Capacitor;
    if (
      cap &&
      typeof cap.isNativePlatform === 'function' &&
      cap.isNativePlatform() &&
      cap.Plugins &&
      cap.Plugins.Filesystem &&
      typeof cap.Plugins.Filesystem.writeFile === 'function'
    ) {
      const fsPlugin = cap.Plugins.Filesystem;
      const ecrireDans = async (directory) => fsPlugin.writeFile({
        path: nomPropre,
        data: contenu,
        directory: directory,
        encoding: 'utf8',
        recursive: true
      });
      try {
        const res = await ecrireDans('DOCUMENTS');
        return { ok: true, canceled: false, location: (res && res.uri) ? res.uri : 'Documents/' + nomPropre };
      } catch (e) {
        const res = await ecrireDans('DATA');
        return { ok: true, canceled: false, location: (res && res.uri) ? res.uri : 'Données/' + nomPropre };
      }
    }

    if (typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      const blob = new Blob([contenu], { type: mime });
      telechargerBlobWeb(blob, nomPropre);
      return { ok: true, canceled: false, location: nomPropre };
    }

    throw new Error('Export indisponible sur cet appareil.');
  }

  function exporterFichierJson(texte, nomFichier) {
    const nomPropre = (typeof nomFichier === 'string' && nomFichier.trim())
      ? nomFichier.trim()
      : 'sauvegarde-refuge.json';
    return exporterFichierTexte(texte, nomPropre, 'application/json;charset=utf-8');
  }

  async function exporterFichierBinaire(donnee, nomFichier, mimeType) {
    const nomPropre = (typeof nomFichier === 'string' && nomFichier.trim())
      ? nomFichier.trim()
      : 'export-refuge.bin';
    const mime = mimeType || 'application/octet-stream';
    const bytes = await versUint8Array(donnee);

    const desktopBridge = globalScope.omniDesktop;
    if (desktopBridge && desktopBridge.isDesktop && desktopBridge.backup && typeof desktopBridge.backup.saveFile === 'function') {
      return desktopBridge.backup.saveFile({
        defaultFileName: nomPropre,
        bytes: bytes,
        mimeType: mime
      });
    }

    const cap = globalScope.Capacitor;
    if (
      cap &&
      typeof cap.isNativePlatform === 'function' &&
      cap.isNativePlatform() &&
      cap.Plugins &&
      cap.Plugins.Filesystem &&
      typeof cap.Plugins.Filesystem.writeFile === 'function'
    ) {
      const fsPlugin = cap.Plugins.Filesystem;
      const b64 = uint8ToBase64(bytes);
      const ecrireDans = async (directory) => fsPlugin.writeFile({
        path: nomPropre,
        data: b64,
        directory: directory,
        recursive: true
      });
      try {
        const res = await ecrireDans('DOCUMENTS');
        return { ok: true, canceled: false, location: (res && res.uri) ? res.uri : 'Documents/' + nomPropre };
      } catch (e) {
        const res = await ecrireDans('DATA');
        return { ok: true, canceled: false, location: (res && res.uri) ? res.uri : 'Données/' + nomPropre };
      }
    }

    if (typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      const blob = new Blob([bytes], { type: mime });
      telechargerBlobWeb(blob, nomPropre);
      return { ok: true, canceled: false, location: nomPropre };
    }

    throw new Error('Export binaire indisponible sur cet appareil.');
  }

  async function ouvrirFichierJsonDesktop() {
    const desktopBridge = globalScope.omniDesktop;
    if (desktopBridge && desktopBridge.isDesktop && desktopBridge.backup && typeof desktopBridge.backup.openJson === 'function') {
      return desktopBridge.backup.openJson();
    }
    return null;
  }

  async function creerRaccourciDesktop() {
    const desktopBridge = globalScope.omniDesktop;
    if (desktopBridge && desktopBridge.isDesktop && desktopBridge.shortcut && typeof desktopBridge.shortcut.create === 'function') {
      return desktopBridge.shortcut.create();
    }
    throw new Error('La création de raccourci Bureau est réservée à l’application PC Windows.');
  }

  async function ouvrirDossierDonneesDesktop() {
    const desktopBridge = globalScope.omniDesktop;
    if (desktopBridge && desktopBridge.isDesktop && desktopBridge.shell && typeof desktopBridge.shell.openDataDir === 'function') {
      return desktopBridge.shell.openDataDir();
    }
    return false;
  }

  function abonnerActionsMenuDesktop(callback) {
    const desktopBridge = globalScope.omniDesktop;
    if (desktopBridge && desktopBridge.isDesktop && typeof desktopBridge.onMenuAction === 'function') {
      return desktopBridge.onMenuAction(callback);
    }
    return () => {};
  }

  async function ouvrirLienExterne(url) {
    const desktopBridge = globalScope.omniDesktop;
    if (desktopBridge && desktopBridge.isDesktop && desktopBridge.external && typeof desktopBridge.external.open === 'function') {
      return desktopBridge.external.open(url);
    }
    if (typeof globalScope.open === 'function') {
      globalScope.open(url, '_blank', 'noopener,noreferrer');
      return true;
    }
    return false;
  }

  return {
    CLES_HERITEES: CLES_HERITEES,
    MAX_VOICE_BYTES: MAX_VOICE_BYTES,
    estDesktop: estDesktop,
    estCapacitorNatif: estCapacitorNatif,
    estEnvironnementNatif: estEnvironnementNatif,
    detecterCibleStockage: detecterCibleStockage,
    infosStockageCible: infosStockageCible,
    estObjetSimple: estObjetSimple,
    contientCleInterdite: contientCleInterdite,
    tailleOctetsUtf8: tailleOctetsUtf8,
    estIdVoixValide: estIdVoixValide,
    uint8ToBase64: uint8ToBase64,
    base64ToUint8: base64ToUint8,
    lireStockageWebHerite: lireStockageWebHerite,
    creerGestionnaireStockage: creerGestionnaireStockage,
    exporterFichierTexte: exporterFichierTexte,
    exporterFichierJson: exporterFichierJson,
    exporterFichierBinaire: exporterFichierBinaire,
    ouvrirFichierJsonDesktop: ouvrirFichierJsonDesktop,
    creerRaccourciDesktop: creerRaccourciDesktop,
    ouvrirDossierDonneesDesktop: ouvrirDossierDonneesDesktop,
    abonnerActionsMenuDesktop: abonnerActionsMenuDesktop,
    ouvrirLienExterne: ouvrirLienExterne
  };
}));
