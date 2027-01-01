# 1. Vue d'ensemble

[Accueil](README.md) · Page suivante : [2. Technologies](02-technologies.md)

## À quoi sert le site

Le site garde la mémoire de l'équipe et l'aide à préparer ses matchs. Une capture d'écran de la fin de partie suffit à remplir un match : le site la lit. La saisie à la main reste possible.

| Rubrique | Ce qu'on y fait | Fichier dans `web/js/views/` |
|---|---|---|
| Accueil | Voir ce qui concerne la personne : prochain rendez-vous, forme, derniers matchs, dernière annonce | `home.js` |
| Équipes | Consulter les équipes, leurs joueurs, leur staff, la fiche de chacun | `teams.js`, `person.js`, `person-edit.js` |
| Matchs | Enregistrer un match, à la main ou par capture, puis le relire en détail | `matches.js`, `match-edit.js`, `capture.js` |
| Vidéos | Regarder les parties filmées, coller un lien, envoyer un fichier sur YouTube | `videos.js`, `upload.js` |
| Stats | Classements, bilans, champions, duos, records, comparaisons | `stats.js` |
| Moi | Ses chiffres, ses objectifs, les retours de ses coachs | `me.js` |
| Discussion | Un salon écrit par équipe, et un pour tout le club | `chat.js` |
| Vocal | Se parler, un salon par équipe et un pour le club | `voice.js` |
| Calendrier | Rendez-vous, présences, export vers l'agenda du téléphone | `calendar.js` |
| Créneaux | Cocher ses soirs libres et trouver quand jouer ensemble | `slots.js` |
| Aide de draft | Qui prendre, qui bannir, quoi acheter | `draft.js` |
| Champions et drafts | Compositions préparées et champions de chaque joueur | `drafts.js` |
| Adversaires | Fiches qui se remplissent toutes seules avec les matchs enregistrés | `rivals.js`, `past.js` |
| Suivi | Retours du staff et objectifs chiffrés | `notes.js` |
| Annonces | Messages du staff | `news.js` |
| Administration | Club, membres, droits, page visiteurs, YouTube, listes, sauvegarde | `admin.js`, `visitors.js`, `upload.js`, `rules.js` |
| Réglages | Mot de passe, installation sur l'écran d'accueil, suppression du compte | `settings.js` |

La liste complète des adresses est au début de `web/js/main.js`, dans l'appel à `setRoutes()`.

## Qui l'utilise

| Personne | Compte | Ce qu'elle peut faire |
|---|---|---|
| Visiteur | Non | Lire la page publique : résultats avec leur score, prochains matchs, composition des équipes, vidéos choisies. Jamais les stats, les drafts, les notes, la discussion ni les présences. |
| Joueur | Oui | Lire les matchs, les stats, le calendrier, les drafts, les annonces et les adversaires. Modifier sa propre fiche, répondre présent, écrire dans la discussion, parler dans le vocal. |
| Coach | Oui | En plus, pour ses équipes : gérer les matchs, le calendrier, les compositions, les joueurs, les notes et les annonces. |
| Admin | Oui | Tout, y compris les membres, les droits des autres rôles et la page visiteurs. |

Ce tableau décrit les droits de départ (`DEFAULT_PERMISSIONS`, dans `web/js/core/constants.js`). Un admin peut cocher ou décocher chaque droit des coachs et des joueurs, sur l'écran « Droits ». Deux cas particuliers :

- **Le propriétaire** est le premier compte créé. Aucun autre admin ne peut lui retirer son rôle ni le bloquer (`firebase/firestore.rules`, `/members/{uid}`).
- **Un joueur peut coacher une autre équipe.** Il a alors les droits des coachs dans cette équipe-là, et nulle part ailleurs (champ `coachOf`).

## Deux sites à la même adresse

`web/js/boot.js` est le premier fichier chargé. Il choisit entre deux parties, et chacune ne télécharge que ses propres fichiers :

- **La page visiteurs** (`web/js/visit.js`) pour qui passe. Elle lit un seul document de la base.
- **L'espace membres** (`web/js/main.js`) pour qui s'est déjà connecté sur cet appareil, a installé le site, ou arrive par une adresse interne.

Ajouter `?visite` à l'adresse montre la page visiteurs à tout le monde, y compris aux membres. Tant qu'un admin ne l'a pas ouverte, l'adresse normale mène directement à l'écran de connexion.

## Plan des dossiers

```text
EXODE/
├── web/             le site : c'est ici qu'on travaille
├── firebase/        firestore.rules, les règles de sécurité de la base
├── outils/          publication, données du jour, essais, outils d'Android
├── site/            copie du dépôt publié, fabriquée par outils/publier_site.py
├── ancien-site/     redirection de la première adresse vers la nouvelle
├── android/         l'ancienne application, arrêtée à la version 1.4.1
├── logo/            images d'origine du logo
├── documentation/   ces pages
└── GUIDE.md         mode d'emploi de l'ancienne application, dépassé
```

Le site lui-même :

```text
web/
├── index.html              la page unique, avec la liste de ce qu'elle a le droit de charger
├── sw.js                   mode hors ligne et versions
├── manifest.webmanifest    installation sur l'écran d'accueil, partage d'images depuis Android
├── confidentialite.html    page de confidentialité
├── css/                    app.css (tout le site), visite.css (page visiteurs)
├── data/                   jeu.json (champions, objets), pro.json (parties des équipes pros)
├── img/                    icônes, planches des champions et des objets
├── vendor/                 bibliothèques copiées dans le projet
└── js/
    ├── boot.js             premier fichier chargé
    ├── visit.js            page visiteurs
    ├── main.js             démarrage de l'espace membres, liste des écrans
    ├── app.js              navigation et cadre
    ├── config.js           numéro de version, projet Firebase
    ├── core/               données, calculs, lecture des captures, vocal, vidéos
    ├── ui/                 composants (kit.js) et graphiques (charts.js)
    └── views/              un fichier par écran ou par famille d'écrans
```

`site/` et `ancien-site/` sont deux dépôts git séparés. Le dossier `EXODE` lui-même n'est pas un dépôt git : l'historique du code se trouve seulement dans les versions publiées de `site/`, et les anciennes versions de l'application dans `outils/versions/`.

## Où lire les chiffres

Ces nombres changent avec le code ou avec la tâche quotidienne. Ils se lisent à la source :

| Mesure | Où la lire |
|---|---|
| Version du site | `APP_VERSION`, dans `web/js/config.js` |
| Écrans et adresses | `web/js/views/`, et `setRoutes()` dans `web/js/main.js` |
| Fichiers gardés hors ligne | La liste `FILES` de `site/sw.js` |
| Champions, objets, version du jeu | `web/data/jeu.json` |
| Parties pros et leurs dates | `web/data/pro.json` |

Le lecteur de captures est de loin la partie la plus lourde de `web/`. Il ne se télécharge qu'à la première capture, et seulement les fichiers utiles (voir la [page 6](06-lecture-des-captures.md)).

## L'ancienne application Android

Avant le site, EXODE était une application Android. Sa dernière version archivée est la 1.4.1, dans `outils/versions/`. Son projet est dans `android/`.

- C'est une **WebView** : une application dont l'écran affiche des pages web, avec du code Java autour. Ce code compte 20 classes et environ 4 500 lignes, dans `android/app/src/main/java/fr/exode/app/`.
- Elle affichait une version plus ancienne des mêmes écrans, archivée dans `outils/versions/web-1.4.1.zip`.
- Elle utilise les mêmes comptes et la même base que le site. Les règles de la base gardent donc ce qu'il lui faut : `/config/app` et `/apk/{part}` pour ses mises à jour.
- Son vocal et celui du site suivent le même protocole : les deux sont écrits pour se parler.

Elle savait faire quatre choses que le site ne fait pas : prévenir quand elle est fermée (`Notify.java`, `SyncWorker.java`), lire les captures sans qu'on le lui demande (`CaptureWorker.java`), garder le vocal ouvert pendant la partie (`VoiceService.java`) et lire le rang classé sur WRstats (`Secrets.java` garde la clé dans le téléphone).

Pour reconstruire l'application, attention : `android/app/build.gradle` embarque le contenu actuel de `web/`, c'est-à-dire le site, et non la version 1.4.1.
