/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */
'use strict';

/* Applique le thème, la gamme de couleurs, la taille du texte et le bouclier
   avant le premier affichage pour éviter tout flash lumineux.
   Aucune lecture directe du stockage web. */
(function () {
  var FONDS = {
    'refuge-sombre': '#171b21', 'refuge-clair': '#f1eee8',
    'bleu-sombre': '#161b21',   'bleu-clair': '#eef0f2',
    'sauge-sombre': '#161c19',  'sauge-clair': '#eef1ec',
    'lavande-sombre': '#1a1822','lavande-clair': '#f1eef5',
    'sable-sombre': '#1c1815',  'sable-clair': '#f3ece2',
    'peche-sombre': '#1d1816',  'peche-clair': '#f7eee8',
    'miel-sombre': '#1c1a15',   'miel-clair': '#f6f1e4',
    'rose-sombre': '#1d1719',   'rose-clair': '#f6eef0'
  };
  var PALETTES = ['refuge', 'bleu', 'sauge', 'lavande', 'sable', 'peche', 'miel', 'rose'];

  var racine = document.documentElement;
  var theme = 'sombre';
  var palette = 'refuge';
  var echelle = null;
  var bouclier = false;

  try {
    var desktopStorage = window.omniDesktop && window.omniDesktop.storage;
    if (desktopStorage && typeof desktopStorage.getThemeInitSync === 'function') {
      var init = desktopStorage.getThemeInitSync();
      if (init && typeof init === 'object') {
        if (init.themeClair === true) theme = 'clair';
        if (typeof init.palette === 'string' && PALETTES.indexOf(init.palette) >= 0) {
          palette = init.palette;
        }
        var esc = Number(init.echelle);
        if (esc >= 0.5 && esc <= 2) {
          echelle = esc;
        }
        if (init.bouclierAuDemarrage === true) {
          bouclier = true;
        }
      }
    }
  } catch (e) { /* réglages indisponibles : valeurs par défaut */ }

  try {
    if (new URLSearchParams(location.search).get('mode') === 'bouclier') {
      bouclier = true;
    }
  } catch (e) { /* URL sans paramètres */ }

  racine.dataset.theme = theme;
  racine.dataset.palette = palette;
  if (echelle !== null) {
    racine.style.setProperty('--echelle', String(echelle));
  }
  if (bouclier) {
    racine.dataset.bouclier = 'on';
  }

  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', bouclier ? '#000000' : (FONDS[palette + '-' + theme] || '#171b21'));
  }
})();
