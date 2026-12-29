# Refuge — points suivis et résolus

Suivi des améliorations relevées pour Refuge. Coche une case quand c'est réglé.

---

## Vérifié sur appareil

- [x] **Respiration et mise en veille** *(corrigé en octobre 2026)*. Dans
      Réglages, décocher « Garder l'écran allumé ». Lancer une séance de
      3 minutes sans toucher l'appareil : l'écran doit rester allumé
      jusqu'à « C'est fini », puis s'éteindre normalement.
- [x] **Bouton « retour » d'Android** *(réglé en novembre 2026, vérifié en
      tests automatisés)*. Ouvrir « Montrer un message », puis faire le geste
      retour : l'écran plein écran se referme sans fermer l'application.

---

## Points majeurs

### 1. Le bouton « retour » d'Android — ✅ *réglé*

- ✅ L'ouverture de chacun des 7 écrans modaux plein écran (`#carte-sos`,
  `#carte-urgences`, `#ecran-carte`, `#ecran-liens`, `#ecran-monte`,
  `#ecran-emotions`, `#ecran-proches`) inscrit un état dans l'historique
  (`history.pushState`) et le referme proprement sur `popstate`, sans casser
  l'envoi SMS, l'appel, la restauration ni le bouclier sensoriel.

### 2. Stockage indépendant et multi-cibles — ✅ *réglé en v2.3.0*

- ✅ Passage à l'architecture unifiée `OmniEnv` (`environnement.js`) +
  `RefugeStockage` (`stockage.js`) + `RefugeSauvegarde` (`sauvegarde.js`) :
  - **PC Windows autonome (`desktop/`)** : fichiers atomiques dans
    `%APPDATA%\Refuge\data\refuge-store.json` et `voix\<id>.bin`.
  - **Android Capacitor (`android/`)** : stockage privé de l'application
    (`@capacitor/filesystem` `Directory.DATA/refuge-data/` + miroir
    `@capacitor/preferences`).
  - **Repli Web / PWA** : base locale dédiée `refuge-db` (`kv` et
    `notesVocales`), distincte des autres applications, avec migration douce
    non destructive préservant les `id` existants.

---

## Points mineurs

### 3. Clavier et accessibilité — ✅ *réglé*
- ✅ `Échap` ferme les 7 écrans modaux plein écran, `Tab`/`Shift+Tab` reste
  piégé à l'intérieur (avec `inert` sur `<main>` et `<nav>`), et le focus
  revient au bouton ouvreur. En mode bouclier, le contour `:focus-visible`
  passe à `#5a5a5a`.
- ✅ Chaque vue dispose d'un `<h1>` dédié, et les groupes « Durée »,
  « Intensité ressentie » et « Déclencheurs » du journal sont reliés à leurs
  titres via `aria-labelledby`.

### 4. Thème clair et petit écran — ✅ *réglé*
- ✅ `--texte-doux` respecte un contraste ≥ 4,5:1 sur les 8 thèmes clairs.
- ✅ À 320 px de large avec le texte « Très grand », les 5 onglets tiennent
  sans débordement tout en conservant une hauteur tactile ≥ 68 px.

### 5. Messages d'erreur, textes et polices locales — ✅ *réglé*
- ✅ Les erreurs d'écriture/lecture locale affichent un message clair et
  déclenchent un rollback en mémoire pour ne pas perdre ou corrompre l'état.
- ✅ Polices locales **Oxanium**, **Literata** et **JetBrains Mono**
  embarquées avec `POLICES-OFL.txt` (SIL OFL 1.1), `manifest.webmanifest`
  remplace `manifest.json`, CSP stricte (`font-src 'self'`, `form-action 'none'`,
  `media-src 'self' blob:`) en place, et zéro `style=` / `innerHTML` dans le
  code applicatif.
