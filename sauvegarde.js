/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   REFUGE — sauvegarde.js
   Export (fichier .json enregistré localement) et import (lecture
   et vérification stricte v1/v2/v3 d'un fichier choisi sur l'appareil).
   Rien ne passe par internet : le fichier est fabriqué et lu
   directement sur l'appareil.
   ============================================================ */
(function (root, factory) {
  'use strict';
  let env;
  let stockage;
  let version;
  if (typeof module === 'object' && module.exports) {
    env = require('./environnement.js');
    stockage = require('./stockage.js');
    version = require('./version.js');
  } else {
    env = root.OmniEnv;
    stockage = root.RefugeStockage;
    version = root.REFUGE_VERSION || '2.3.0';
  }
  const api = factory(env, stockage, version);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.RefugeSauvegarde = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (OmniEnv, RefugeStockage, REFUGE_VERSION) {
  'use strict';

  const FORMAT_SAUVEGARDE = 3;
  const VERSIONS_PRISES_EN_CHARGE = [1, 2, 3];
  const TAILLE_MAX_IMPORT = 20 * 1024 * 1024;
  const CLES_METIER = ['reglages', 'crises', 'protocole', 'liens'];
  const CLES_RACINE = new Set([
    'app',
    'version',
    'versionApplication',
    'exporte',
    'reglages',
    'crises',
    'protocole',
    'liens'
  ]);

  function dateDuJour(date) {
    const d = date || new Date();
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function nomFichier(date) {
    return 'sauvegarde-refuge-' + dateDuJour(date) + '.json';
  }

  function construire(donnees) {
    const src = donnees || {};
    return {
      app: 'refuge',
      version: FORMAT_SAUVEGARDE,
      versionApplication: String(src.versionApplication || REFUGE_VERSION || '2.3.0'),
      exporte: new Date().toISOString(),
      reglages: src.reglages && typeof src.reglages === 'object' ? src.reglages : {},
      crises: Array.isArray(src.crises) ? src.crises : [],
      protocole: src.protocole && typeof src.protocole === 'object' ? src.protocole : {},
      liens: Array.isArray(src.liens) ? src.liens : []
    };
  }

  function exporter(donnees, nom) {
    const contenu = construire(donnees);
    const texte = JSON.stringify(contenu, null, 2);
    return OmniEnv.exporterFichierJson(texte, nom || nomFichier());
  }

  function cleInconnueRacine(objet) {
    const cles = Object.keys(objet);
    for (let i = 0; i < cles.length; i += 1) {
      if (!CLES_RACINE.has(cles[i])) return cles[i];
    }
    return null;
  }

  function lireSauvegarde(d) {
    const etranger = 'Ce fichier ne ressemble pas à une sauvegarde de Refuge.';
    if (!OmniEnv.estObjetSimple(d)) return etranger;
    if (OmniEnv.contientCleInterdite(d)) {
      return 'Ce fichier contient des clés interdites.';
    }
    if (d.app !== undefined && d.app !== 'refuge') {
      return 'Ce fichier est une sauvegarde d’une autre application (« ' + String(d.app) +
        ' ») : il ne peut pas être restauré dans Refuge.';
    }
    const cleInconnue = cleInconnueRacine(d);
    if (cleInconnue !== null) {
      return 'Champ inconnu dans la sauvegarde (« ' + cleInconnue + ' »).';
    }
    if (d.version !== undefined) {
      if (!Number.isInteger(d.version) || d.version < 1) {
        return 'Cette sauvegarde est abîmée : son numéro de version est invalide.';
      }
      if (!VERSIONS_PRISES_EN_CHARGE.includes(d.version)) {
        return 'Cette sauvegarde vient d’une version plus récente de Refuge. Mets l’application à jour, puis réessaie.';
      }
    }
    if (d.exporte !== undefined && (typeof d.exporte !== 'string' || d.exporte.length > 64)) {
      return 'Cette sauvegarde est abîmée : sa date d’export n’est pas valide.';
    }
    if (d.versionApplication !== undefined && (typeof d.versionApplication !== 'string' || d.versionApplication.length > 64)) {
      return 'Cette sauvegarde est abîmée : la version de l’application n’est pas valide.';
    }
    if (!CLES_METIER.some((cle) => cle in d)) return etranger;

    if ('crises' in d && !Array.isArray(d.crises)) {
      return 'Cette sauvegarde est abîmée : la liste des crises n’est pas valide.';
    }
    if ('liens' in d && !Array.isArray(d.liens)) {
      return 'Cette sauvegarde est abîmée : la liste des liens n’est pas valide.';
    }
    if ('protocole' in d && !OmniEnv.estObjetSimple(d.protocole)) {
      return 'Cette sauvegarde est abîmée : le protocole n’est pas valide.';
    }
    if ('reglages' in d && !OmniEnv.estObjetSimple(d.reglages)) {
      return 'Cette sauvegarde est abîmée : les réglages ne sont pas valides.';
    }

    return {
      exporte: d.exporte ? (Date.parse(d.exporte) || null) : null,
      crises: Array.isArray(d.crises) ? d.crises.map((c) => RefugeStockage.nettoyerCrise(c, false)).filter(Boolean) : null,
      liens: Array.isArray(d.liens) ? d.liens.map((l) => RefugeStockage.nettoyerLien(l, false)).filter(Boolean) : null,
      protocole: OmniEnv.estObjetSimple(d.protocole) ? RefugeStockage.nettoyerProtocole(d.protocole) : null,
      reglages: OmniEnv.estObjetSimple(d.reglages) ? RefugeStockage.nettoyerReglages(d.reglages) : null
    };
  }

  function verifierTexte(texte) {
    if (typeof texte !== 'string') {
      return {
        ok: false,
        message: 'Ce fichier n’a pas pu être lu. Choisis un fichier « sauvegarde-refuge… .json » créé par Refuge.'
      };
    }
    const sansBom = texte.replace(/^\uFEFF/, '');
    if (sansBom.trim() === '') {
      return { ok: false, message: 'Ce fichier est vide : ce n’est pas une sauvegarde de Refuge.' };
    }
    if (OmniEnv.tailleOctetsUtf8(sansBom) > TAILLE_MAX_IMPORT) {
      return { ok: false, message: 'Ce fichier est bien trop gros pour être une sauvegarde de Refuge.' };
    }
    if (/"(?:__proto__|constructor|prototype)"\s*:/.test(sansBom)) {
      return { ok: false, message: 'Ce fichier contient des clés interdites.' };
    }

    let brut;
    try {
      brut = JSON.parse(sansBom);
    } catch (e) {
      return {
        ok: false,
        message: 'Ce fichier n’a pas pu être lu. Choisis un fichier « sauvegarde-refuge… .json » créé par Refuge.'
      };
    }

    const lu = lireSauvegarde(brut);
    if (typeof lu === 'string') {
      return { ok: false, message: lu };
    }
    return { ok: true, donnees: lu };
  }

  async function lireFichier(fichier) {
    if (!fichier) return { ok: false, message: 'Aucun fichier choisi.' };
    if (fichier.size === 0) {
      return { ok: false, message: 'Ce fichier est vide : ce n’est pas une sauvegarde de Refuge.' };
    }
    if (fichier.size > TAILLE_MAX_IMPORT) {
      return { ok: false, message: 'Ce fichier est bien trop gros pour être une sauvegarde de Refuge.' };
    }
    try {
      const texte = await fichier.text();
      return verifierTexte(texte);
    } catch (e) {
      return {
        ok: false,
        message: 'Ce fichier n’a pas pu être lu. Choisis un fichier « sauvegarde-refuge… .json » créé par Refuge.'
      };
    }
  }

  return {
    FORMAT_SAUVEGARDE: FORMAT_SAUVEGARDE,
    VERSIONS_PRISES_EN_CHARGE: VERSIONS_PRISES_EN_CHARGE,
    TAILLE_MAX_IMPORT: TAILLE_MAX_IMPORT,
    CLES_RACINE: CLES_RACINE,
    nomFichier: nomFichier,
    construire: construire,
    exporter: exporter,
    lireSauvegarde: lireSauvegarde,
    verifierTexte: verifierTexte,
    lireFichier: lireFichier
  };
}));
