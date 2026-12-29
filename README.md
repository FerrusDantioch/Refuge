# Refuge

Application d'aide aux crises de surcharge sensorielle (Android Capacitor, PC Windows autonome sous Electron et repli Web / PWA).
Fonctionne 100 % hors-ligne, sans compte, sans publicité ni traceur. Toutes les données sont enregistrées localement sur ton appareil et conservées localement dans l'application.

**Version 2.3.0** (`versionCode 230`).

---

## Ce que fait l'application

| Écran | À quoi il sert |
|---|---|
| **Accueil** | Le gros bouton d'aide (SMS pré-rempli), le bouclier sensoriel, le message à montrer (avec des phrases courtes), « Écrire à un proche » (messages préparés), « Ce que je ressens » (procédures par émotion), « Quand ça monte », les numéros d'urgence |
| **Respirer** | Respiration guidée : cohérence 5-5, apaisant 4-7-8, carré 4-4-4-4 |
| **Protocole** | Ce qui m'aide en crise, à cocher — la carte image pour l'écran verrouillé — et, pour soi, « Quand je sens que ça monte » |
| **Journal** | Historique des crises, note en un appui, note vocale facultative, ce qui revient le plus souvent, export CSV et sauvegarde JSON |
| **Réglages** | Contact, textes, phrases courtes, thème et 8 gammes de couleurs, taille du texte, déclencheurs personnels, position facultative, sauvegarde et restauration de toutes les données |

### Écrire à un proche

Dans les **Réglages**, « Mes proches et leurs messages » : tu ajoutes des
contacts à la main (nom et numéro), chacun avec un ou plusieurs messages
préparés, modifiables (« J'ai besoin de calme, ne m'appelle pas », « Viens me
chercher »…). Sur l'accueil, « Écrire à un proche » montre un bouton par
contact, puis un bouton par message : un appui ouvre Messages avec le texte
déjà écrit. **Rien ne part tout seul** : c'est toujours la personne qui
touche « Envoyer ». Jamais d'envoi à plusieurs personnes d'un coup. Le SMS
d'urgence du bouton d'aide, avec sa position facultative, ne change pas.
Les contacts font partie de la sauvegarde JSON.

### Procédures par émotion

Sur l'accueil, « Ce que je ressens » montre cinq émotions en gros smileys :
Anxiété, Surcharge, Colère, Tristesse, Épuisement. Un appui affiche les étapes
prévues pour cette émotion, à cocher au fur et à mesure pendant la crise.
Les cases cochées restent cochées toute la journée, sauf si tu les décoches,
et repartent à zéro le lendemain.

Tout se prépare au calme dans les **Réglages** : nom, smiley, et étapes
(ajouter, modifier, supprimer, monter, descendre). Des exemples sont fournis
au départ, et un bouton permet de les remettre. L'écran reste lisible en
bouclier sensoriel (les smileys y passent en gris). Les procédures font
partie de la sauvegarde JSON ; une ancienne sauvegarde se restaure toujours.

### Note vocale dans le journal

Après une crise, parler peut être plus facile qu'écrire. Dans le formulaire
détaillé du journal, « Enregistrer ma voix » garde une note de 5 minutes au
plus, enregistrée localement sur ton appareil seulement, sans aucune
transcription. Elle se réécoute ou se supprime depuis l'entrée.

C'est la **seule** exception à « jamais de son » : le micro ne s'ouvre que sur
appui, le son ne sort que sur « Écouter », et tout disparaît en bouclier
sensoriel. Quitter le journal ou l'application coupe la lecture.

⚠️ **Les notes vocales ne sont pas dans la sauvegarde JSON** (elles seraient
trop lourdes). Le texte des entrées y est, mais pas la voix : si les données
de Refuge sont effacées ou si tu changes d'appareil, elles sont perdues.

### Phrases courtes, note rapide, déclencheurs et gammes

**1. Des phrases courtes à montrer.** Sous « Montrer un message », une série
de boutons : « Oui », « Non », « Attendez, s'il vous plaît », « J'ai besoin de
sortir »… Une phrase touchée s'affiche en grand, pour répondre sans parler.
Elles se changent dans les Réglages (une par ligne) et ne déclenchent jamais
rien d'autre. Elles n'apparaissent pas sur la carte « J'ai besoin d'aide ».

**2. Noter une crise en un appui.** « Noter une crise maintenant » enregistre
seulement l'heure. L'entrée se complète plus tard, quand l'énergie revient —
ou jamais. Toute entrée du journal peut désormais être modifiée.

**3. Ce qui revient le plus souvent.** En haut du journal, une phrase calculée
sur ton appareil : le nombre de crises des trois derniers mois et les
déclencheurs les plus fréquents.

**4. Des déclencheurs personnels.** « Vêtement qui gratte », « Téléphone qui
sonne »… Ils s'ajoutent en notant une crise, et se gèrent dans les Réglages.

**5. Quand je sens que ça monte.** Dans l'onglet Protocole, une partie pour
soi (elle ne va jamais sur la carte) : ses premiers signes, et ce qui aide
tant qu'il est encore temps. Tu la relis depuis l'accueil, avec le bouton
« Quand ça monte ». Comme les liens apaisants, il disparaît en bouclier.

**6. Les huit gammes de couleurs.** Refuge (par défaut), bleu-gris, sauge,
lavande, sable, pêche, miel, rose poudré, en sombre comme en clair. Le
bouclier sensoriel, lui, reste toujours noir.

### Mon protocole, carte image et liens apaisants

**1. Mon protocole.** Une quarantaine de propositions à cocher, rangées en
cinq thèmes — contact et présence, parole et questions, autour de moi, ce qui
m'apaise, ce qu'il faut savoir. Chaque thème a un champ libre pour tes propres
mots. Tout est écrit à la première personne : ce sont des informations, jamais
des consignes médicales. Un contact à prévenir peut être ajouté, facultatif.

Pour ajouter une proposition plus tard, il n'y a qu'un seul endroit à
modifier : la liste `THEMES_PROTOCOLE`, en haut de la section 9 de `app.js`.
Une ligne suffit. Les règles à respecter sont écrites juste au-dessus.

**2. Ma carte pour l'écran verrouillé.** Un bouton fabrique une image PNG
portrait (1080 × 1920) à partir des lignes cochées : grand texte, fort
contraste, titre « Je suis autiste, je suis en surcharge sensorielle. Voici ce
qui m'aide. » Le haut et le bas de l'image restent vides, là où Android pose
l'horloge et les notifications. L'image se télécharge ou se partage. Un
avertissement s'affiche **avant** la création : un écran verrouillé se lit
sans déverrouiller l'appareil, donc par n'importe qui.

**3. Ce qui m'apaise.** Tes playlists, livres audio, podcasts : nom + adresse,
conservés localement dans l'application. Seules les adresses en `https://`
sont acceptées, l'ouverture demande deux appuis et se fait hors de l'écran de
crise. Ces liens **disparaissent complètement quand le bouclier sensoriel est
actif** : le bouclier, c'est le silence, pas un menu de plus.

---

## Mettre la carte en fond d'écran verrouillé (Redmi / Xiaomi)

1. Dans Refuge : onglet **Protocole** → **Créer ma carte** → **Créer la
   carte** → **Télécharger l'image**.
2. L'image arrive dans **Galerie**, album « Téléchargements » (ou dans le
   dossier choisi sur PC / Documents sur Android).
3. Ouvre-la, touche **⋮** (ou « Plus ») en bas à droite → **Définir comme
   fond d'écran**.
4. Choisis **Écran de verrouillage** — surtout pas « Écran d'accueil ».
5. **Ne recadre pas** : recule l'image jusqu'à voir tout le texte, puis
   **Appliquer**.

Si le fond d'écran change tout seul au bout de quelques heures, c'est le
carrousel de Xiaomi : **Réglages → Fond d'écran → Carrousel de fonds d'écran →
éteindre**.

---

## Cibles multi-plateformes et stockage local

Refuge fonctionne avec un socle unique HTML / CSS / JavaScript pur (polices
locales **Oxanium**, **Literata** et **JetBrains Mono**, licence SIL OFL 1.1) :

- **PC Windows autonome (`desktop/`)** : application fenêtrée Electron isolée,
  stockage atomique dans `%APPDATA%\Refuge\data\refuge-store.json` et notes
  vocales dans `voix\<id>.bin`, bouton de création du raccourci Bureau
  `Refuge.lnk`, service worker désactivé.
- **Android Capacitor (`android/`)** : cible API 36 (`minSdkVersion = 24`,
  `compileSdkVersion = 36`, `targetSdkVersion = 36`), stockage privé
  `@capacitor/filesystem` (`Directory.DATA/refuge-data/`) + miroir
  `@capacitor/preferences`, zéro permission `INTERNET`, service worker
  désactivé.
- **Repli Web / PWA** : tes données sont conservées localement sur ton appareil (`refuge-db`), sans compte ni envoi réseau. Exporte une sauvegarde JSON régulièrement pour les garder en lieu sûr ou les transférer sur un autre appareil. Le service worker `sw.js` combine `CACHE_NAME` (`refuge-cache-33`) et l'empreinte SHA-256 de `COQUILLE` (`refuge-cache-33-<sha256>`).

Voir [`MULTI-TARGET-PREP.md`](MULTI-TARGET-PREP.md) pour le détail des
commandes (`npm.cmd test`, `npm.cmd run cap:sync`, `npm.cmd run desktop:build`,
`npm.cmd run desktop:shortcut`).

---

## Les fichiers principaux

| Fichier | Rôle |
|---|---|
| `index.html` | Les 5 écrans et les textes affichés |
| `styles.css` | Polices locales, thèmes, bouclier noir `#000` et gammes de couleurs |
| `version.js` | Source unique de la version (`2.3.0`) |
| `theme-init.js` | Pose le thème, la gamme, la taille et le bouclier avant l'affichage |
| `environnement.js` | Détection de cible (`OmniEnv`) et stockage atomique multi-cibles |
| `stockage.js` | Gestion unifiée (`RefugeStockage`) et migration non destructive |
| `sauvegarde.js` | Export et validation stricte JSON v1/v2/v3 (`RefugeSauvegarde`) |
| `app.js` | Comportement : boutons, protocole, carte image, liens, journal, voix, respiration |
| `sw.js` | Mode hors-ligne Web / PWA (`CACHE_NAME = 'refuge-cache-33'` + SHA-256) |
| `manifest.webmanifest` | Métadonnées d'installation et raccourcis |
| `desktop/` & `android/` | Enveloppe PC autonome Electron et projet Android Capacitor |

Tout le code est commenté en français.

---

## En cas de problème

| Symptôme | Cause probable | Solution |
|---|---|---|
| Page blanche | Fichiers manquants | Vérifier que tous les fichiers runtime sont présents |
| Erreur 404 | GitHub Pages pas encore publié | Attendre 2 min, recharger |
| Une modification n'apparaît pas | Ancienne copie hors-ligne en service | Recharger ou lancer une nouvelle publication (`sw.js` recalcule le SHA-256) |
| Le bouton « Partager » n'apparaît pas | Le système ne propose pas le partage de fichier | Utiliser « Télécharger l'image », puis partager depuis la Galerie |
| Un lien refusé | L'adresse ne commence pas par `https://` | La recopier en entier avec le `https://` du début |

---

## Limites assumées

Refuge n'envoie jamais un SMS tout seul, ne règle pas la luminosité et
n'active pas « Ne pas déranger » à ta place : le système l'interdit. Refuge
ouvre l'application SMS avec le destinataire et le texte déjà remplis (il reste
un appui sur « Envoyer »), et accompagne les deux autres gestes par des guides
visuels.

La position (facultative, éteinte par défaut) suit la même règle : Refuge
n'envoie rien, il ajoute un lien **OpenStreetMap** au texte du SMS, avec la
précision réelle du point et l'heure du relevé. Avant l'envoi, la carte affiche
ce qui sera joint et propose de le retirer d'un appui. L'autorisation Android
se demande **une seule fois, depuis les Réglages, à tête reposée** : jamais
pendant une crise. Si le point n'est pas trouvé à temps — en intérieur, c'est
fréquent — le SMS part sans lui, sans rien bloquer.

La carte pour l'écran verrouillé est fabriquée localement sur ton appareil et
n'est envoyée nulle part. En revanche, une fois posée en fond d'écran, elle
est **publique** : tout le monde peut la lire sans déverrouiller l'appareil.
C'est le but — et c'est pourquoi un avertissement s'affiche avant chaque
création. Le numéro du contact y est facultatif.

Les liens apaisants ne sont jamais ouverts automatiquement : Refuge n'en garde
que le nom et l'adresse, et c'est un appui humain qui décide, à chaque fois.

Refuge n'est pas un dispositif médical. En cas de danger vital : **15** (SAMU)
ou **112**. **114** par SMS pour qui ne peut pas parler.

---

## Donner ton avis

Une idée, une gêne, quelque chose qui manque ? Écris à
**omni-systeme.choking513@passmail.net** (aussi dans Réglages → À propos,
bouton « Envoyer un retour par e-mail »).

## Licence

**© 2026 Ferrus Dantioch — Creative Commons BY-NC-ND 4.0**
([résumé de la licence en français](https://creativecommons.org/licenses/by-nc-nd/4.0/deed.fr))

En clair : le partage est autorisé, à l'identique et en citant l'auteur ;
l'usage commercial est interdit ; la modification et les œuvres dérivées
sont interdites. Le logiciel est fourni « en l'état », sans aucune garantie.

Texte complet dans le fichier [LICENSE](LICENSE) : le texte officiel en
anglais, suivi de la traduction française officielle publiée par Creative
Commons.
