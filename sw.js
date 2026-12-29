/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* Service Worker de Refuge.
   Rôle : rendre l'application utilisable SANS connexion internet en mode
   Web / PWA (désactivé automatiquement dans les applications natives PC
   et Android). En crise, on ne peut pas dépendre du réseau : tout est
   mis en cache la première fois, puis servi localement sur l'appareil.

   Le nom du cache combine CACHE_NAME (« refuge-cache-33 ») et l'empreinte
   SHA-256 des fichiers listés dans COQUILLE : toute modification d'un
   fichier produit un nouveau cache. */

const PREFIXE_CACHE = 'refuge-cache-';
const CACHE_NAME = 'refuge-cache-33';
let CACHE = null;

/* La liste exacte des fichiers indispensables au fonctionnement hors-ligne.
   Exclut assets/store-*, desktop/, android/, tests/, scripts/, www/. */
const COQUILLE = [
  './',
  './index.html',
  './theme-init.js',
  './styles.css',
  './version.js',
  './environnement.js',
  './stockage.js',
  './sauvegarde.js',
  './app.js',
  './manifest.webmanifest',
  './oxanium.woff2',
  './literata.woff2',
  './jetbrains-mono.woff2',
  './POLICES-OFL.txt',
  './LICENSE',
  './icon-192.png',
  './icon-512.png',
  './maskable-192.png',
  './maskable-512.png',
  './apple-touch-icon.png'
];

/* NOUVELLE VERSION : JAMAIS SANS L'ACCORD DE LA PERSONNE
   Chaque version a sa copie (« refuge-cache-<sha256> »). La copie EN SERVICE est
   notée à part, dans le petit cache « refuge-choix » : c'est elle qui sert les
   fichiers, et elle ne change qu'après un appui sur « Mettre à jour ».
   L'environnement Web peut activer une nouvelle version de ce fichier sans
   rien demander (quand Refuge est complètement fermée puis rouverte) : même
   alors, l'ancienne copie reste affichée, et la page propose « Mettre à jour ».
   ⚠️ Les messages « etat », « activer » et « recharger » échangés avec la
   page ne doivent jamais changer de nom : une ancienne page doit toujours
   pouvoir parler à un service worker plus récent. */
const CHOIX = 'refuge-choix';
const CLE_CHOIX = './__version-en-service__';
const CLE_INSTALLEE = './__version-installee__';

/* Empreinte SHA-256 (16 premiers caractères hex) du contenu de la coquille. */
async function empreinteCoquille() {
  const morceaux = [];
  for (const f of COQUILLE) {
    const reponse = await fetch(new Request(f, { cache: 'reload' }));
    if (!reponse.ok) throw new Error('Fichier manquant pour le cache : ' + f);
    morceaux.push(new Uint8Array(await reponse.arrayBuffer()));
  }
  const total = morceaux.reduce((n, m) => n + m.byteLength, 0);
  const buf = new Uint8Array(total);
  let decalage = 0;
  for (const m of morceaux) {
    buf.set(m, decalage);
    decalage += m.byteLength;
  }
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

/* Le nom de la copie en service (ou null si rien n'est encore noté). */
async function versionEnService() {
  const r = await (await caches.open(CHOIX)).match(CLE_CHOIX);
  return r ? r.text() : null;
}

async function choisirVersion(nom) {
  await (await caches.open(CHOIX)).put(CLE_CHOIX, new Response(nom));
}

async function versionInstallee() {
  const r = await (await caches.open(CHOIX)).match(CLE_INSTALLEE);
  return r ? r.text() : null;
}

async function noterVersionInstallee(nom) {
  await (await caches.open(CHOIX)).put(CLE_INSTALLEE, new Response(nom));
}

async function cacheCourant() {
  if (CACHE) return CACHE;
  const installee = await versionInstallee();
  if (installee && (await caches.has(installee))) {
    CACHE = installee;
    return CACHE;
  }
  const cles = await caches.keys();
  CACHE = cles.find((c) => c.startsWith(PREFIXE_CACHE)) || CACHE_NAME;
  return CACHE;
}

/* Supprime NOS copies, sauf celles à garder. Toutes les applications de
   ferrusdantioch.github.io partagent la même liste de caches : on ne touche
   qu'aux noms qui commencent par « refuge-cache- » (ou l'ancien préfixe « refuge-v »). */
async function menage(aGarder) {
  for (const k of await caches.keys()) {
    if ((k.startsWith(PREFIXE_CACHE) || k.startsWith('refuge-v')) && !aGarder.includes(k)) {
      await caches.delete(k);
    }
  }
}

/* 1. Installation : on calcule l'empreinte et on range tout dans la copie
      de cette version. { cache: 'reload' } oblige à reprendre chaque fichier
      sans passer par le cache HTTP intermédiaire.
      Volontairement, PAS de self.skipWaiting() ici (voir l'étape 3). */
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    try {
      CACHE = CACHE_NAME + '-' + await empreinteCoquille();
    } catch (err) {
      CACHE = CACHE_NAME;
    }
    const cache = await caches.open(CACHE);
    await cache.addAll(COQUILLE.map((f) => new Request(f, { cache: 'reload' })));
    await noterVersionInstallee(CACHE);
  })());
});

/* 2. Activation. Si aucune copie n'est encore notée « en service » (toute
      première installation, ou arrivée depuis une version d'avant ce
      système), celle-ci entre en service. Sinon, la copie en service ne
      change pas. On garde la copie en service et celle de cette version. */
let actif = false;

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const courant = await cacheCourant();
    let enService = await versionEnService();
    if (!enService || !(await caches.has(enService))) {
      enService = courant;
      await choisirVersion(courant);
    }
    await menage([enService, courant]);
    actif = true;
    await self.clients.claim();
  })());
});

/* 3. Messages de la page.
      « etat » : une nouvelle version attend-elle l'accord de la personne ?
      « activer » : la personne a touché « Mettre à jour » dans les Réglages. Cette
      version entre en service. Si ce service worker attendait encore, il
      prend le relais (la page le remarque, « controllerchange », et se
      recharge) ; s'il était déjà actif, il demande aux pages de se recharger. */
self.addEventListener('message', (e) => {
  const type = e.data && e.data.type;
  if (type === 'etat' && e.ports[0]) {
    e.waitUntil((async () => {
      const courant = await cacheCourant();
      const v = await versionEnService();
      e.ports[0].postMessage({ nouvelleVersion: v !== null && v !== courant });
    })());
  }
  if (type === 'activer') {
    e.waitUntil((async () => {
      const courant = await cacheCourant();
      await choisirVersion(courant);
      const dejaActif = actif || Boolean(self.serviceWorker && self.serviceWorker.state === 'activated');
      if (!dejaActif) {
        await self.skipWaiting();
        return;
      }
      await menage([courant]);
      for (const page of await self.clients.matchAll({ type: 'window' })) {
        page.postMessage({ type: 'recharger' });
      }
    })());
  }
});

/* 4. Interception des requêtes : on sert la copie EN SERVICE (instantané,
      hors-ligne). Un fichier qui y manque est cherché dans la copie de cette
      version, puis sur internet (et gardé dans la copie en service).
      On ne remplace JAMAIS en arrière-plan un fichier déjà rangé : sinon
      l'application changerait en douce, sans passer par « Mettre à jour ».
      ignoreSearch : les raccourcis de l'icône ouvrent « index.html?mode=bouclier »
      ou « ?vue=respiration ». Sans cette option, ces adresses ne correspondaient
      à rien dans le cache, et le raccourci « Bouclier » échouait hors-ligne. */
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    const courant = await cacheCourant();
    const enService = (await versionEnService()) || courant;
    const copie = await caches.open(enService);
    let rep = await copie.match(e.request, { ignoreSearch: true });
    if (!rep && enService !== courant) {
      rep = await (await caches.open(courant)).match(e.request, { ignoreSearch: true });
    }
    if (rep) return rep;
    try {
      rep = await fetch(e.request);
      if (rep && rep.status === 200 && rep.type === 'basic') {
        copie.put(e.request, rep.clone()).catch(() => {});
      }
      return rep;
    } catch (err) {
      if (e.request.mode === 'navigate') {
        const repli = (await copie.match('./index.html'))
          || (await (await caches.open(courant)).match('./index.html'));
        if (repli) return repli;
      }
      return new Response('Hors ligne', {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
