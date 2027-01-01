# 11. Lancer, tester, publier

[Accueil](README.md) · Page précédente : [10. Choix techniques](10-choix-techniques.md) · Page suivante : [12. Limites](12-limites.md)

Toutes les commandes se tapent dans PowerShell, depuis le dossier `EXODE`.

## Ce qu'il faut

| Pour | Outil | À savoir |
|---|---|---|
| Ouvrir le site sur le PC | Python 3 | Aucune bibliothèque à installer |
| Publier | Python 3, git, et le droit d'écrire dans le dépôt GitHub | Aucune bibliothèque à installer |
| Refaire les planches d'icônes, lancer certains essais | Pillow, bibliothèque d'images pour Python | À installer à part |
| Essais avec la base simulée | Java 11 ou plus | Le projet contient Java 17, dans `outils/jdk/` |
| Essais à l'écran | Microsoft Edge | Son chemin est écrit dans `outils/essais/bureau.py` |

## Lancer le site sur un PC

```powershell
python outils/essais/serveur.py 8123
```

Ouvrir ensuite <http://127.0.0.1:8123/>, puis choisir « Commencer sans la base ». Tout reste dans ce navigateur : rien ne touche les données de l'équipe. Après un changement dans `web/`, recharger la page suffit.

Le serveur a trois modes :

| Commande | Données utilisées |
|---|---|
| `serveur.py 8123` | Aucune base : club local, pour regarder et essayer |
| `serveur.py 8124 emu` | Base et comptes simulés sur le PC, pour les essais |
| `serveur.py 8125 vrai` | **La vraie base.** Chaque geste touche les données de l'équipe : à éviter. |

Dans les deux premiers modes, le serveur remplace `web/js/config.js` à la volée. Le fichier lui-même ne change pas.

## Les essais

Ils sont dans `outils/essais/`. La plupart ouvrent le site dans un Edge invisible, font les gestes d'une personne et regardent le résultat.

### Préparer

Six programmes doivent tourner, chacun dans son propre terminal.

1. La base simulée :

```powershell
& "outils\jdk\jdk-17.0.21.1+2\bin\java.exe" "-Duser.language=en" "-Duser.country=US" -Xmx900m -jar outils\firestore\cloud-firestore-emulator-v1.19.8.jar --host=127.0.0.1 --port=8085
```

2. Les comptes simulés :

```powershell
python outils/essais/auth_simulee.py
```

3. Le faux YouTube :

```powershell
python outils/essais/faux_youtube.py
```

4. Le site sans base :

```powershell
python outils/essais/serveur.py 8123
```

5. Le site avec la base simulée :

```powershell
python outils/essais/serveur.py 8124 emu
```

6. Le navigateur invisible :

```powershell
python outils/essais/bureau.py demarre
```

Les guillemets de la première commande comptent : sans eux, PowerShell coupe `-Duser.language=en` en deux.

### Lancer

Tous les essais :

```powershell
python outils/essais/tout.py
```

Quelques-uns seulement :

```powershell
python outils/essais/tout.py "base:regles,semer,rapide"
```

`tout.py` a deux files, qui avancent en même temps : `base` (33 passages, avec la base simulée) et `seul` (35 passages, sans base). Les noms exacts sont dans `FILES`, en tête du fichier.

Dans la file `base`, l'ordre compte. `regles` charge les règles dans la base simulée, et `semer` y met un club inventé. Sans eux, les autres échouent.

L'écran montre une ligne par passage. Le détail va dans `outils/captures/essais/`, un fichier par passage.

À la fin, fermer le navigateur invisible, puis les autres terminaux :

```powershell
python outils/essais/bureau.py arrete
```

### Ce que vérifie chaque essai

Les noms sont ceux des scripts, sans `.py`. `tout.py` en coupe certains en plusieurs passages, par exemple `visite-membres` et `visite-suite`.

| Sujet | Essais | Ce qui est vérifié |
|---|---|---|
| Sécurité | `regles`, `droits`, `roles` à `roles4`, `renvoi` | Ce que chaque rôle peut lire et écrire, l'accès retiré puis rendu, le site face à d'anciennes règles |
| Comptes | `entree`, `retrouve`, `pseudos` | Lien d'invitation, compte relié à ses parties passées, pseudo reconnu |
| Visiteurs | `visite` | Ce que la page montre, et ce qu'elle ne montre jamais |
| Données | `rapide`, `hors_ligne` | Gestes très rapprochés, refus de la base, site sans réseau, mise à jour d'un bloc |
| Captures | `capture_ecran`, `objets`, `champion` | Lecture de vraies captures, objets reconnus, champion corrigé |
| Calculs | `calculs`, `draft`, `aide_draft` | Statistiques, justesse de l'aide de draft, son écran |
| Vocal et vidéos | `vocal_site`, `envoi`, `video` | Deux appareils ensemble, langage de l'ancienne application, envoi coupé puis repris |
| Écran | `textes`, `saisie`, `formats` | Aucune erreur affichée, clavier qui reste ouvert, rien qui dépasse, du petit téléphone au grand écran |
| Code | `imports` | Imports inutiles ou introuvables, exports jamais utilisés |

Les autres scripts du dossier sont plus anciens : beaucoup pilotaient l'application Android. `tout.py` ne les lance pas.

### À savoir

- **Mémoire.** Pas plus de deux essais à la fois : au-delà, le PC en manque (en-tête de `tout.py`).
- **Captures privées.** `outils/essais/captures/` contient de vraies images du club. Elles servent aux essais et ne doivent jamais être publiées. Sans elles, les essais de lecture ne tournent pas.

### Où lire les résultats

Chaque passage écrit le sien dans `outils/captures/essais/`, dans un fichier à son nom. Ces fichiers disent ce qui s'est passé la dernière fois, pas ce que vaut le code d'aujourd'hui : après un changement, relancer l'essai.

## Publier

```mermaid
flowchart TB
  code["web/<br/>code terminé et essayé"]
  numero["Augmenter APP_VERSION<br/>dans web/js/config.js"]
  commande["publier_site.py<br/>avec une phrase qui décrit le changement"]
  recent{"Numéro plus grand<br/>que celui en ligne ?"}
  arret["Arrêt, rien n'est envoyé"]
  jour["donnees()<br/>récupère les données du jour"]
  construit["construit(), tache(), documentation()<br/>copient web/ et ces pages dans site/,<br/>écrivent les empreintes"]
  controle{"controle()<br/>rien de personnel,<br/>aucun réglage d'essai ?"}
  envoi["git commit, git push"]
  compare["verifie()<br/>compare chaque fichier en ligne"]
  code --> numero
  numero --> commande
  commande --> recent
  recent -->|"non"| arret
  recent -->|"oui"| jour
  jour --> construit
  construit --> controle
  controle -->|"non"| arret
  controle -->|"oui"| envoi
  envoi --> compare
```

1. Augmenter `APP_VERSION` dans `web/js/config.js`.
2. Lancer les essais touchés par le changement.
3. Publier :

```powershell
python outils/publier_site.py "Ce qui change, en une phrase."
```

Pour comparer seulement ce qui est en ligne à ce qui est sur le PC :

```powershell
python outils/publier_site.py verifie
```

GitHub met une à plusieurs minutes à publier. La comparaison attend toute seule, puis dit de recommencer plus tard si c'est trop long.

### Ce qu'il ne faut pas faire

- **Ne rien modifier dans `site/`.** Son contenu est effacé et refait à chaque publication.
- **Ne rien écrire de privé dans `documentation/`.** Ces pages partent avec le site, dans un dépôt public. `controle()` n'arrête que les adresses mail, les clés privées et les chemins de PC.
- **Ne plus se servir de `outils/publier.py`.** Il publiait l'application Android.
- **Ne pas toucher à `ancien-site/`.** Il renvoie la première adresse du site vers la nouvelle.

### Si les règles de sécurité ont changé

`publier_site.py` ne les envoie pas à Firebase. Il faut copier `firebase/firestore.rules` dans la console de Firebase, « Firestore Database », « Règles », puis « Publier ». Mieux vaut le faire avant de publier le site. Un essai `regles` réussi est indispensable avant.

### Revenir en arrière

Un numéro plus petit est refusé. Il faut donc republier l'ancien code avec un numéro **plus grand** que celui en ligne. Comme `web/` n'est pas suivi par git, l'ancien code se reprend dans l'historique git de `site/`, avec deux précautions :

- garder le `sw.js` de `web/`, dont la liste est vide : celui de `site/` est déjà rempli, et `construit()` le refuserait ;
- ne pas reprendre les dossiers `.github/` et `documentation/` : `tache()` et `documentation()` les ajoutent après coup.

Cette manœuvre est déduite du code. Elle n'a pas été essayée.

## Conventions

| Sujet | Règle suivie |
|---|---|
| Langue | Commentaires et textes en français. Noms du code en anglais dans `web/js/`, surtout en français dans `outils/`. |
| Commentaires | Ils disent pourquoi, pas seulement quoi. En tête de fichier : à quoi il sert. |
| Valeur inconnue | `null`, jamais 0 : une stat absente n'entre pas dans une moyenne (`web/js/core/stats.js`) |
| Dates | En millisecondes dans la mémoire, converties à la lecture par `ms()`, dans `backend-online.js` |
| Suppression | Une marque `deleted`, jamais un effacement, pour les données synchronisées |
| Élément de page | Toujours avec `h()`, jamais avec du HTML en texte |
| Calculs | À part, dans `web/js/core/`, sans rien afficher |
| Droits | `can()` dans l'écran, **et** la règle dans `firebase/firestore.rules` |
| Secrets | Aucun dans `web/` : tout ce qui s'y trouve est public |

## Recettes courantes

### Ajouter un écran

1. Créer un fichier dans `web/js/views/`. Il exporte une fonction qui rend la description de l'écran ([contrat d'un écran](03-architecture.md#le-contrat-dun-écran)).
2. L'importer dans `web/js/main.js`, et ajouter son adresse à `setRoutes()`.
3. Ajouter une ligne à `clubPages()` ou à `adminPages()`, dans `web/js/views/more.js`, pour qu'il soit dans le menu.

### Ajouter une collection de données

1. L'ajouter à `COLLECTIONS`, dans `web/js/core/store.js`.
2. L'ajouter à `DELTA`, dans `web/js/core/backend-online.js`, si elle se synchronise par différences.
3. Écrire ses règles dans `firebase/firestore.rules`, et des cas dans `outils/essais/regles.py`.
4. Lui donner un nom dans `LABELS`, dans `web/js/views/admin.js`. Elle entre d'elle-même dans la sauvegarde, et l'écran de sauvegarde a besoin de ce nom.
5. Publier les règles à la main, puis le site.

### Ajouter un droit

1. L'ajouter à `PERMS` et à `DEFAULT_PERMISSIONS`, dans `web/js/core/constants.js`.
2. S'il se donne équipe par équipe, l'ajouter à `SCOPED`, dans `web/js/core/store.js`.
3. Le vérifier avec `can()` dans l'écran, et dans les règles de la base.

### Changer un fichier du lecteur de captures

Changer `KEEP` et `SIZES`, dans `web/js/core/reader-worker.js`. Sinon, les appareils gardent l'ancien fichier ou refusent le nouveau.

### Changer le contenu de la page visiteurs

Augmenter `FORMAT`, dans `web/js/core/showcase.js`. Un appareil resté sur l'ancienne version ne remplacera alors pas la nouvelle page par l'ancienne.

### Régler l'aide de draft

Changer les constantes en tête de `web/js/core/draft.js`, puis lancer l'essai `draft`. Il échoue si la justesse baisse trop ([page 7](07-aide-de-draft.md#ce-que-valent-ces-conseils)).
