# Refuge — Guide de publication et mise à jour

Application d'aide aux crises de surcharge sensorielle.
Fonctionne 100 % hors-ligne, sans compte, sans traceur. Toutes les données sont
enregistrées localement sur ton appareil.

Ce guide explique comment publier et mettre à jour la version Web / PWA de
Refuge via GitHub Pages (pour les builds natifs **Android Capacitor** et
**PC Windows Electron**, voir [`MULTI-TARGET-PREP.md`](MULTI-TARGET-PREP.md)).

## Publier la version Web / PWA sur GitHub Pages

### 1. Créer le dépôt

1. Ouvre **github.com** et connecte-toi.
2. Touche le **+** en haut à droite → **New repository**.
3. **Repository name** : `Refuge`
4. Coche **Public**. *(GitHub Pages n'est gratuit que sur les dépôts publics.)*
5. Ne coche rien d'autre. Touche **Create repository**.

### 2. Envoyer les fichiers

1. Range dans un même dossier les fichiers de ce dépôt (`index.html`,
   `styles.css`, `version.js`, `theme-init.js`, `environnement.js`,
   `stockage.js`, `sauvegarde.js`, `app.js`, `sw.js`, `manifest.webmanifest`,
   `oxanium.woff2`, `literata.woff2`, `jetbrains-mono.woff2`, `POLICES-OFL.txt`,
   `LICENSE`, et les icônes `.png`).
2. Sur la page de ton dépôt, touche **Add file** → **Upload files**, puis
   envoie les fichiers et valide avec **Commit changes**.

> ⚠️ Les fichiers runtime Web doivent rester **à la racine** du dépôt pour
> GitHub Pages.

### 3. Activer GitHub Pages

1. Onglet **Settings** du dépôt (roue dentée).
2. Menu de gauche → **Pages**.
3. **Source** : `Deploy from a branch`.
4. **Branch** : `main`, dossier `/ (root)`. Touche **Save**.
5. Patiente 1 à 2 minutes, puis recharge la page : l'adresse apparaît en haut.

Elle ressemble à : `https://ton-pseudo.github.io/Refuge/`

---

## Mettre à jour l'application plus tard

1. Modifie les fichiers souhaités (`index.html`, `styles.css`, `app.js`, etc.)
   et mets à jour `version.js` si le numéro de version change.
2. Valide avec **Commit changes** (ou `git push`).
3. `sw.js` recalcule automatiquement l'empreinte SHA-256 de la coquille
   (`refuge-cache-<sha256>`) : aucune incrémentation manuelle de cache n'est
   nécessaire tant que tous les fichiers runtime figurent dans `COQUILLE`.
4. Compte 1 à 2 minutes pour que GitHub Pages republie. Sur les appareils déjà
   installés en PWA, une note discrète propose la mise à jour dans
   **Réglages → Mettre à jour**.

Tes données (journal, réglages, protocole, liens) restent enregistrées
localement sur ton appareil et ne sont pas touchées lors des mises à jour.

---

## En cas de problème

| Symptôme | Cause probable | Solution |
|---|---|---|
| Page blanche | Fichiers manquants à la racine | Vérifier que tous les fichiers runtime sont bien présents |
| Erreur 404 | Pages pas encore publié | Attendre 2 min, recharger |
| Pas d'option d'installation | Adresse en `http://` | L'adresse GitHub Pages doit être en `https://` |
| Une modification n'apparaît pas | Copie précédente encore active | Toucher « Mettre à jour » dans Réglages après publication |

---

## Limites assumées

Refuge n'envoie jamais un SMS tout seul, ne règle pas la luminosité et
n'active pas « Ne pas déranger » : le système l'interdit. Refuge ouvre
l'application SMS avec le destinataire et le texte déjà remplis (il reste un
appui sur « Envoyer »), et accompagne les deux autres gestes par des guides
visuels.

Refuge n'est pas un dispositif médical. En cas de danger vital : **15** (SAMU)
ou **112**. **114** par SMS pour qui ne peut pas parler.
