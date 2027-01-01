# 10. Choix techniques

[Accueil](README.md) · Page précédente : [9. Hors ligne et mises à jour](09-hors-ligne-et-mises-a-jour.md) · Page suivante : [11. Lancer, tester, publier](11-lancer-tester-publier.md)

Cette page décrit les choix **visibles dans le code**. Pour chacun :

- **Dans le code** : ce qui est fait, et où le lire.
- **Raison écrite** : seulement quand un commentaire ou un texte du code la donne. Sans cette ligne, le code ne dit pas pourquoi.
- **Conséquences** : ce que ce choix entraîne pour qui modifie le projet.

| Sujet | Choix |
|---|---|
| Forme du projet | [Un site et une ancienne application](#un-site-et-une-ancienne-application) · [Aucun serveur à nous](#aucun-serveur-à-nous) · [Ni framework ni construction](#ni-framework-ni-étape-de-construction) · [Bibliothèques copiées](#des-bibliothèques-copiées-dans-le-projet) |
| Données et droits | [Lire seulement les changements](#ne-redemander-que-ce-qui-a-changé) · [Droits vérifiés par la base](#des-droits-vérifiés-par-la-base) · [Discussions fermées](#des-discussions-fermées-aux-joueurs-des-autres-équipes) · [Copie pour les visiteurs](#une-copie-à-part-pour-les-visiteurs) · [Images dans les documents](#des-images-rangées-dans-les-documents) |
| Fonctions | [Captures lues sur l'appareil](#des-captures-lues-sur-lappareil) · [Version entière ou rien](#une-version-installée-entière-ou-pas-du-tout) · [Données du jeu à part](#des-données-du-jeu-séparées-des-versions) · [Wild Rift seulement](#des-données-wild-rift-seulement) · [Parties récentes d'abord](#des-parties-récentes-qui-comptent-plus) · [Pas de chance de gagner](#pas-de-chance-de-gagner) · [Une source de parties pros](#une-seule-source-de-parties-pros) · [Vocal sans relais](#un-vocal-direct-sans-relais) · [Vidéos sur YouTube](#des-vidéos-envoyées-sur-youtube) |
| Méthode | [Essais sur une base simulée](#des-essais-dans-un-vrai-navigateur-sur-une-base-simulée) |

## Forme du projet

### Un site et une ancienne application

- **Dans le code.** `web/` contient le site, `android/` l'ancienne application. Les deux utilisent la même base et le même langage pour le vocal.
- **Conséquences.** Les règles de la base gardent des accès pour l'application (`/config/app`, `/apk/{part}`), et `web/js/core/voice-room.js` ne peut pas changer seul.

### Aucun serveur à nous

- **Dans le code.** Le site parle directement à Firebase et à YouTube (`web/js/config.js`, `web/js/core/youtube.js`). La seule tâche automatique tourne sur GitHub (`outils/donnees.yml`).
- **Conséquences.** La sécurité repose entièrement sur `firebase/firestore.rules`, les calculs se font sur l'appareil, et les limites des offres gratuites s'appliquent ([page 12](12-limites.md)).

### Ni framework ni étape de construction

- **Dans le code.** Les fichiers de `web/` sont servis tels qu'ils sont écrits. Il n'y a pas de `package.json`. Les éléments sont fabriqués par `h()` (`web/js/core/dom.js`), et les composants sont dans `web/js/ui/kit.js`.
- **Conséquences.** Le fichier qu'on lit est celui qui s'exécute. En échange, aucun compilateur ne vérifie les types ni les imports : l'essai `outils/essais/imports.py` contrôle au moins les imports.

### Des bibliothèques copiées dans le projet

- **Dans le code.** `web/vendor/`, et la ligne `Content-Security-Policy` de `web/index.html`, qui n'accepte que les scripts du site et celui de la connexion Google.
- **Conséquences.** Une mise à jour de bibliothèque se fait à la main.

## Données et droits

### Ne redemander que ce qui a changé

- **Dans le code.** `syncDelta()` et `stamp()`, dans `web/js/core/backend-online.js`. Détails en [page 4](04-donnees-et-securite.md#synchronisation).
- **Raison écrite.** « Pour rester dans l'offre gratuite » (en-tête de `backend-online.js`).
- **Conséquences.** Chaque document porte sa date de modification. Une suppression est une marque, pas un effacement : les documents supprimés restent dans la base.

### Des droits vérifiés par la base

- **Dans le code.** `firebase/firestore.rules` vérifie chaque lecture et chaque écriture. `can()`, dans `web/js/core/store.js`, ne fait que cacher les boutons.
- **Raison écrite.** Les droits sont « vérifiés par le serveur, quoi que fasse le site » (en-tête des règles).
- **Conséquences.** Un nouveau droit s'écrit à deux endroits, dans `web/js/core/constants.js` et dans les règles. Les règles se publient à part, à la main.

### Des discussions fermées aux joueurs des autres équipes

- **Dans le code.** `inRoom()`, dans `firebase/firestore.rules`. La base refuse la lecture : la discussion n'est pas seulement masquée.
- **Conséquences.** Un admin lit tout. Un coach ne lit les autres équipes que si un admin l'a permis. Un joueur, jamais.

### Une copie à part pour les visiteurs

- **Dans le code.** `showcase()` et `watchShowcase()`, dans `web/js/core/showcase.js`, écrivent un seul document, `public/site`.
- **Raison écrite.** « Rien d'autre ne sort de l'espace privé » (en-tête de `showcase.js`).
- **Conséquences.** Un visiteur ne peut pas lire une stat, même en interrogeant la base directement. En échange, la page n'est refaite que lorsque le site est ouvert sur l'appareil d'un membre du staff.

### Des images rangées dans les documents

- **Dans le code.** Photos, logos et portraits corrigés sont écrits dans Firestore, après réduction par `shrinkImage()` (`web/js/ui/kit.js`).
- **Conséquences.** Il n'y a qu'un service à protéger, et les images entrent dans la sauvegarde. Elles doivent rester petites.

## Fonctions

### Des captures lues sur l'appareil

- **Dans le code.** `web/js/core/reader.js` et `reader-worker.js` lisent l'image dans le navigateur.
- **Raison écrite.** « L'image n'est envoyée nulle part », et le travail se fait à part « pour que la page reste vive » (en-tête de `reader.js`).
- **Conséquences.** Les fichiers du lecteur se téléchargent à la première capture. Le résultat est toujours montré avant d'être enregistré. Seul le petit portrait d'un champion corrigé quitte l'appareil ([page 6](06-lecture-des-captures.md#ce-qui-reste-ce-qui-part)).

### Une version installée entière, ou pas du tout

- **Dans le code.** `download()` et `install()`, dans `web/sw.js`, vérifient l'empreinte de chaque fichier.
- **Raison écrite.** Ne jamais ouvrir le site « avec des fichiers de deux versions mélangées » (en-tête de `sw.js`).
- **Conséquences.** Aucun fichier de `site/` ne doit être retouché à la main : son empreinte ne serait plus la bonne, et plus aucun appareil n'installerait la version.

### Des données du jeu séparées des versions

- **Dans le code.** `web/js/core/game-data.js` lit `web/data/jeu.json` et `web/data/pro.json`, que la tâche quotidienne refait.
- **Raison écrite.** Un nouveau champion ou un nouvel objet arrive « sans nouvelle version du site » (en-tête de `game-data.js`).
- **Conséquences.** Deux chemins écrivent dans le même dépôt : `donnees()`, dans `outils/publier_site.py`, récupère donc les fichiers du jour avant chaque publication.

### Des données Wild Rift seulement

- **Dans le code.** `outils/jeu.py` lit les listes de Wild Rift. Data Dragon, la bibliothèque du jeu PC, sert à traduire les noms et à donner une image de secours. Aucun chiffre du jeu PC n'est repris.
- **Conséquences.** Une nouvelle source doit concerner Wild Rift, pour les champions comme pour les objets.

### Des parties récentes qui comptent plus

- **Dans le code.** `HALF` et `learn()`, dans `web/js/core/draft.js` : une partie compte moitié moins tous les 14 jours.
- **Raison écrite.** Ces réglages sont « ceux qui devinent le mieux, sur la saison pro, ce que les équipes ont pris ensuite » (commentaire sous les constantes).
- **Conséquences.** Changer une constante oblige à relancer l'essai `draft`.

### Pas de chance de gagner

- **Dans le code.** Le pourcentage affiché est la part des équipes qui prendraient ce champion. Les pourcentages de victoire sont ceux des parties déjà jouées.
- **Raison écrite.** « La draft seule ne dit pas qui va gagner, le niveau des équipes compte bien plus » (texte « Comment c'est calculé », dans `web/js/views/draft.js`). Détails en [page 7](07-aide-de-draft.md#pourquoi-aucune-chance-de-gagner-nest-affichée).

### Une seule source de parties pros

- **Dans le code.** `outils/pros.py` lit WRPedia, pour la ligue chinoise WRL. L'écran cite cette source et donne un simple lien vers Rift Legends pour l'Europe.
- **Conséquences.** Les conseils reposent sur une ligue, plus les matchs du club. Ajouter une ligue demande un nouveau lecteur à côté de `pros.py`.

### Un vocal direct, sans relais

- **Dans le code.** `web/js/core/voice-room.js` relie chaque appareil à tous les autres. Sa liste `ICE` ne contient que des serveurs STUN, par où aucune voix ne passe.
- **Conséquences.** Dix personnes au plus par salon, adresses IP visibles entre participants, et quelques liaisons impossibles selon les réseaux ([page 8](08-vocal-et-videos.md#limites-du-vocal)).

### Des vidéos envoyées sur YouTube

- **Dans le code.** `web/js/core/youtube.js` envoie le fichier, et `setup()`, dans `web/js/views/upload.js`, guide le réglage. Coller un lien reste possible.
- **Raison écrite.** « C'est gratuit » (texte de `upload.js`).
- **Conséquences.** Le fichier va de l'appareil à YouTube « sans passer par un serveur à nous » (en-tête de `youtube.js`). Seul l'identifiant client est nécessaire, jamais le code secret.

## Méthode

### Des essais dans un vrai navigateur, sur une base simulée

- **Dans le code.** `outils/essais/` pilote Edge, avec l'émulateur Firestore et `auth_simulee.py`. Mode d'emploi en [page 11](11-lancer-tester-publier.md#les-essais).
- **Conséquences.** Les essais passent par les vraies règles de sécurité sans toucher aux données de l'équipe. Ils demandent Windows, Edge et Java.
