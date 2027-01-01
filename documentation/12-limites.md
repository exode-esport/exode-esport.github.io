# 12. Limites

[Accueil](README.md) · Page précédente : [11. Lancer, tester, publier](11-lancer-tester-publier.md)

Ce qui suit se lit dans le code de la version 2.6.2.

## Ce que les essais simulent

Les essais ne touchent aucun vrai service. Ils ne prouvent donc rien sur ces points :

| Point | Ce que l'essai utilise à la place |
|---|---|
| Téléphones Android et iPhone | Edge sur PC, réglé à la taille d'un téléphone (`textes`, `formats`) |
| Firestore et comptes Firebase | Émulateur Firestore et `auth_simulee.py` |
| Envoi sur YouTube | `faux_youtube.py` |
| Vocal avec l'ancienne application | Un programme qui parle le même langage (`vocal_site.py app`) |
| Tâche quotidienne | Aucun essai : `outils/donnees.yml` ne tourne que sur GitHub |

Aucun essai ne compare non plus `firebase/firestore.rules` aux règles publiées dans Firebase.

## Limites connues

### Ce que le site ne fait pas

- **Pas de notification.** Le site fermé, personne n'est prévenu d'un message, d'une annonce ou d'un match.
- **Pas de nouveau rang classé.** Aucun code du site n'interroge WRstats : il ouvre seulement sa page. Seuls les relevés faits par l'ancienne application s'affichent.
- **Captures.** Seuls le tableau de fin de partie et la première page de l'onglet Stats sont lus ([page 6](06-lecture-des-captures.md#limites)).

### Vocal

- Dix personnes au plus par salon.
- Sur iPhone, le système coupe le micro dès qu'on quitte le site.
- Sans relais, deux réseaux peuvent empêcher toute liaison entre deux personnes.
- Les participants d'un salon peuvent connaître l'adresse IP des autres. La page `web/confidentialite.html` le dit.

### Aide de draft

- Une seule ligue pro (`outils/pros.py`).
- Sa justesse a été mesurée sur des drafts complètes, avec des réglages choisis sur la même saison ([page 7](07-aide-de-draft.md#à-savoir-pour-lire-ces-chiffres)).
- Elle ne dit pas qui va gagner.

### Données

- **Pas de sauvegarde automatique.** Un admin doit penser à « Sauvegarde et export ». Le fichier ne contient ni les comptes, ni les invitations, ni les droits, ni la discussion, ni les soirs libres.
- **Deux personnes sur le même match.** Si elles le modifient en même temps, la dernière qui enregistre remplace le travail de l'autre (`save()`, dans `web/js/core/backend-online.js`).
- **Les documents supprimés restent** dans la base, marqués `deleted`.
- **Les règles de sécurité se publient à la main.** Un oubli laisse le site plus récent que ses règles.

### Services gratuits

- Firestore limite les lectures et les écritures par jour. Le site le dit quand la limite est atteinte, et repart le lendemain.
- YouTube limite les envois. Le site affiche alors un message.
- GitHub peut arrêter une tâche quotidienne sur un dépôt resté 60 jours sans activité. La tâche se réactive à chaque passage.
- Les sources de données peuvent changer de forme ou disparaître. Le site garde alors ce qu'il a déjà, sans rien de nouveau.

### Projet

- Le dossier `EXODE` n'est pas suivi par git. Une erreur dans `web/` ou `outils/` ne se rattrape que depuis la dernière version publiée, et `outils/` n'est publié qu'en petite partie.
- Les essais demandent Windows, Edge et des captures privées : ils ne tournent pas sur un autre ordinateur sans adaptation.

## Restes à nettoyer

Aucun n'empêche le site de marcher.

| Où | Constat |
|---|---|
| `GUIDE.md` | Décrit encore l'installation de l'application Android |
| `outils/publier.py` | Publiait l'application Android : ne sert plus |
| `web/js/core/digits.js` et `web/js/core/ocr-parse.js` | Des commentaires parlent encore de la lecture faite par Android |
| `web/js/core/store.js` | Le commentaire qui liste les phases oublie `closed` |
| `outils/essais/tout.py` | Son exemple `base:visite,rapide` ne lance que `rapide` : les passages s'appellent `visite-membres` et `visite-suite` |
| `outils/essais/hors_ligne.py` | Simule encore l'ancien chemin `/exode/`, alors que le site est à la racine de son adresse |
| `android/app/build.gradle` | Reconstruire l'application y mettrait le site actuel, pas la version 1.4.1 |
