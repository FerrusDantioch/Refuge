/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   REFUGE — stockage.js
   Persistance locale multi-cibles via OmniEnv (fichiers atomiques PC,
   stockage privé Android, ou base locale dédiée).
   Aucun compte, aucun serveur : rien ne quitte l'appareil.
   ============================================================ */
(function (root, factory) {
  'use strict';
  let env;
  if (typeof module === 'object' && module.exports) {
    env = require('./environnement.js');
  } else {
    env = root.OmniEnv;
  }
  const api = factory(env);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.RefugeStockage = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (OmniEnv) {
  'use strict';

  const CLES = OmniEnv.CLES_HERITEES;
  const PALETTES = ['refuge', 'bleu', 'sauge', 'lavande', 'sable', 'peche', 'miel', 'rose'];
  const RYTHMES_IDS = ['coherence', 'apaisant', 'carre'];
  const ECHELLES = [0.9, 1, 1.15, 1.35];
  const MAX_CONTACTS = 20;
  const MAX_MESSAGES = 10;
  const MAX_EMOTIONS = 10;
  const MAX_ETAPES = 30;

  const MESSAGE_SMS_DEFAUT =
    "Je fais une crise d'autisme, je ne peux pas parler. J'ai besoin d'aide. " +
    'Peux-tu m\'appeler ou venir me rejoindre ?\n\n[Position]';

  const MESSAGE_CARTE_DEFAUT =
    "Je fais une crise d'autisme, je ne peux pas parler.\n\n" +
    "Merci de me laisser de l'espace, ou d'appeler [Contact] au [Numéro].";

  const MESSAGE_CARTE_SANS_CONTACT =
    "Je fais une crise d'autisme, je ne peux pas parler.\n\n" +
    "Merci de me laisser de l'espace.";

  const PHRASES_DEFAUT = [
    'Oui',
    'Non',
    "Attendez, s'il vous plaît",
    "J'ai besoin de sortir",
    'Il y a trop de bruit',
    "Je vais bien, laissez-moi du temps",
    'Merci'
  ].join('\n');

  const EMOTIONS_DEFAUT = [
    {
      id: 'anxiete', nom: 'Anxiété', smiley: '😟',
      etapes: [
        'Aller dans un endroit calme, dos au mur',
        'Respirer avec Refuge, quelques minutes',
        'Poser les pieds bien à plat et sentir le sol',
        'Nommer cinq choses que je vois autour de moi',
        "Prévenir quelqu'un de confiance"
      ]
    },
    {
      id: 'surcharge', nom: 'Surcharge', smiley: '😖',
      etapes: [
        "Mettre mon casque ou mes bouchons d'oreilles",
        'Mettre mes lunettes de soleil, ou fermer les yeux',
        "M'éloigner du bruit et de la foule",
        'Allumer le bouclier sensoriel',
        "Ne rien décider pour l'instant"
      ]
    },
    {
      id: 'colere', nom: 'Colère', smiley: '😠',
      etapes: [
        "M'éloigner de la situation, sans me justifier",
        'Serrer fort un coussin ou un objet dans les mains',
        "Boire un verre d'eau fraîche",
        'Marcher, bouger, me balancer',
        'Attendre avant de répondre à qui que ce soit'
      ]
    },
    {
      id: 'tristesse', nom: 'Tristesse', smiley: '😢',
      etapes: [
        "M'envelopper dans une couverture lourde",
        'Prendre mon objet réconfortant',
        "Regarder ou écouter quelque chose qui m'apaise",
        'Noter ce que je ressens dans le journal, si je veux',
        "Envoyer un message à quelqu'un de confiance"
      ]
    },
    {
      id: 'epuisement', nom: 'Épuisement', smiley: '😩',
      etapes: [
        "M'allonger au calme, dans la pénombre",
        'Annuler ce qui peut attendre',
        'Boire et manger quelque chose de simple',
        "Ne plus parler pour l'instant",
        'Me reposer sans écran'
      ]
    }
  ];

  function creerId(prefixe) {
    return String(prefixe || 'e') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function idPropre(id, prefixe) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : creerId(prefixe);
  }

  function couper(texte, n) {
    return Array.from(String(texte || '')).slice(0, n).join('');
  }

  function urlHttps(brut) {
    const texte = String(brut || '').trim();
    if (!texte) return null;
    try {
      const url = new URL(texte);
      return url.protocol === 'https:' ? url.href : null;
    } catch (e) {
      return null;
    }
  }

  function emotionsDefaut() {
    return EMOTIONS_DEFAUT.map((e) => ({
      id: e.id,
      nom: e.nom,
      smiley: e.smiley,
      etapes: e.etapes.map((texte, i) => ({ id: e.id + '-' + (i + 1), texte: texte }))
    }));
  }

  function monteVide() {
    return { coches: [], libres: {} };
  }

  function protocoleDefaut() {
    return {
      coches: [],
      libres: {},
      contactNom: '',
      contactTel: '',
      fond: 'sombre',
      monte: monteVide(),
      emotions: emotionsDefaut(),
      maj: null
    };
  }

  function reglagesDefaut() {
    return {
      nom: '',
      tel: '',
      messageSms: MESSAGE_SMS_DEFAUT,
      messageCarte: MESSAGE_CARTE_DEFAUT,
      themeClair: false,
      bouclierAuDemarrage: false,
      ecranAllume: false,
      echelle: 1,
      aideOuvreSms: true,
      aideActiveBouclier: false,
      aideJointPosition: false,
      rythme: 'coherence',
      dureeRespi: 3,
      palette: 'refuge',
      phrases: PHRASES_DEFAUT,
      declencheursPerso: '',
      contacts: []
    };
  }

  function etatDefaut() {
    return {
      version: 3,
      reglages: reglagesDefaut(),
      crises: [],
      protocole: protocoleDefaut(),
      liens: [],
      emotionsCoches: null,
      derniereSauvegarde: null,
      nextCriseId: 1,
      nextLienId: 1
    };
  }

  const nombreOuNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const texteOuVide = (v) => (typeof v === 'string' ? v : '');

  function nettoyerContacts(liste) {
    if (!Array.isArray(liste)) return null;
    const idsVus = new Set();
    const unique = (id, prefixe) => {
      let propre = idPropre(id, prefixe);
      while (idsVus.has(propre)) {
        propre = creerId(prefixe);
      }
      idsVus.add(propre);
      return propre;
    };
    return liste
      .filter((c) => c && typeof c === 'object' && !Array.isArray(c))
      .slice(0, MAX_CONTACTS)
      .map((c) => ({
        id: unique(c.id, 'c'),
        nom: typeof c.nom === 'string' ? couper(c.nom, 40) : '',
        tel: typeof c.tel === 'string' ? couper(c.tel, 30) : '',
        messages: (Array.isArray(c.messages) ? c.messages : [])
          .filter((m) => m && typeof m === 'object' && !Array.isArray(m) && typeof m.texte === 'string')
          .slice(0, MAX_MESSAGES)
          .map((m) => ({ id: unique(m.id, 'm'), texte: couper(m.texte, 500) }))
      }));
  }

  function nettoyerEmotions(liste) {
    if (!Array.isArray(liste)) return null;
    const idsVus = new Set();
    const unique = (id, prefixe) => {
      let propre = idPropre(id, prefixe);
      while (idsVus.has(propre)) {
        propre = creerId(prefixe);
      }
      idsVus.add(propre);
      return propre;
    };
    const propres = liste
      .filter((e) => e && typeof e === 'object' && !Array.isArray(e))
      .slice(0, MAX_EMOTIONS)
      .map((e, i) => {
        const defaut = EMOTIONS_DEFAUT[i % EMOTIONS_DEFAUT.length];
        const smiley = typeof e.smiley === 'string' ? couper(e.smiley.trim(), 8) : '';
        return {
          id: unique(e.id, 'em'),
          nom: typeof e.nom === 'string' ? couper(e.nom, 40) : '',
          smiley: smiley || defaut.smiley,
          etapes: (Array.isArray(e.etapes) ? e.etapes : [])
            .filter((x) => x && typeof x === 'object' && !Array.isArray(x) && typeof x.texte === 'string')
            .slice(0, MAX_ETAPES)
            .map((x) => ({ id: unique(x.id, 'et'), texte: couper(x.texte, 200) }))
        };
      });
    return propres.length ? propres : null;
  }

  function nettoyerLibres(obj) {
    const libres = {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return libres;
    Object.keys(obj).forEach((cle) => {
      if (cle === '__proto__' || cle === 'constructor' || cle === 'prototype') return;
      if (/^[A-Za-z0-9_-]{1,64}$/.test(cle) && typeof obj[cle] === 'string') {
        libres[cle] = obj[cle];
      }
    });
    return libres;
  }

  function nettoyerMonte(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
    return {
      coches: Array.isArray(m.coches) ? m.coches.filter((x) => typeof x === 'string' && x.length <= 128) : [],
      libres: nettoyerLibres(m.libres)
    };
  }

  function nettoyerProtocole(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    const majVal = nombreOuNull(p.maj);
    return {
      coches: Array.isArray(p.coches) ? p.coches.filter((x) => typeof x === 'string' && x.length <= 128) : [],
      libres: nettoyerLibres(p.libres),
      contactNom: texteOuVide(p.contactNom),
      contactTel: texteOuVide(p.contactTel),
      fond: p.fond === 'clair' ? 'clair' : 'sombre',
      monte: nettoyerMonte(p.monte),
      emotions: nettoyerEmotions(p.emotions),
      maj: majVal !== null && majVal > 0 ? majVal : null
    };
  }

  function nettoyerReglages(r) {
    const propre = {};
    if (!r || typeof r !== 'object' || Array.isArray(r)) return propre;
    const base = reglagesDefaut();
    Object.keys(base).forEach((cle) => {
      if (cle === 'contacts') return;
      if (typeof r[cle] === typeof base[cle]) propre[cle] = r[cle];
    });
    if ('rythme' in propre && !RYTHMES_IDS.includes(propre.rythme)) delete propre.rythme;
    if ('palette' in propre && !PALETTES.includes(propre.palette)) delete propre.palette;
    if ('echelle' in propre && !(Number.isFinite(propre.echelle) && propre.echelle >= 0.5 && propre.echelle <= 2)) {
      delete propre.echelle;
    }
    if ('dureeRespi' in propre && !(Number.isFinite(propre.dureeRespi) && propre.dureeRespi >= 0 && propre.dureeRespi <= 60)) {
      delete propre.dureeRespi;
    }
    if ('contacts' in r) {
      const contacts = nettoyerContacts(r.contacts);
      if (contacts) propre.contacts = contacts;
    }
    return propre;
  }

  function nettoyerCrise(c, garderId) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
    const ts = nombreOuNull(c.ts);
    if (ts === null) return null;
    const duree = nombreOuNull(c.duree);
    const intensite = nombreOuNull(c.intensite);
    const entree = {
      ts: ts,
      duree: duree !== null && duree > 0 ? duree : null,
      intensite: intensite !== null && intensite >= 1 && intensite <= 5 ? intensite : null,
      declencheurs: Array.isArray(c.declencheurs)
        ? c.declencheurs.filter((x) => typeof x === 'string')
        : [],
      note: texteOuVide(c.note)
    };
    if (garderId && Number.isInteger(c.id) && c.id > 0) {
      entree.id = c.id;
    }
    return entree;
  }

  function nettoyerLien(l, garderId) {
    if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
    const nom = texteOuVide(l.nom).trim();
    const url = urlHttps(l.url);
    if (!nom || !url) return null;
    const entree = {
      nom: nom,
      url: url,
      ajoute: nombreOuNull(l.ajoute) || Date.now()
    };
    if (garderId && Number.isInteger(l.id) && l.id > 0) {
      entree.id = l.id;
    }
    return entree;
  }

  function nettoyerEmotionsCoches(ec) {
    if (!ec || typeof ec !== 'object' || Array.isArray(ec)) return null;
    if (typeof ec.jour !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ec.jour)) return null;
    if (!ec.coches || typeof ec.coches !== 'object' || Array.isArray(ec.coches)) return null;
    const coches = {};
    Object.keys(ec.coches).forEach((k) => {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      if (/^[A-Za-z0-9_-]{1,64}$/.test(k) && Array.isArray(ec.coches[k])) {
        coches[k] = ec.coches[k].filter((x) => typeof x === 'string' && x.length <= 64);
      }
    });
    return { jour: ec.jour, coches: coches };
  }

  function nettoyerEtat(brut) {
    const base = etatDefaut();
    if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return base;

    base.reglages = Object.assign(reglagesDefaut(), nettoyerReglages(brut.reglages));
    base.reglages.contacts = Array.isArray(base.reglages.contacts) ? base.reglages.contacts : [];

    const crisesPropres = Array.isArray(brut.crises)
      ? brut.crises.map((c) => nettoyerCrise(c, true)).filter(Boolean)
      : [];
    let maxCriseId = 0;
    const idsCrisesVus = new Set();
    crisesPropres.forEach((c) => {
      if (Number.isInteger(c.id) && c.id > maxCriseId) maxCriseId = c.id;
    });
    let nextCriseId = Number.isInteger(brut.nextCriseId) && brut.nextCriseId > maxCriseId
      ? brut.nextCriseId
      : maxCriseId + 1;
    base.crises = crisesPropres.map((c) => {
      if (!Number.isInteger(c.id) || c.id < 1 || idsCrisesVus.has(c.id)) {
        c.id = nextCriseId;
        nextCriseId += 1;
      }
      idsCrisesVus.add(c.id);
      return c;
    });
    base.nextCriseId = Math.max(nextCriseId, maxCriseId + 1, 1);

    const p = nettoyerProtocole(brut.protocole);
    if (p) {
      base.protocole = {
        coches: p.coches,
        libres: p.libres,
        contactNom: p.contactNom,
        contactTel: p.contactTel,
        fond: p.fond,
        monte: p.monte || monteVide(),
        emotions: p.emotions || emotionsDefaut(),
        maj: p.maj
      };
    }

    const liensPropres = Array.isArray(brut.liens)
      ? brut.liens.map((l) => nettoyerLien(l, true)).filter(Boolean)
      : [];
    let maxLienId = 0;
    const idsLiensVus = new Set();
    liensPropres.forEach((l) => {
      if (Number.isInteger(l.id) && l.id > maxLienId) maxLienId = l.id;
    });
    let nextLienId = Number.isInteger(brut.nextLienId) && brut.nextLienId > maxLienId
      ? brut.nextLienId
      : maxLienId + 1;
    base.liens = liensPropres.map((l) => {
      if (!Number.isInteger(l.id) || l.id < 1 || idsLiensVus.has(l.id)) {
        l.id = nextLienId;
        nextLienId += 1;
      }
      idsLiensVus.add(l.id);
      return l;
    });
    base.nextLienId = Math.max(nextLienId, maxLienId + 1, 1);

    base.emotionsCoches = nettoyerEmotionsCoches(brut.emotionsCoches);

    const ts = Number(brut.derniereSauvegarde);
    base.derniereSauvegarde = Number.isFinite(ts) && ts > 0 ? ts : null;

    return base;
  }

  /* ---------- Persistance unifiée via OmniEnv ---------- */

  let gestionnaire = OmniEnv.creerGestionnaireStockage();
  let etatCourant = etatDefaut();

  function copier(valeur) {
    return JSON.parse(JSON.stringify(valeur));
  }

  function definirGestionnaire(nouveau) {
    if (nouveau && typeof nouveau.sauvegarderDonnees === 'function' && typeof nouveau.hydrater === 'function') {
      gestionnaire = nouveau;
      etatCourant = etatDefaut();
    }
  }

  function obtenirGestionnaire() {
    return gestionnaire;
  }

  async function hydrater() {
    const res = await gestionnaire.hydrater();
    etatCourant = nettoyerEtat(res ? res.donnees : null);
    return {
      cible: res ? res.cible : gestionnaire.obtenirCible(),
      modifie: Boolean(res && res.modifie),
      donnees: res && res.donnees ? copier(etatCourant) : null
    };
  }

  function initialiser() {
    return hydrater();
  }

  function attendreEcritures() {
    return gestionnaire.attendreEcritures();
  }

  function infosCible() {
    return gestionnaire.infosCible();
  }

  function chargerTout() {
    return copier(etatCourant);
  }

  function chargerReglages() {
    return copier(etatCourant.reglages);
  }

  function chargerCrises() {
    return copier(etatCourant.crises);
  }

  async function lireCrises() {
    if (typeof gestionnaire.lireDonnees === 'function') {
      const lu = await gestionnaire.lireDonnees();
      if (lu && Array.isArray(lu.crises)) {
        return copier(nettoyerEtat(lu).crises);
      }
    }
    return copier(etatCourant.crises);
  }

  function chargerProtocole() {
    return copier(etatCourant.protocole);
  }

  function chargerLiens() {
    return copier(etatCourant.liens);
  }

  async function lireLiens() {
    if (typeof gestionnaire.lireDonnees === 'function') {
      const lu = await gestionnaire.lireDonnees();
      if (lu && Array.isArray(lu.liens)) {
        return copier(nettoyerEtat(lu).liens);
      }
    }
    return copier(etatCourant.liens);
  }

  function chargerEmotionsCoches() {
    return etatCourant.emotionsCoches ? copier(etatCourant.emotionsCoches) : null;
  }

  function chargerDerniereSauvegarde() {
    return etatCourant.derniereSauvegarde;
  }

  async function persisterStrict(mutateur) {
    const snapshot = copier(etatCourant);
    let resultat;
    try {
      resultat = mutateur();
      const ok = await gestionnaire.sauvegarderDonnees(copier(etatCourant));
      if (ok === false) {
        throw new Error('Enregistrement local refusé.');
      }
      return resultat;
    } catch (e) {
      etatCourant = snapshot;
      throw e;
    }
  }

  async function persisterSouple(mutateur) {
    try {
      await persisterStrict(mutateur);
      return true;
    } catch (e) {
      return false;
    }
  }

  function sauvegarderTout(partiel) {
    return persisterSouple(() => {
      if (partiel && typeof partiel === 'object') {
        const fusion = Object.assign({}, etatCourant, partiel);
        etatCourant = nettoyerEtat(fusion);
      }
    });
  }

  function sauverReglages(reglages) {
    return persisterSouple(() => {
      const fusion = Object.assign({}, etatCourant, {
        reglages: reglages && typeof reglages === 'object' ? reglages : {}
      });
      etatCourant = nettoyerEtat(fusion);
    });
  }

  function sauverEmotionsCoches(emotionsCoches) {
    return persisterSouple(() => {
      const fusion = Object.assign({}, etatCourant, {
        emotionsCoches: emotionsCoches || null
      });
      etatCourant = nettoyerEtat(fusion);
    });
  }

  function sauverDerniereSauvegarde(ts) {
    const val = Number(ts);
    return persisterSouple(() => {
      const fusion = Object.assign({}, etatCourant, {
        derniereSauvegarde: Number.isFinite(val) && val > 0 ? val : null
      });
      etatCourant = nettoyerEtat(fusion);
    });
  }

  function ecrireProtocole(val) {
    return persisterStrict(() => {
      const fusion = Object.assign({}, etatCourant, {
        protocole: val && typeof val === 'object' ? val : protocoleDefaut()
      });
      etatCourant = nettoyerEtat(fusion);
      return copier(etatCourant.protocole);
    });
  }

  function ajouterCrise(entree) {
    return persisterStrict(() => {
      const propre = nettoyerCrise(entree, true);
      if (!propre) throw new Error('Entrée de journal invalide.');
      const id = (Number.isInteger(propre.id) && propre.id > 0 && !etatCourant.crises.some((c) => c.id === propre.id))
        ? propre.id
        : etatCourant.nextCriseId;
      propre.id = id;
      const nextId = Math.max(etatCourant.nextCriseId, id + 1);
      const fusion = Object.assign({}, etatCourant, {
        crises: etatCourant.crises.concat(propre),
        nextCriseId: nextId
      });
      etatCourant = nettoyerEtat(fusion);
      return id;
    });
  }

  function modifierCrise(entree) {
    return persisterStrict(() => {
      const propre = nettoyerCrise(entree, true);
      if (!propre || !Number.isInteger(propre.id) || propre.id < 1) {
        throw new Error('Identifiant de crise invalide.');
      }
      const index = etatCourant.crises.findIndex((c) => c.id === propre.id);
      const crises = etatCourant.crises.slice();
      if (index >= 0) crises[index] = propre;
      else crises.push(propre);
      const fusion = Object.assign({}, etatCourant, {
        crises: crises,
        nextCriseId: Math.max(etatCourant.nextCriseId, propre.id + 1)
      });
      etatCourant = nettoyerEtat(fusion);
      return propre.id;
    });
  }

  async function supprimerCrise(id) {
    const idNum = Number(id);
    if (!Number.isInteger(idNum) || idNum < 1) {
      throw new Error('Identifiant de crise invalide.');
    }
    await persisterStrict(() => {
      const fusion = Object.assign({}, etatCourant, {
        crises: etatCourant.crises.filter((c) => c.id !== idNum)
      });
      etatCourant = nettoyerEtat(fusion);
    });
    if (typeof gestionnaire.voixSupprimer === 'function') {
      try {
        await gestionnaire.voixSupprimer(idNum);
      } catch (e) { /* la crise est supprimée : on ignore l'échec de nettoyage audio */ }
    }
    return true;
  }

  function ajouterLien(lien) {
    return persisterStrict(() => {
      const propre = nettoyerLien(lien, true);
      if (!propre) throw new Error('Lien apaisant invalide.');
      const id = (Number.isInteger(propre.id) && propre.id > 0 && !etatCourant.liens.some((l) => l.id === propre.id))
        ? propre.id
        : etatCourant.nextLienId;
      propre.id = id;
      const nextId = Math.max(etatCourant.nextLienId, id + 1);
      const fusion = Object.assign({}, etatCourant, {
        liens: etatCourant.liens.concat(propre),
        nextLienId: nextId
      });
      etatCourant = nettoyerEtat(fusion);
      return id;
    });
  }

  function supprimerLien(id) {
    const idNum = Number(id);
    if (!Number.isInteger(idNum) || idNum < 1) {
      return Promise.reject(new Error('Identifiant de lien invalide.'));
    }
    return persisterStrict(() => {
      const fusion = Object.assign({}, etatCourant, {
        liens: etatCourant.liens.filter((l) => l.id !== idNum)
      });
      etatCourant = nettoyerEtat(fusion);
      return true;
    });
  }

  function restaurerEtat(nouvelEtat) {
    return persisterStrict(() => {
      etatCourant = nettoyerEtat(nouvelEtat);
      return copier(etatCourant);
    });
  }

  function voixLire(id) {
    if (typeof gestionnaire.voixLire !== 'function') return Promise.resolve(null);
    return gestionnaire.voixLire(id);
  }

  function voixEcrire(id, note) {
    if (typeof gestionnaire.voixEcrire !== 'function') {
      return Promise.reject(new Error('Enregistrement vocal indisponible.'));
    }
    return gestionnaire.voixEcrire(id, note);
  }

  function voixSupprimer(id) {
    if (typeof gestionnaire.voixSupprimer !== 'function') return Promise.resolve(true);
    return gestionnaire.voixSupprimer(id);
  }

  function voixDurees() {
    if (typeof gestionnaire.voixDurees !== 'function') return Promise.resolve(new Map());
    return gestionnaire.voixDurees();
  }

  return {
    CLES: CLES,
    PALETTES: PALETTES,
    RYTHMES_IDS: RYTHMES_IDS,
    ECHELLES: ECHELLES,
    MAX_CONTACTS: MAX_CONTACTS,
    MAX_MESSAGES: MAX_MESSAGES,
    MAX_EMOTIONS: MAX_EMOTIONS,
    MAX_ETAPES: MAX_ETAPES,
    MESSAGE_SMS_DEFAUT: MESSAGE_SMS_DEFAUT,
    MESSAGE_CARTE_DEFAUT: MESSAGE_CARTE_DEFAUT,
    MESSAGE_CARTE_SANS_CONTACT: MESSAGE_CARTE_SANS_CONTACT,
    PHRASES_DEFAUT: PHRASES_DEFAUT,
    EMOTIONS_DEFAUT: EMOTIONS_DEFAUT,
    creerId: creerId,
    idPropre: idPropre,
    couper: couper,
    urlHttps: urlHttps,
    emotionsDefaut: emotionsDefaut,
    monteVide: monteVide,
    protocoleDefaut: protocoleDefaut,
    reglagesDefaut: reglagesDefaut,
    etatDefaut: etatDefaut,
    nettoyerContacts: nettoyerContacts,
    nettoyerEmotions: nettoyerEmotions,
    nettoyerMonte: nettoyerMonte,
    nettoyerProtocole: nettoyerProtocole,
    nettoyerReglages: nettoyerReglages,
    nettoyerCrise: nettoyerCrise,
    nettoyerLien: nettoyerLien,
    nettoyerEmotionsCoches: nettoyerEmotionsCoches,
    nettoyerEtat: nettoyerEtat,
    definirGestionnaire: definirGestionnaire,
    obtenirGestionnaire: obtenirGestionnaire,
    initialiser: initialiser,
    hydrater: hydrater,
    attendreEcritures: attendreEcritures,
    infosCible: infosCible,
    chargerTout: chargerTout,
    chargerReglages: chargerReglages,
    chargerCrises: chargerCrises,
    lireCrises: lireCrises,
    chargerProtocole: chargerProtocole,
    chargerLiens: chargerLiens,
    lireLiens: lireLiens,
    chargerEmotionsCoches: chargerEmotionsCoches,
    chargerDerniereSauvegarde: chargerDerniereSauvegarde,
    sauvegarderTout: sauvegarderTout,
    sauverReglages: sauverReglages,
    sauverEmotionsCoches: sauverEmotionsCoches,
    sauverDerniereSauvegarde: sauverDerniereSauvegarde,
    ecrireProtocole: ecrireProtocole,
    ajouterCrise: ajouterCrise,
    modifierCrise: modifierCrise,
    supprimerCrise: supprimerCrise,
    ajouterLien: ajouterLien,
    supprimerLien: supprimerLien,
    restaurerEtat: restaurerEtat,
    voixLire: voixLire,
    voixEcrire: voixEcrire,
    voixSupprimer: voixSupprimer,
    voixDurees: voixDurees
  };
}));
