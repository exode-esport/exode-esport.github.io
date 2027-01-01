# 2. Technologies

[Accueil](README.md) · Page précédente : [1. Vue d'ensemble](01-vue-d-ensemble.md) · Page suivante : [3. Architecture](03-architecture.md)

Cette page sert aussi de lexique : chaque technologie y est expliquée en une phrase, avec son rôle ici.

## Langages

| Langage | Rôle | Où |
|---|---|---|
| **JavaScript**, en modules ES (un module est un fichier qui déclare ce qu'il importe et ce qu'il exporte) | Tout le site | `web/js/` |
| **HTML** | Une page unique, une page de confidentialité | `web/index.html`, `web/confidentialite.html` |
| **CSS**, avec des variables CSS (des valeurs nommées, comme une couleur, réutilisées partout) | Apparence, thème sombre seulement | `web/css/app.css`, `web/css/visite.css` |
| **Langage de règles de Firestore** (il décide, sur le serveur de Google, qui peut lire et écrire quoi) | Sécurité de la base | `firebase/firestore.rules` |
| **Python 3.13** | Publication, données du jour, essais | `outils/` |
| **YAML** | Description de la tâche quotidienne | `outils/donnees.yml` |
| **Java 17** | Ancienne application Android | `android/` |

Il n'y a ni TypeScript, ni `package.json`, ni gestionnaire de paquets. Aucune commande ne transforme le code avant sa mise en ligne.

## Services extérieurs

| Service | En une phrase | Rôle ici |
|---|---|---|
| **GitHub Pages** | Hébergement qui sert les fichiers d'un dépôt git | Sert le site |
| **GitHub Actions** | Lance des scripts sur les machines de GitHub, à heure fixe ou sur un évènement | Renouvelle chaque jour les champions, les objets et les parties pros |
| **Firebase Authentication** | Service de comptes de Google | Connexion par adresse mail et mot de passe |
| **Cloud Firestore** | Base de données de Google où chaque fiche est un « document » rangé dans une « collection », et que le navigateur interroge directement | Toutes les données de l'équipe, et les rendez-vous du vocal |
| **YouTube Data API v3** | Interface de programmation de YouTube | Envoi direct des vidéos |
| **Google Identity Services** | Ouvre la fenêtre de connexion Google et prête au site un droit temporaire | Accord de la personne avant un envoi sur YouTube |
| **Serveurs STUN** de Google et de Cloudflare | Disent à un appareil quelle est son adresse vue de l'extérieur | Mise en relation des appareils pour le vocal |

Les données du jeu viennent de quatre sources, lues par la tâche quotidienne et jamais par le site lui-même :

| Source | Ce qu'on y prend | Script |
|---|---|---|
| WRPedia, site de fans de la ligue chinoise | Parties des équipes pros | `outils/pros.py` |
| Bibliothèque officielle de Wild Rift (Tencent) | Champions, compétences, objets | `outils/jeu.py` |
| Page des champions et notes de mise à jour de Riot, en français | Liste des champions, objets propres à Wild Rift | `outils/jeu.py` |
| Data Dragon (Riot) | Traduction des noms du chinois au français, et images de secours | `outils/jeu.py` |

## Bibliothèques

Elles sont copiées dans `web/vendor/`. Le site ne charge donc aucun code d'ailleurs, à deux exceptions près : la fenêtre de connexion de Google au moment d'envoyer une vidéo, et les lecteurs vidéo, isolés dans leur cadre.

| Bibliothèque | En une phrase | Version | Licence |
|---|---|---|---|
| **Firebase JavaScript SDK** | Parle à Firebase Authentication et à Firestore | 13.5.1 | Apache 2.0 |
| **ONNX Runtime Web** | Exécute des modèles d'apprentissage automatique dans le navigateur | 1.31.1 | MIT |
| **Modèles PP-OCRv6** (projet PaddleOCR, convertis par RapidOCR) | Repèrent les lignes de texte d'une image, puis lisent le latin, le chinois et le japonais | v6 | Apache 2.0 |
| **Modèles PP-OCRv5** | Lisent le coréen, le thaï, le cyrillique, le grec et l'arabe | v5 | Apache 2.0 |
| **Noto Sans CJK** | Police dont viennent les dessins des signes décoratifs des pseudos (`web/js/core/decor.js`) | — | SIL OFL 1.1 |

Les licences sont dans `web/vendor/firebase/LICENCE.txt` et `web/vendor/lecteur/LICENCES.txt`. Le seul changement fait au SDK de Firebase est l'adresse de ses imports, qui pointent vers les fichiers locaux.

Les composants d'interface, les graphiques et les icônes sont écrits dans le projet : `web/js/ui/kit.js`, `web/js/ui/charts.js`, `web/js/core/icons.js`.

## Fonctions du navigateur

Le site s'appuie beaucoup sur ce que les navigateurs savent déjà faire.

| Fonction | En une phrase | Rôle ici | Où |
|---|---|---|---|
| **Service worker** | Script que le navigateur garde à côté de la page et qui peut répondre à la place du réseau | Site hors ligne, versions, images partagées depuis Android | `web/sw.js` |
| **Cache Storage** | Réserve de fichiers gérée par le site | Fichiers du site, données du jour, lecteur de captures | `web/sw.js`, `web/js/core/game-data.js`, `web/js/core/reader-worker.js` |
| **IndexedDB** | Base de données dans le navigateur | Copie locale de Firestore, mode sans base | `web/js/core/kv.js` |
| **localStorage** | Petites valeurs gardées dans le navigateur | Réglages de l'appareil | `pref`, dans `web/js/core/kv.js` |
| **Web Worker** | Script qui tourne à part, sans figer la page | Lecture des captures | `web/js/core/reader-worker.js` |
| **WebAssembly** | Code compact, exécuté presque aussi vite qu'un programme installé | Moteur d'ONNX Runtime Web | `web/vendor/lecteur/` |
| **WebRTC** | Liaison directe entre deux navigateurs | Vocal | `web/js/core/voice-room.js` |
| **Web Audio** et **AudioWorklet** | Traitement du son dans le navigateur ; l'AudioWorklet le fait à part de la page | Volume de chacun, détection de la parole | `web/js/core/voice.js`, `web/js/core/voice-meter.js` |
| **Canvas** | Zone de dessin dont on peut lire les pixels | Découpe et comparaison des captures, réduction des photos | `web/js/core/reader.js`, `web/js/core/portraits.js`, `web/js/ui/kit.js` |
| **Screen Wake Lock** | Empêche l'écran de s'éteindre | Envoi d'une vidéo | `web/js/core/youtube.js` |
| **CloseWatcher** | Prévient la page quand on appuie sur le bouton retour d'Android | Fermer une fenêtre au lieu de quitter la page | `sheet()`, dans `web/js/ui/kit.js` |
| **Politique de sécurité du contenu** (CSP) | Liste, dans la page, de ce qu'elle a le droit de charger | Bloque tout script, image ou adresse non prévus | `web/index.html` |

## Outils de développement

| Outil | Rôle | Version |
|---|---|---|
| Émulateur Firestore | Copie locale de la base, pour les essais | 1.19.8, dans `outils/firestore/` |
| `outils/essais/auth_simulee.py` | Imite Firebase Authentication | Écrit dans le projet |
| `outils/essais/faux_youtube.py` | Imite le serveur d'envoi de YouTube | Écrit dans le projet |
| Microsoft Edge sans fenêtre | Navigateur piloté par les essais | Celui du PC |
| Pillow (bibliothèque Python de traitement d'images) | Fabrique les planches d'icônes des champions et des objets | La dernière au moment de la tâche ; 13.0.0 sur le PC |

## Ancienne application Android

Pour mémoire, d'après `android/build.gradle` et `android/app/build.gradle` :

| Élément | Version |
|---|---|
| Plugin Android pour Gradle | 9.5.3 |
| Gradle (outil qui construit l'application) | 9.9.4 |
| Android minimum | 8 (`minSdk 26`) |
| Android visé | `targetSdk 36` |
| ML Kit (lecture de texte de Google) | 16.0.1 |
| Tesseract4Android (lecture du thaï, du cyrillique, du grec et de l'arabe) | 4.9.0 |
| WebRTC pour Android | 150.7871.10 |
