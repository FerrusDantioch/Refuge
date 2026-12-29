# Refuge — Guide multi-cibles (Android Capacitor & PC Windows Electron)

© 2026 Ferrus Dantioch — Licence **Creative Commons Attribution - Pas d'Utilisation Commerciale - Pas de Modification 4.0 International (`CC BY-NC-ND 4.0` / `Attribution-NonCommercial-NoDerivatives 4.0 International`)** *(application développée par Johan avec l'aide de l'intelligence artificielle)*.  
En français : tu peux utiliser et partager gratuitement **Refuge** à l'identique en citant **Ferrus Dantioch**, sans usage commercial ni modification ou œuvre dérivée sans autorisation (texte complet dans [`LICENSE`](LICENSE), résumé officiel : <https://creativecommons.org/licenses/by-nc-nd/4.0/deed.fr>).  
Contact officiel : `omni-systeme.choking513@passmail.net`

Ce document décrit l'architecture multi-cibles de **Refuge** (**v2.3.0**, `versionCode 230`), les commandes de synchronisation et de build pour **Android (Capacitor)** et **PC Windows autonome (Electron)**, la création du raccourci Bureau Windows (`.lnk`), ainsi que la **checklist Google Play Store** pour une sortie v1 gratuite.

---

## 1. Architecture multi-cibles et fonctionnement 100 % local

Refuge repose sur un **socle unique HTML / CSS / JavaScript pur sans bundler**, **100 % hors ligne**, sans compte, sans publicité, sans traceur et **strictement silencieux** (zéro vibration, zéro notification, zéro lecture automatique — seule la réécoute explicite d'une note vocale du journal utilise `<audio>`). Toutes les fonctionnalités existantes sont conservées (appel à l'aide sans parler, bouclier sensoriel `#000000`, phrases courtes, « Écrire à un proche », « Ce que je ressens », « Quand ça monte », numéros d'urgence à deux appuis, respiration guidée, protocole et carte PNG pour l'écran verrouillé, liens apaisants `https://`, journal de crises avec notes vocales ≤ 5 min, 16 modes sensoriels WCAG AA).

| Cible | Enveloppe / Runtime | Stockage du journal, protocole, liens, notes vocales & réglages | Service Worker |
|---|---|---|---|
| **PC Windows autonome** | `desktop/` (Electron isolé, protocole local `omni://app/`, `contextIsolation: true`) | Fichiers atomiques (`.tmp` + renommage avec retry Windows) dans `%APPDATA%\Refuge\data\refuge-store.json` + `voix\<id>.bin` (+ `window-state.json`) | Désactivé automatiquement |
| **Android (Capacitor)** | `android/` (`com.omnisysteme.refuge`, `webDir: "www"`) | **`@capacitor/filesystem`** (`Directory.DATA/refuge-data/refuge-store.json` + `voix/<id>.json` Base64 par blocs, écriture atomique `.tmp`) + miroir **`@capacitor/preferences`** (`refuge_data`) | Désactivé automatiquement |
| **Repli Web / PWA** | Environnement web sécurisé (`https://` ou `localhost`) | Base locale dédiée de l'application (`refuge-db`, magasins `kv` et `notesVocales`) | Actif (`sw.js`, cache SHA-256 `refuge-cache-*`) |

### Invariants communs
- **Indépendance totale** : ton journal, ton protocole, tes liens et tes réglages sont enregistrés localement sur ton appareil et conservés localement dans l'application.
- **Couche unifiée (`environnement.js` + `stockage.js`)** : détecte automatiquement la cible (`desktop-file` > `capacitor-native` > base locale dédiée), sérialise toutes les écritures via une file unique (`runQueued`), effectue une migration douce unique non destructive depuis d'anciennes données locales (`refuge.reglages`, `refuge.emotionsCoches`, `refuge.derniereSauvegarde` et ancienne base locale `'refuge'` v3) en préservant les `id` existants, et désactive automatiquement `sw.js` en environnement natif.
- **Sauvegarde locale JSON stricte (`sauvegarde.js`)** (`app: "refuge"`, `version: 3`, `versionApplication: "2.3.0"`) :
  - Prend en charge les sauvegardes Refuge v1, v2 et v3 (`sauvegarde-refuge-AAAA-MM-JJ.json`). Les notes vocales restent exclues avec avertissement explicite.
  - Validation stricte (`RefugeSauvegarde.verifierTexte` / `lireSauvegarde` + `RefugeStockage.nettoyer*`) : taille max **20 Mo** (`20 * 1024 * 1024` octets UTF-8), rejet brut et récursif des clés de pollution prototype (`__proto__`, `constructor`, `prototype`), neutralisation XSS des identifiants (`idPropre`), vérification des bornes et types.
  - Confirmation obligatoire via `#restaurer-confirmation` **avant** toute écriture, sans rechargement de page, avec rollback mémoire et stockage en cas d'échec d'écriture.
- **Isolation des dépendances** : `package.json` à la racine ne contient aucune dépendance Electron et ne définit pas `"type": "module"`, uniquement Capacitor (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli`, `@capacitor/filesystem`, `@capacitor/preferences`). Electron et `@electron/packager` sont isolés dans `desktop/package.json`.

> **Rappel Windows PowerShell 5.1** : utilise `npm.cmd` et `npx.cmd` à la place de `npm` et `npx`, et `;` pour enchaîner les commandes.

---

## 2. Cible Android / Capacitor (API 36 & *edge-to-edge*)

### Configuration en place
- **Identifiant** : `com.omnisysteme.refuge` (`capacitor.config.json`, `android/app/build.gradle`, `strings.xml`)
- **Version** : **`versionCode 230`**, **`versionName "2.3.0"`** (alignée avec `version.js`, `package.json`, `desktop/package.json`, `index.html`, `README.md`)
- **SDK Android** (`android/variables.gradle`) : `minSdkVersion = 24`, `compileSdkVersion = 36`, `targetSdkVersion = 36`
- **Sécurité réseau & permissions** (`android/app/src/main/AndroidManifest.xml`) :
  - `android:usesCleartextTraffic="false"`
  - **Aucune permission `INTERNET`** (100 % hors ligne, zéro requête réseau)
  - Permissions optionnelles déclarées pour le journal vocal et la position facultative : `RECORD_AUDIO`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` (`required="false"` sur le matériel), gérées explicitement dans `MainActivity.java` sans jamais interrompre une crise
  - `android:windowSoftInputMode="adjustResize"`
- ***Edge-to-edge* Android 15 / 16** :
  - `capacitor.config.json` avec `"adjustMarginsForEdgeToEdge": "disable"`, `"backgroundColor": "#14111d"`, `"webContentsDebuggingEnabled": false`
  - `MainActivity.java` (`com.omnisysteme.refuge`) gérant `WindowInsetsControllerCompat` (`setAppearanceLightStatusBars(false)`, `setAppearanceLightNavigationBars(false)`) et `ViewCompat.setOnApplyWindowInsetsListener` (`systemBars() | displayCutout()`, `ime()`, `WindowInsetsCompat.CONSUMED`), ainsi que l'ouverture externe des schémas `sms:`, `tel:`, `mailto:` et `https://`
  - Barres opaques (`#14111d`) et marges `env(safe-area-inset-*, 0px)` sur `body`, `.onglets` et `.carte-sos` dans `styles.css`
- **Manifeste & icônes** :
  - `manifest.webmanifest` (`display: "standalone"`, `background_color: "#14111d"`, `theme_color: "#14111d"`, `id: "/Refuge/index.html"`, raccourcis `./index.html?mode=bouclier` et `./index.html?vue=respiration`)
  - Icônes PNG **192×192** (`icon-192.png`, `maskable-192.png`) et **512×512** (`icon-512.png`, `maskable-512.png`), plus `apple-touch-icon.png` (`180×180`)
  - Icônes adaptatives Android 5 densités (`mipmap-anydpi-v26/`) et écrans splash Violet Nuit générés par `scripts/sync-android-icons.mjs`

### Commandes Capacitor & Gradle (PowerShell Windows)

```powershell
# Préparer www/ (fichiers runtime utiles uniquement), synchroniser les icônes et le projet Android
npm.cmd run cap:sync

# Vérifier l'environnement Android / Capacitor
npm.cmd run cap:doctor

# Ouvrir dans Android Studio
npm.cmd run cap:open:android

# Build Gradle (avec JDK 21)
Set-Location android
.\gradlew.bat assembleDebug
.\gradlew.bat bundleRelease
```

---

## 3. Visuels Play Store & cible PC Windows autonome (Electron + `.lnk`)

### Visuels générés
- **Icône Play Store** : `assets/store-icon-512.png` (512×512 px, PNG RGBA 32 bits opaque bord à bord sans coins arrondis < 1 Mo, exclue de `www/`)
- **Icône PC Windows** : `desktop/assets/icon.ico` (256/64/48/32/16 px) + `desktop/assets/icon.png` (256×256 px), générées via `npm.cmd --prefix desktop run build:icon`
- **Bannière Play Store** : `assets/store-feature-1024x500.png` (1024×500 px, PNG RGBA 32 bits opaque < 15 Mo, charte **Violet Nuit** `#14111d` / `#a777ff` avec accent `#c9a24a`, polices embarquées Oxanium / Literata, marges de sécurité ≥ 68 px, exclue de `www/`)

### Architecture `desktop/`
- **Protocole local `omni://app/`** : sert uniquement les fichiers runtime (table MIME stricte incluant `.webmanifest`, `.woff2`, `.ico`), protection traversée de chemin, blocage `403` sur `assets/store-*`, `desktop/`, `android/`, `tests/`, `scripts/`, `www/`, `node_modules/`, verrouillage réseau strict (`webRequest.onBeforeRequest` bloque toute URL hors `omni://app/`, `blob:`, `data:`).
- **Sécurité Electron** : `contextIsolation: true`, `preload.js` strict (`contextBridge.exposeInMainWorld('omniDesktop', ...)`), `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`, `webviewTag: false`, `allowRunningInsecureContent: false`. Les permissions système autorisent uniquement l'audio pour les notes vocales du journal sur action explicite et refusent tout le reste (caméra, notifications, etc.).
- **Ouverture externe maîtrisée** : limitée à `sms:`, `tel:`, `mailto:omni-systeme.choking513@passmail.net?subject=...`, la licence CC BY-NC-ND 4.0 et les liens `https://` enregistrés par la personne dans Refuge.
- **Persistance atomique** (`desktop/storage-store.js`) : écriture `.tmp` + renommage avec retry Windows dans `%APPDATA%\Refuge\data\refuge-store.json` et `voix\<id>.bin` (+ `window-state.json`), surchargeable via `REFUGE_DATA_DIR`, indépendante du dossier de lancement.
- **Raccourci Bureau Windows (`.lnk`)** :
  - En ligne de commande : `npm.cmd run desktop:shortcut`
  - En 1 clic dans l'application (masqué hors PC desktop) : **Réglages → Sauvegarde de mes données → Créer un raccourci sur le Bureau** et menu **Fichier → Créer un raccourci sur le Bureau**
  - Lanceur rapide : `desktop\lancer-refuge.cmd`

### Commandes PC Electron (PowerShell Windows)

```powershell
# Installer les dépendances Electron isolées (dans desktop/)
npm.cmd run desktop:install

# Lancer en fenêtre autonome
npm.cmd run desktop:start

# Test de fumée Electron isolé (données temporaires)
npm.cmd run desktop:smoke

# Générer icon.ico et construire Refuge.exe dans desktop/dist/Refuge-win32-x64/
npm.cmd run desktop:build

# Créer le raccourci Refuge.lnk sur le Bureau Windows
npm.cmd run desktop:shortcut
```

---

## 4. Tests et vérifications

```powershell
# Suite complète (static.test + storage-backup + verifier-statique + desktop-store)
npm.cmd test

# Suite E2E Playwright (avec playwright installé)
npm.cmd run test:e2e

# Synchronisation Capacitor Android
npm.cmd run cap:sync

# Test de fumée Electron
npm.cmd run desktop:smoke
```

---

## 5. Checklist Google Play Store (v1 gratuite — Phase 1 Omni-Système)

> **Rappel Google Play :** une fiche publiée comme **gratuite** est **non convertible en fiche payante** ultérieurement.

- [ ] **Distribution gratuite** : fiche configurée comme **Gratuite**, sans publicité ni achats intégrés.
- [ ] **Identifiant & versioning** : `applicationId "com.omnisysteme.refuge"`, `versionCode 230` incrémenté à chaque envoi, `versionName "2.3.0"` alignée avec `version.js`, `package.json` et `desktop/package.json`.
- [ ] **Signature & bundle release** : keystore de production sauvegardé hors dépôt, Play App Signing activé, artefact **`.aab`** généré via `gradlew.bat bundleRelease`.
- [ ] **SDK & sécurité** : `minSdkVersion = 24`, `compileSdkVersion = 36`, `targetSdkVersion = 36`, `android:usesCleartextTraffic="false"`, **aucune permission `INTERNET`**, `webContentsDebuggingEnabled: false`.
- [ ] **Data Safety** : aucune collecte ni partage de données (100 % hors ligne, zéro télémétrie, zéro compte).
- [ ] **Licence & contact** : **Creative Commons BY-NC-ND 4.0 (`© 2026 Ferrus Dantioch`)**, aide de l'IA mentionnée, contact `omni-systeme.choking513@passmail.net`.
- [ ] **Visuels & validation interne** : icône `assets/store-icon-512.png`, bannière `assets/store-feature-1024x500.png`, captures téléphone et tablette, test du `.aab` signé sur piste interne (appel à l'aide, bouclier `#000000`, respiration, protocole, carte PNG, journal avec notes vocales, export/import JSON, clavier virtuel et *edge-to-edge*).
