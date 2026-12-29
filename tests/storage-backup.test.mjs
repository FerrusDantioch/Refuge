/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

function chargerModules() {
  const OmniEnv = require(path.join(ROOT, 'environnement.js'));
  try {
    const stockageMod = require(path.join(ROOT, 'stockage.js'));
    const sauvegardeMod = require(path.join(ROOT, 'sauvegarde.js'));
    const RefugeStockage = stockageMod?.RefugeStockage || stockageMod?.Stockage || stockageMod;
    const RefugeSauvegarde = sauvegardeMod?.RefugeSauvegarde || sauvegardeMod?.Sauvegarde || sauvegardeMod;
    if (RefugeStockage?.hydrater && RefugeSauvegarde?.verifierTexte) {
      return { OmniEnv, RefugeStockage, RefugeSauvegarde };
    }
  } catch {
    // Repli VM ci-dessous si les modules sont en scripts globaux classiques
  }

  const ctxObj = {
    console,
    setTimeout,
    clearTimeout,
    URL,
    Blob,
    TextEncoder,
    TextDecoder,
    Buffer,
    Uint8Array,
    ArrayBuffer,
    Intl,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Promise,
    Error,
    RegExp,
    OmniEnv,
    crypto: globalThis.crypto,
    document: {
      createElement: () => ({ setAttribute() {}, append() {}, style: {}, click() {}, remove() {} }),
      createElementNS: () => ({ setAttribute() {}, append() {} }),
      createTextNode: (t) => ({ nodeType: 3, textContent: t }),
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    navigator: {},
    location: { protocol: 'https:', href: 'http://localhost/Refuge/' },
    Node: function Node() {},
  };
  ctxObj.globalThis = ctxObj;
  ctxObj.window = ctxObj;
  ctxObj.self = ctxObj;

  const ctx = vm.createContext(ctxObj);
  for (const rel of ['version.js', 'stockage.js', 'sauvegarde.js']) {
    const full = path.join(ROOT, rel);
    vm.runInContext(fs.readFileSync(full, 'utf8'), ctx, { filename: full });
  }
  const extra = vm.runInContext(
    `({
      RefugeStockage: typeof RefugeStockage !== 'undefined' ? RefugeStockage : (typeof Stockage !== 'undefined' ? Stockage : globalThis.RefugeStockage),
      RefugeSauvegarde: typeof RefugeSauvegarde !== 'undefined' ? RefugeSauvegarde : (typeof Sauvegarde !== 'undefined' ? Sauvegarde : globalThis.RefugeSauvegarde)
    })`,
    ctx,
  );
  return { OmniEnv, ...extra };
}

const { OmniEnv, RefugeStockage, RefugeSauvegarde } = chargerModules();

function creerMocksCapacitor({ failPrefsSet = false, failWrite = false } = {}) {
  const prefs = new Map();
  const files = new Map();

  return {
    prefs,
    files,
    Capacitor: {
      isNativePlatform: () => true,
      Plugins: {
        Preferences: {
          async get({ key }) {
            return { value: prefs.has(key) ? prefs.get(key) : null };
          },
          async set({ key, value }) {
            if (failPrefsSet) throw new Error('Quota exceeded');
            prefs.set(key, String(value));
          },
          async remove({ key }) {
            prefs.delete(key);
          },
        },
        Filesystem: {
          async mkdir() {},
          async writeFile({ path: p, data }) {
            if (failWrite) throw new Error('Simulated persistent write failure');
            files.set(p, String(data));
            return { uri: `file://${p}` };
          },
          async readFile({ path: p }) {
            if (!files.has(p)) throw new Error('ENOENT');
            return { data: files.get(p) };
          },
          async readdir({ path: dir }) {
            const prefix = `${dir}/`;
            const out = [];
            for (const key of files.keys()) {
              if (key.startsWith(prefix)) {
                const rest = key.slice(prefix.length);
                if (!rest.includes('/')) out.push({ name: rest });
              }
            }
            return { files: out };
          },
          async rename({ from, to }) {
            if (!files.has(from)) throw new Error('ENOENT');
            files.set(to, files.get(from));
            files.delete(from);
          },
          async deleteFile({ path: p }) {
            files.delete(p);
          },
        },
      },
    },
  };
}

function creerMockWebStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

function creerMockLegacyIdb({ exists = true, storesData = {} } = {}) {
  const stores = new Map();
  if (exists) {
    for (const [name, entries] of Object.entries(storesData)) {
      stores.set(name, new Map(entries));
    }
  }

  function makeReq(executor) {
    const req = { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    queueMicrotask(() => {
      try {
        req.result = executor();
        if (typeof req.onsuccess === 'function') req.onsuccess({ target: req });
      } catch (err) {
        req.error = err;
        if (typeof req.onerror === 'function') req.onerror({ target: req });
      }
    });
    return req;
  }

  const fakeDb = {
    objectStoreNames: {
      contains: (name) => stores.has(name),
      get length() { return stores.size; },
      [Symbol.iterator]() { return stores.keys(); },
    },
    close() {},
    transaction(names) {
      const tx = { oncomplete: null, onerror: null, onabort: null };
      const list = Array.isArray(names) ? names : [names];
      const storeApi = (storeName) => {
        const map = stores.get(storeName) || new Map();
        return {
          get(key) {
            return makeReq(() => map.get(key));
          },
          getAll() {
            return makeReq(() => Array.from(map.values()));
          },
          getAllKeys() {
            return makeReq(() => Array.from(map.keys()));
          },
          openCursor() {
            const entries = Array.from(map.entries());
            let idx = 0;
            const req = { result: null, error: null, onsuccess: null, onerror: null };
            const step = () => {
              queueMicrotask(() => {
                if (idx < entries.length) {
                  const [key, value] = entries[idx++];
                  req.result = { key, primaryKey: key, value, continue: step };
                } else {
                  req.result = null;
                }
                if (typeof req.onsuccess === 'function') req.onsuccess({ target: req });
              });
            };
            step();
            return req;
          },
        };
      };
      queueMicrotask(() => {
        if (typeof tx.oncomplete === 'function') tx.oncomplete({ target: tx });
      });
      return {
        objectStore(name) {
          if (!list.includes(name) && !stores.has(name)) {
            throw new Error(`Magasin absent: ${name}`);
          }
          return storeApi(name);
        },
        set oncomplete(fn) { tx.oncomplete = fn; },
        get oncomplete() { return tx.oncomplete; },
        set onerror(fn) { tx.onerror = fn; },
        get onerror() { return tx.onerror; },
        set onabort(fn) { tx.onabort = fn; },
        get onabort() { return tx.onabort; },
      };
    },
  };

  return {
    async databases() {
      return exists ? [{ name: 'refuge', version: 3 }] : [];
    },
    open(name) {
      const req = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      queueMicrotask(() => {
        if (name !== 'refuge' || !exists) {
          req.result = {
            objectStoreNames: { contains: () => false, length: 0, [Symbol.iterator]: () => [][Symbol.iterator]() },
            close() {},
            transaction() { throw new Error('Base absente'); },
          };
          if (typeof req.onsuccess === 'function') req.onsuccess({ target: req });
          return;
        }
        req.result = fakeDb;
        if (typeof req.onsuccess === 'function') req.onsuccess({ target: req });
      });
      return req;
    },
  };
}

function creerDonneesExemple(nomContact = 'Sam') {
  return {
    reglages: {
      nom: nomContact,
      tel: '0612345678',
      palette: 'sauge',
      themeClair: false,
      bouclierAuDemarrage: true,
      echelle: 1.15,
      contacts: [
        { id: 'c_1', nom: nomContact, tel: '0612345678', messages: [{ id: 'm_1', texte: 'Besoin de calme' }] },
      ],
    },
    crises: [
      { id: 4, ts: 1790000000000, duree: 20, intensite: 4, declencheurs: ['Bruit'], note: 'Note préservée' },
      { id: 9, ts: 1790003600000, duree: 10, intensite: 2, declencheurs: ['Foule'], note: '' },
    ],
    protocole: {
      coches: ['contact-pas-toucher', 'parole-jentends'],
      libres: { contact: 'Me laisser respirer' },
      contactNom: nomContact,
      contactTel: '0612345678',
      fond: 'sombre',
      monte: { coches: ['monte-tension'], libres: {} },
      emotions: [{ id: 'anxiete', nom: 'Anxiété', smiley: '😰', etapes: [{ id: 'e1', texte: 'Respirer' }] }],
      maj: 1790000001000,
    },
    liens: [
      { id: 3, nom: 'Pluie douce', url: 'https://exemple.org/pluie', ajoute: 1790000000500 },
    ],
    emotionsCoches: { jour: '2026-12-28', coches: { anxiete: ['e1'] } },
    derniereSauvegarde: 1790000002000,
    nextCriseId: 10,
    nextLienId: 4,
  };
}

async function audioToBuffer(audio) {
  if (!audio) return Buffer.alloc(0);
  if (typeof audio.arrayBuffer === 'function') {
    return Buffer.from(await audio.arrayBuffer());
  }
  return Buffer.from(audio);
}

test('Détection cible OmniEnv et helpers environnement', () => {
  const desktopScope = { omniDesktop: { isDesktop: true }, location: { protocol: 'omni:' } };
  const capScope = { Capacitor: { isNativePlatform: () => true }, location: { protocol: 'capacitor:' } };
  const webScope = { location: { protocol: 'https:' } };

  assert.equal(OmniEnv.estDesktop(desktopScope), true);
  assert.equal(OmniEnv.estCapacitorNatif(desktopScope), false);
  assert.equal(OmniEnv.estEnvironnementNatif(desktopScope), true);

  assert.equal(OmniEnv.estDesktop(capScope), false);
  assert.equal(OmniEnv.estCapacitorNatif(capScope), true);
  assert.equal(OmniEnv.estEnvironnementNatif(capScope), true);

  assert.equal(OmniEnv.estEnvironnementNatif(webScope), false);

  assert.equal(
    OmniEnv.detecterCibleStockage({
      desktopBridge: { isDesktop: true, storage: {} },
      capacitor: null,
      indexedDB: {},
    }),
    'desktop-file',
  );
  assert.equal(
    OmniEnv.detecterCibleStockage({
      desktopBridge: null,
      capacitor: { isNativePlatform: () => true, Plugins: { Filesystem: {} } },
      indexedDB: {},
    }),
    'capacitor-native',
  );
  assert.equal(
    OmniEnv.detecterCibleStockage({ desktopBridge: null, capacitor: null, indexedDB: {} }),
    'indexeddb',
  );
  assert.equal(
    OmniEnv.detecterCibleStockage({ desktopBridge: null, capacitor: null, indexedDB: null, webStorage: null }),
    'memoire',
  );

  assert.equal(OmniEnv.infosStockageCible('desktop-file').natifIsole, true);
  assert.equal(OmniEnv.infosStockageCible('capacitor-native').natifIsole, true);
  assert.equal(OmniEnv.infosStockageCible('indexeddb').natifIsole, false);
});

test('Capacitor Filesystem + Preferences : état atomique, quota dépassé et voix Base64 par blocs (1,2 Mo)', async () => {
  const { Capacitor, files, prefs } = creerMocksCapacitor();
  const prev = RefugeStockage.obtenirGestionnaire();
  try {
    const gestionnaire = OmniEnv.creerGestionnaireStockage({
      capacitor: Capacitor,
      desktopBridge: null,
      indexedDB: null,
      webStorage: null,
    });
    assert.equal(gestionnaire.obtenirCible(), 'capacitor-native');
    RefugeStockage.definirGestionnaire(gestionnaire);

    // Magasin vide sans legacy : retourne null sans écrire
    const vide = await RefugeStockage.hydrater();
    assert.equal(vide.donnees, null);
    assert.equal(files.size, 0);

    const exemple = creerDonneesExemple('Alex');
    assert.equal(await RefugeStockage.sauvegarderTout(exemple), true);
    await RefugeStockage.attendreEcritures();

    assert.equal([...files.keys()].some((k) => k.endsWith('.tmp')), false, 'Aucun fichier .tmp résiduel attendu');
    assert.ok(files.has('refuge-data/refuge-store.json'));
    assert.ok(prefs.has('refuge_data'));

    // Note vocale volumineuse (1,2 Mo) : doit encoder/décoder Base64 par blocs sans débordement de pile
    const payloadSize = Math.floor(1.2 * 1024 * 1024);
    const bigBytes = Buffer.alloc(payloadSize);
    for (let i = 0; i < payloadSize; i += 1) bigBytes[i] = (i * 31) & 0xff;
    const note = {
      audio: new Blob([bigBytes], { type: 'audio/webm' }),
      type: 'audio/webm',
      duree: 185,
      ts: 1790000005000,
    };
    await RefugeStockage.voixEcrire(9, note);
    await RefugeStockage.attendreEcritures();

    assert.equal([...files.keys()].some((k) => k.endsWith('.tmp')), false);
    assert.ok(files.has('refuge-data/voix/9.json'));

    const relue = await RefugeStockage.voixLire(9);
    assert.ok(relue);
    assert.equal(relue.duree, 185);
    assert.equal(relue.type, 'audio/webm');
    const relueBuf = await audioToBuffer(relue.audio);
    assert.equal(relueBuf.equals(bigBytes), true, 'Les octets audio 1,2 Mo doivent être restitués à l’identique');

    const durees = await RefugeStockage.voixDurees();
    assert.equal(durees.get(9), 185);

    await RefugeStockage.voixSupprimer(9);
    await RefugeStockage.attendreEcritures();
    assert.equal(await RefugeStockage.voixLire(9), null);
    assert.equal(files.has('refuge-data/voix/9.json'), false);

    // Réouverture à froid
    const reopened = OmniEnv.creerGestionnaireStockage({
      capacitor: Capacitor,
      desktopBridge: null,
      indexedDB: null,
      webStorage: null,
    });
    const res = await reopened.hydrater();
    assert.equal(res.donnees.reglages.nom, 'Alex');
    assert.equal(res.donnees.reglages.bouclierAuDemarrage, true);
    assert.equal(res.donnees.crises.length, 2);
    assert.equal(res.donnees.nextCriseId, 10);
    assert.equal(res.donnees.nextLienId, 4);

    // Résistance quand Preferences dépasse le quota Android
    const { Capacitor: CapQuota, files: filesQuota } = creerMocksCapacitor({ failPrefsSet: true });
    const gQuota = OmniEnv.creerGestionnaireStockage({
      capacitor: CapQuota,
      desktopBridge: null,
      indexedDB: null,
      webStorage: null,
    });
    await gQuota.sauvegarderDonnees(exemple);
    await gQuota.attendreEcritures();
    assert.ok(filesQuota.has('refuge-data/refuge-store.json'));
  } finally {
    RefugeStockage.definirGestionnaire(prev);
  }
});

test('File runQueued + attendreEcritures() : sérialisation et zéro unhandledRejection après échec', async () => {
  let failWrite = true;
  const files = new Map();
  const capSwitch = {
    isNativePlatform: () => true,
    Plugins: {
      Preferences: { async get() { return { value: null }; }, async set() {} },
      Filesystem: {
        async mkdir() {},
        async writeFile({ path: p, data }) {
          if (failWrite) throw new Error('Simulated write failure');
          files.set(p, String(data));
          return { uri: `file://${p}` };
        },
        async readFile({ path: p }) {
          if (!files.has(p)) throw new Error('ENOENT');
          return { data: files.get(p) };
        },
        async rename({ from, to }) {
          files.set(to, files.get(from));
          files.delete(from);
        },
        async deleteFile({ path: p }) { files.delete(p); },
      },
    },
  };

  const g = OmniEnv.creerGestionnaireStockage({
    capacitor: capSwitch,
    desktopBridge: null,
    indexedDB: null,
    webStorage: null,
  });
  await g.hydrater();

  const unhandled = [];
  const onUnhandled = (err) => unhandled.push(err?.message || String(err));
  process.on('unhandledRejection', onUnhandled);
  try {
    await assert.rejects(
      () => g.sauvegarderDonnees(creerDonneesExemple('Échec 1')),
      /Simulated write failure/,
    );
    await new Promise((r) => setTimeout(r, 20));
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
  assert.equal(unhandled.length, 0, `unhandledRejection inattendue : ${unhandled.join('; ')}`);

  failWrite = false;
  await Promise.all([
    g.sauvegarderDonnees(creerDonneesExemple('Premier')),
    g.sauvegarderDonnees(creerDonneesExemple('Deuxième')),
    g.sauvegarderDonnees(creerDonneesExemple('Final')),
  ]);
  await g.attendreEcritures();

  const relit = await g.hydrater();
  assert.equal(relit.donnees.reglages.nom, 'Final');
});

test('Migration non destructive depuis localStorage refuge.* et indexedDB "refuge" v3 avec préservation des id', async () => {
  const legacy = creerDonneesExemple('Noé');
  const webStorage = creerMockWebStorage({
    'refuge.reglages': JSON.stringify(legacy.reglages),
    'refuge.emotionsCoches': JSON.stringify(legacy.emotionsCoches),
    'refuge.derniereSauvegarde': String(legacy.derniereSauvegarde),
  });

  const voixBytes = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const legacyIdb = creerMockLegacyIdb({
    exists: true,
    storesData: {
      crises: [
        [4, legacy.crises[0]],
        [9, legacy.crises[1]],
      ],
      protocole: [
        ['moi', legacy.protocole],
      ],
      liens: [
        [3, legacy.liens[0]],
      ],
      notesVocales: [
        [9, { audio: new Blob([voixBytes], { type: 'audio/ogg' }), type: 'audio/ogg', duree: 42, ts: 1790000004000 }],
      ],
    },
  });

  const { Capacitor } = creerMocksCapacitor();
  const prev = RefugeStockage.obtenirGestionnaire();
  try {
    // 1. Magasin natif vide -> migre sans rien supprimer et préserve id / nextCriseId / nextLienId + notesVocales
    const g1 = OmniEnv.creerGestionnaireStockage({
      capacitor: Capacitor,
      desktopBridge: null,
      indexedDB: null,
      legacyIndexedDB: legacyIdb,
      webStorage,
    });
    RefugeStockage.definirGestionnaire(g1);

    const h1 = await RefugeStockage.hydrater();
    assert.equal(h1.modifie, true);
    assert.equal(h1.donnees.reglages.nom, 'Noé');
    assert.deepEqual(h1.donnees.crises.map((c) => c.id), [4, 9]);
    assert.deepEqual(h1.donnees.liens.map((l) => l.id), [3]);
    assert.equal(h1.donnees.nextCriseId, 10);
    assert.equal(h1.donnees.nextLienId, 4);
    assert.equal(h1.donnees.protocole.contactNom, 'Noé');
    assert.equal(h1.donnees.emotionsCoches.jour, '2026-12-28');
    assert.equal(h1.donnees.derniereSauvegarde, 1790000002000);

    const voixMigree = await RefugeStockage.voixLire(9);
    assert.ok(voixMigree, 'La note vocale clé 9 doit être migrée en préservant son id');
    assert.equal(voixMigree.duree, 42);
    assert.equal((await audioToBuffer(voixMigree.audio)).equals(voixBytes), true);

    for (const k of ['refuge.reglages', 'refuge.emotionsCoches', 'refuge.derniereSauvegarde']) {
      assert.ok(webStorage.getItem(k), `${k} doit rester intact après migration`);
    }

    // 2. Magasin déjà peuplé -> ne doit jamais être écrasé par les données héritées
    await RefugeStockage.sauvegarderTout(creerDonneesExemple('Prioritaire'));
    await RefugeStockage.attendreEcritures();

    const g2 = OmniEnv.creerGestionnaireStockage({
      capacitor: Capacitor,
      desktopBridge: null,
      indexedDB: null,
      legacyIndexedDB: legacyIdb,
      webStorage,
    });
    const h2 = await g2.hydrater();
    assert.equal(h2.modifie, false);
    assert.equal(h2.donnees.reglages.nom, 'Prioritaire');
  } finally {
    RefugeStockage.definirGestionnaire(prev);
  }
});

test('Adaptateur desktop-file branché sur createDesktopStore réel + voix binaires et RefugeStockage', async () => {
  const { createDesktopStore } = require(path.join(ROOT, 'desktop', 'storage-store.js'));
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'refuge-backup-dt-'));
  const prev = RefugeStockage.obtenirGestionnaire();
  try {
    const store = createDesktopStore(path.join(tmpRoot, 'data'));
    const g = OmniEnv.creerGestionnaireStockage({
      desktopBridge: { isDesktop: true, storage: store },
      capacitor: null,
      indexedDB: null,
      webStorage: null,
    });
    assert.equal(g.obtenirCible(), 'desktop-file');
    RefugeStockage.definirGestionnaire(g);
    await RefugeStockage.hydrater();

    const exemple = creerDonneesExemple('Camille');
    assert.equal(await RefugeStockage.sauvegarderTout(exemple), true);
    await RefugeStockage.attendreEcritures();

    const audioBytes = Buffer.from([10, 20, 30, 40, 50]);
    await RefugeStockage.voixEcrire(4, {
      audio: new Blob([audioBytes], { type: 'audio/webm' }),
      type: 'audio/webm',
      duree: 18,
      ts: 1790000009000,
    });
    await RefugeStockage.attendreEcritures();

    assert.equal(RefugeStockage.infosCible().mode, 'desktop-file');
    assert.deepEqual(store.getThemeInitSync(), {
      palette: 'sauge',
      themeClair: false,
      echelle: 1.15,
      bouclierAuDemarrage: true,
    });

    const reopened = createDesktopStore(path.join(tmpRoot, 'data'));
    const relit = reopened.getData();
    assert.equal(relit.reglages.nom, 'Camille');
    assert.equal(relit.reglages.palette, 'sauge');
    assert.equal(relit.crises.length, 2);

    const voixRelue = await RefugeStockage.voixLire(4);
    assert.ok(voixRelue);
    assert.equal(voixRelue.duree, 18);
    assert.equal((await audioToBuffer(voixRelue.audio)).equals(audioBytes), true);
  } finally {
    RefugeStockage.definirGestionnaire(prev);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Validation stricte RefugeSauvegarde JSON v1/v2/v3, rejet pollution prototype, 20 Mo et neutralisation XSS', () => {
  // v1 (sans monte ni emotions)
  const v1 = {
    reglages: { nom: 'Alex', palette: 'lavande', themeClair: true, echelle: 1 },
    crises: [{ ts: 1790000000000, duree: 12, intensite: 3, declencheurs: ['Bruit'], note: 'Calme après' }],
    protocole: { coches: ['contact-pas-toucher'], libres: { contact: 'Merci' }, contactNom: 'Sam', contactTel: '0600000000', fond: 'sombre' },
    liens: [{ nom: 'Pluie', url: 'https://exemple.org/pluie' }, { nom: 'Rejeté http', url: 'http://exemple.org/non' }],
  };
  const resV1 = RefugeSauvegarde.verifierTexte(JSON.stringify(v1));
  assert.equal(resV1.ok, true, resV1.message);
  assert.equal(resV1.donnees.crises.length, 1);
  assert.equal(resV1.donnees.liens.length, 1);
  assert.equal(resV1.donnees.liens[0].url, 'https://exemple.org/pluie');
  assert.equal(resV1.donnees.protocole.monte, null);
  assert.equal(resV1.donnees.protocole.emotions, null);

  // v2 (avec monte, sans emotions)
  const v2 = {
    app: 'refuge',
    version: 2,
    protocole: {
      coches: ['parole-jentends'],
      libres: {},
      fond: 'clair',
      monte: { coches: ['monte-tension'], libres: { signes: 'Mains crispées' } },
    },
  };
  const resV2 = RefugeSauvegarde.verifierTexte(JSON.stringify(v2));
  assert.equal(resV2.ok, true, resV2.message);
  assert.equal(resV2.donnees.protocole.fond, 'clair');
  assert.deepEqual(resV2.donnees.protocole.monte.coches, ['monte-tension']);

  // v3 + tentative XSS sur id contacts et émotions
  const v3 = {
    app: 'refuge',
    version: 3,
    versionApplication: '2.3.0',
    exporte: '2026-12-28T10:00:00.000Z',
    reglages: {
      palette: 'sauge',
      themeClair: false,
      echelle: 1.15,
      contacts: [
        {
          id: 'c_xss" onclick="window.__xss=1',
          nom: 'Sam',
          tel: '0612345678',
          messages: [{ id: 'm_xss" onmouseover="window.__xss=2', texte: 'Coucou' }],
        },
      ],
    },
    protocole: {
      coches: [],
      libres: {},
      emotions: [
        {
          id: 'em_xss" onerror="1',
          nom: 'Anxiété',
          smiley: '😰',
          etapes: [{ id: 'et_xss" onload="1', texte: 'Boire de l’eau' }],
        },
      ],
    },
  };
  const resV3 = RefugeSauvegarde.verifierTexte(JSON.stringify(v3));
  assert.equal(resV3.ok, true, resV3.message);
  const c0 = resV3.donnees.reglages.contacts[0];
  assert.match(c0.id, /^[A-Za-z0-9_-]{1,64}$/);
  assert.equal(c0.id.includes('"'), false);
  assert.match(c0.messages[0].id, /^[A-Za-z0-9_-]{1,64}$/);
  const e0 = resV3.donnees.protocole.emotions[0];
  assert.match(e0.id, /^[A-Za-z0-9_-]{1,64}$/);
  assert.match(e0.etapes[0].id, /^[A-Za-z0-9_-]{1,64}$/);

  const invalides = [
    '',
    '\uFEFF   ',
    '{json-casse',
    '[]',
    JSON.stringify({ app: 'cap', version: 3, reglages: {} }),
    JSON.stringify({ app: 'refuge', version: 0, reglages: {} }),
    JSON.stringify({ app: 'refuge', version: 99, reglages: {} }),
    JSON.stringify({ app: 'refuge', version: 3 }),
    JSON.stringify({ app: 'refuge', version: 3, champInconnu: 1, reglages: {} }),
    '{"__proto__":{"pollue":true},"app":"refuge","version":3,"reglages":{}}',
    '{"app":"refuge","version":3,"reglages":{},"constructor":{"pollue":true}}',
    '{"app":"refuge","version":3,"reglages":{},"prototype":{"pollue":true}}',
  ];
  for (const texte of invalides) {
    assert.equal(RefugeSauvegarde.verifierTexte(texte).ok, false, `Devrait rejeter : ${texte.slice(0, 90)}`);
  }

  // Plafond 20 Mo UTF-8
  const tropGros = 'a'.repeat(20 * 1024 * 1024 + 1);
  assert.equal(RefugeSauvegarde.verifierTexte(tropGros).ok, false);
});
