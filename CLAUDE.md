# Refuge — notes techniques

Application d'aide aux personnes autistes pendant une crise de surcharge sensorielle, en
**HTML/CSS/JS pur sans bundler** (socle unique pour Android Capacitor, PC Windows autonome sous Electron et repli Web / PWA). L'utilisateur cible s'en sert au moment où la parole et la motricité fine deviennent difficiles.

Cinq écrans : Accueil, Respirer, Protocole, Journal, Réglages — plus quatre
écrans plein écran (message à montrer, numéros d'urgence, liens apaisants,
« Quand ça monte ») et l'écran de fabrication de la carte.

## ⚠️ Contraintes de conception : à préserver, pas à rediscuter

Ces règles ont été construites délibérément et sont critiques pour la sécurité
et la confiance. Toute demande qui semble entrer en conflit avec l'une d'elles
doit être **signalée** plutôt qu'appliquée telle quelle.

- **Jamais de son, jamais de vibration, jamais de notification.** Garanti par
  construction : `app.js` n'appelle jamais `navigator.vibrate` et ne demande
  jamais l'autorisation d'envoyer des notifications. Ne pas introduire ces
  appels, même « discrets ».
  **Une seule exception, voulue : la note vocale du journal** (section 5 bis
  d'`app.js`). Le seul élément `<audio>` de l'application est créé par
  `ecouter()`, **uniquement sur appui** d'un bouton « Écouter » ; jamais de
  lecture automatique, jamais en bouclier (classe `voix` masquée, `couperVoix()`
  dans `activerBouclier`), et la lecture se tait en quittant le journal ou
  l'application. Le micro n'est demandé que sur « Enregistrer ma voix », dans
  le formulaire détaillé, jamais dans « Noter une crise maintenant ».
  5 minutes au plus, aucune transcription. Aucun autre son nulle part.
- **Notes vocales : stockage séparé par clé `id` de l'entrée.** Via
  `RefugeStockage` (`voixLire`, `voixEcrire`, `voixSupprimer`, `voixDurees`) :
  fichiers `voix/<id>.bin` + `<id>.meta.json` sur PC Electron, `refuge-data/voix/<id>.json`
  (Base64 par blocs) sur Android Capacitor, magasin `notesVocales` dans `refuge-db`
  en repli Web / PWA. L'entrée dans `crises` n'est pas modifiée ; supprimer une
  entrée supprime sa note. **L'audio n'entre jamais dans la sauvegarde JSON**
  (trop lourd), et c'est écrit en avertissement dans les Réglages, le journal
  et le message après sauvegarde.
- **Aucun blanc pur ni noir pur** dans les thèmes normaux. Seul le mode
  « bouclier sensoriel » passe au `#000`, et uniquement parce que les pixels
  OLED éteints réduisent la lumière émise.
- **Gammes de couleurs : le bouclier passe toujours avant.** Les huit gammes
  (`refuge`, celle d'origine, et les sept de Cap) sont posées par
  `data-palette` sur `<html>`. Les variables du bouclier sont en
  `!important` pour qu'aucune gamme, même ajoutée plus tard, ne l'éclaire :
  ne jamais retirer ces `!important`. Le bouton d'aide garde sa teinte
  terracotta dans toutes les gammes. `theme-init.js` et `html:not([data-pret="true"]) body`
  évitent tout éclair lumineux au démarrage ; `app.js` pose `data-pret="true"`
  dans `finally` de `demarrer()`.
- **Aucun compte, aucun appel réseau, aucun traceur, aucune publicité.** Toutes
  les données sont enregistrées localement sur l'appareil et conservées
  localement dans l'application via `OmniEnv` / `RefugeStockage`.
- **Animations lentes et régulières**, jamais brusques ; `prefers-reduced-motion`
  pleinement respecté ; transitions à 0 ms en mode bouclier.
- **Zones tactiles ≥ 60 px** : la motricité fine se dégrade pendant une crise.
- **Ne jamais envoyer quoi que ce soit automatiquement** (SMS, appel).
  L'application pré-remplit et ouvre l'application native ; le dernier geste
  appartient toujours à un humain.
- **Position : jamais de demande d'autorisation pendant une crise.** Une boîte
  de dialogue système qui surgit au mauvais moment, un appui de travers sur
  « Bloquer », et la fonction est perdue. L'autorisation se demande uniquement
  depuis Réglages (bouton « Tester ma position »), la fonction est **éteinte
  par défaut**, et si l'autorisation n'est pas déjà accordée au moment de la
  crise, `position.demarrer()` renonce en silence.
  Corollaire : **le SMS n'attend jamais la position**. La recherche démarre à
  l'ouverture de la carte, `ouvrirSms()` reste strictement synchrone, et le
  point est oublié à la fermeture (il ne doit jamais resservir ailleurs).
- **Ce n'est pas un dispositif médical.** Garder visible la mention des numéros
  d'urgence français (15 / 112).
- **Protocole : de l'information, jamais une consigne médicale.** Les
  propositions sont écrites à la première personne (« Ne pas me toucher »,
  « Je vous entends même sans répondre »). Elles décrivent ce qui aide *cette
  personne* ; elles ne prescrivent rien à qui que ce soit. Toute proposition
  ajoutée doit garder cette forme. Les `id` de `THEMES_PROTOCOLE` sont la clé
  de stockage : **ne jamais en modifier un déjà publié**, sinon la case se
  décoche chez les gens.
- **« Quand je sens que ça monte » : pour soi, jamais sur la carte.** Cette
  partie du Protocole (`THEMES_MONTEE`, rangée dans `protocole.monte`) ne
  doit jamais entrer dans `lignesProtocole()` ni sur l'image. Mêmes règles
  que le protocole : première personne, de l'information et pas une
  consigne, et des `id` qui ne changent jamais. Son bouton d'accueil et son
  écran disparaissent en bouclier, comme les liens apaisants. Une
  sauvegarde plus ancienne (sans `monte`) ne l'efface pas à la restauration.
- **Procédures par émotion (« Ce que je ressens ») : pour soi, jamais sur
  la carte.** Rangées dans `protocole.emotions` (même enregistrement, même
  sauvegarde que le protocole), elles n'entrent jamais dans
  `lignesProtocole()`. Exemples de départ dans `EMOTIONS_DEFAUT`. Contrairement
  au protocole, tout y est modifiable par la personne (nom, smiley, étapes) ;
  les `id` d'émotions et d'étapes retiennent les cases cochées et ne changent
  pas. Les cases cochées pendant la crise (`emotionsCoches` dans `RefugeStockage`,
  gardées pour la journée en cours sauf décochage, remises à zéro le
  lendemain) sont hors sauvegarde. Une sauvegarde sans `emotions` ne les efface
  pas à la restauration. **Reste visible et lisible en bouclier** ; les smileys
  y passent en gris.
- **« Écrire à un proche » : un contact, un message, un lien `sms:`.**
  Contacts saisis à la main, rangés dans `reglages.contacts` (section 11 bis
  d'`app.js`), donc dans la sauvegarde JSON. Un appui sur un message ouvre
  Messages, numéro et texte remplis ; **jamais d'envoi automatique, jamais
  d'envoi groupé** (un seul destinataire par lien), et jamais de position
  jointe : seul le SMS d'urgence du bouton d'aide la propose, et il reste
  tel quel. Une sauvegarde sans `contacts` ne les efface pas à la
  restauration. `REGLAGES_DEFAUT.contacts` ne doit jamais être modifié :
  `chargerReglages()` en fabrique une copie neuve. Reste visible en
  bouclier : écrire sans parler y est justement utile.
- **Phrases courtes à montrer : seulement pour « Montrer un message ».**
  Elles s'affichent en grand et ne déclenchent jamais rien (ni SMS, ni
  appel). Absentes de la carte « J'ai besoin d'aide ». Elles parlent aux
  autres : elles gardent le « vous » (« Attendez, s'il vous plaît »).
- **Journal : modifier une entrée = `modifierCrise()` dans `RefugeStockage`.**
  Une entrée « rapide » n'a que son heure ; elle se complète plus tard.
- **Tutoiement : l'application tutoie la personne.** Tout texte qui s'adresse
  à elle (boutons, explications, consignes de respiration, annonces pour
  lecteur d'écran, messages d'erreur) dit « tu ». Exception voulue : ce
  qu'elle montre aux autres (propositions du protocole, carte pour l'écran
  verrouillé, message affiché en grand) parle à des inconnus et garde le
  « vous » — « Je vous entends même sans répondre ».
- **Carte pour l'écran verrouillé : avertissement obligatoire avant
  fabrication.** Un écran verrouillé se lit sans déverrouiller l'appareil,
  donc par n'importe qui, y compris quelqu'un de mal intentionné. L'image
  n'est jamais fabriquée avant confirmation explicite, et le numéro du contact
  y est facultatif. Les zones haute (360 px) et basse (210 px) de l'image
  restent vides : l'horloge et les notifications d'Android s'y posent.
- **Liens apaisants : `https://` uniquement, deux appuis, et rien en
  bouclier.** L'adresse est validée par `new URL()` + `protocol === 'https:'`.
  Dès que le bouclier sensoriel s'allume, les boutons d'entrée disparaissent et
  l'écran se referme : le bouclier, c'est le silence, pas un menu de plus.
- **Migration douce non destructive** (`environnement.js` + `stockage.js`) :
  si le magasin actif est vide, les anciennes données locales Web (`refuge.*`
  et base `'refuge'` v3) sont migrées en préservant strictement les `id`
  existants des crises, liens et notes vocales, et en recalculant
  `nextCriseId` / `nextLienId`.
- **Carte « Numéros d'urgence » : deux appuis pour appeler.** Elle sert d'abord
  à *anticiper* — savoir qui répond et ce qu'on demandera — pas à composer vite.
  D'où le texte qui accompagne chaque numéro, et le 114 (urgences par SMS, pour
  qui ne peut pas parler) placé en premier. Un appel des secours déclenché par
  mégarde pendant une crise est un vrai risque : ne jamais ramener ces boutons
  à un seul appui. La carte s'ouvre en donnant le focus à elle-même
  (`preventScroll`) et non au bouton « Fermer », sinon la liste s'ouvre par la
  fin.
- **Nouvelle version : jamais de changement par surprise (Web / PWA).** Elle
  attend que la personne touche « Mettre à jour », bouton placé **dans les
  Réglages seulement** (`#carte-mise-a-jour`) : l'accueil sert en crise, il ne
  porte qu'une note sans bouton (`#avis-mise-a-jour`), et les deux disparaissent
  en bouclier. `sw.js` calcule automatiquement une empreinte SHA-256 sur
  `COQUILLE` (`refuge-cache-<sha256>`) et note la copie en service dans
  `refuge-choix`. Messages page ↔ service worker : `etat`, `activer`,
  `recharger`. Pas de `self.skipWaiting()` dans `install`. En environnement
  natif (Electron ou Capacitor), `sw.js` est désactivé et désinscrit.

---

## Règles communes à l'écosystème

### 1. Règles non négociables

1. Pas de compte, pas de backend, pas d'IA intégrée.
2. Fonctionnement hors ligne systématique. Tout ce dont l'application a besoin
   est embarqué dans l'installation (polices `.woff2` locales et `POLICES-OFL.txt`
   inclus).
3. Aucun appel réseau caché. Les données restent localement sur l'appareil. Les
   liens externes ne s'ouvrent que sur action explicite de la personne.
4. Pas de police, de bibliothèque ou de script chargés depuis un CDN.

### 2. Identité, ton, mentions

- Signature dans `À propos` (`index.html`) : « Application développée par Johan,
  avec l'aide de l'intelligence artificielle. » (prénom seul, volontaire).
- Exception Refuge : aucun lien vers le portfolio Omni-système ni logo Omni
  dans l'interface de Refuge.
- Ton : tutoiement partout (documentation et interface). Exception conservée :
  ce qui est montré à d'autres personnes (`PHRASES_DEFAUT`, `THEMES_PROTOCOLE`).
- Licence du code : © 2026 Ferrus Dantioch, Creative Commons BY-NC-ND 4.0,
  fichier `LICENSE` intact (43 184 octets).
- Contact dans l'application : `omni-systeme.choking513@passmail.net`.

### 3. Sécurité, accessibilité & vérifications

- CSP stricte dans `index.html` (`default-src 'none'`, `font-src 'self'`,
  `form-action 'none'`, `media-src 'self' blob:`).
- Zéro `style=`, zéro `<style>`, zéro `innerHTML` dans `app.js`, unique
  `.style.setProperty('--echelle', reglages.echelle)`.
- Cibles tactiles ≥ 60 px ; contrastes WCAG AA ≥ 4,5:1 sur les 16 thèmes ;
  focus clavier visible (`#5a5a5a` en bouclier) ; un `<h1>` par vue ; Échap /
  Tab / `inert` / `popstate` sur les 7 écrans modaux.
- Vérification complète via `npm.cmd test`, `npm.cmd run test:e2e`,
  `npm.cmd run cap:sync`, `npm.cmd run desktop:smoke` et `npm.cmd run desktop:build`.
