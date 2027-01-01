# 9. Hors ligne et mises à jour

[Accueil](README.md) · Page précédente : [8. Vocal et vidéos](08-vocal-et-videos.md) · Page suivante : [10. Choix techniques](10-choix-techniques.md)

## Ce qui est gardé dans l'appareil

| Réserve | Contenu | Rempli par | Vidé ou remplacé |
|---|---|---|---|
| Cache `exode-<version>` | Les fichiers du site | `install()`, dans `web/sw.js` | Quand la version suivante prend la main |
| Cache `donnees` | `jeu.json`, `pro.json`, planches d'icônes | `latest()`, dans `web/js/core/game-data.js`, et `sheet()`, dans `web/sw.js` | À chaque nouvelle copie |
| Cache `lecteur-1` | Lecteur de captures | `file()`, dans `web/js/core/reader-worker.js` | Quand ce nom change |
| Cache `partage` | Images partagées depuis Android | `shared()`, dans `web/sw.js` | Dès qu'elles sont lues |
| IndexedDB de Firestore | Copie des données de l'équipe, écritures en attente | SDK de Firebase | À la déconnexion (`erase()`) |
| IndexedDB `exode` | Club du mode local | `kvSet()`, dans `web/js/core/kv.js` | À la main, dans les réglages |
| localStorage, clés `exode.…` | Réglages, match en cours de saisie, dernière page visiteurs | `pref`, dans `web/js/core/kv.js` | Selon le réglage |

Hors ligne, le site s'ouvre, montre la dernière copie des données et accepte des changements. Ils partent au retour du réseau, et un bandeau le dit. Ce qui a besoin d'un autre appareil ou d'un service ne marche pas : vocal, envoi de vidéos, anciens messages, première connexion.

## Installer une version, entière ou pas du tout

Le danger d'un site hors ligne est de mélanger des fichiers de deux versions. `web/sw.js` l'évite avec une liste : chaque fichier du site, avec son **empreinte** (un court code calculé à partir du contenu, qui change dès qu'un octet change).

`outils/publier_site.py` écrit cette liste dans `sw.js` au moment de publier. Dans `web/`, elle est vide : pendant le développement, tout passe par le réseau.

```mermaid
flowchart TB
  nouveau["Le navigateur trouve un sw.js différent"]
  install["install()<br/>reprend les fichiers inchangés,<br/>télécharge les autres"]
  bon{"Toutes les empreintes<br/>sont bonnes ?"}
  garde["La version d'avant reste en place<br/>nouvel essai plus tard"]
  pret["La nouvelle version attend"]
  ouvert{"Page ouverte depuis<br/>moins de 4 secondes,<br/>ni vocal ni envoi ?"}
  message["Message « Nouvelle version »<br/>et son bouton"]
  bascule["La nouvelle version prend la main<br/>la page se recharge"]
  nouveau --> install
  install --> bon
  bon -->|"non"| garde
  bon -->|"oui"| pret
  pret --> ouvert
  ouvert -->|"oui"| bascule
  ouvert -->|"non"| message
  message -->|"appui sur « Mettre à jour »"| bascule
```

1. **`download()`** demande chaque fichier et calcule son empreinte. Un écart arrête l'installation. Cela arrive pendant les minutes où GitHub publie, quand certains fichiers sont nouveaux et d'autres encore anciens.
2. **`install()`** reprend dans l'ancien cache les fichiers qui n'ont pas changé. Une mise à jour ne télécharge donc que les différences.
3. **`web/js/main.js`** choisit le moment du changement. Si la page vient de s'ouvrir, il est immédiat. Sinon, un message le propose, car recharger la page couperait un vocal ou l'envoi d'une vidéo (`inUse()`).

Le site cherche une nouvelle version à chaque ouverture, puis au plus une fois par heure quand on revient sur la page.

## Les données du jour

Les champions, les objets et les parties pros changent plus souvent que le site. Ils suivent leur propre chemin, sans nouvelle version.

```mermaid
flowchart LR
  horaire["Chaque jour<br/>5 h 17 UTC"]
  tache["GitHub Actions<br/>donnees.yml"]
  wrpedia["WRPedia"]
  officiel["Riot et Tencent"]
  pros["pros.py<br/>parties pros"]
  jeu["jeu.py<br/>champions, objets, icônes"]
  change{"Quelque chose<br/>a changé ?"}
  rien["Rien n'est publié"]
  depot["Commit, puis mise en ligne"]
  appareil["latest()<br/>sur chaque appareil"]
  horaire --> tache
  tache --> pros
  tache --> jeu
  wrpedia --> pros
  officiel --> jeu
  pros --> change
  jeu --> change
  change -->|"non"| rien
  change -->|"oui"| depot
  depot --> appareil
```

La tâche est décrite dans `outils/donnees.yml`. `publier_site.py` la copie dans `site/.github/` avec les deux scripts : elle tourne sur GitHub, le PC n'a pas besoin d'être allumé. Elle se lance aussi à la main, dans l'onglet « Actions » du dépôt, et à chaque envoi qui la modifie.

### Ce qui protège d'une mauvaise lecture

| Risque | Protection |
|---|---|
| La source ne répond pas | Les données d'avant restent, et l'autre script tourne quand même |
| La source a changé de forme | `objets()` et `champions()`, dans `outils/jeu.py`, refusent une liste trop courte ou qui perd trop d'éléments d'un coup |
| Une partie pro incohérente | `parties()`, dans `outils/pros.py`, la laisse de côté : il faut dix champions différents, un gagnant et une date |
| La source disparaît | Une partie déjà gardée n'est jamais perdue |
| Un fichier piégé | `pros.py` lit le fichier de WRPedia comme du texte, sans jamais l'exécuter |
| Un objet quitte le jeu | Il garde son nom et son image pour les anciens matchs, et n'est plus conseillé |
| GitHub arrête les tâches d'un dépôt resté 60 jours sans activité | La tâche se réactive elle-même à chaque passage |

### Les planches d'icônes

Toutes les icônes des champions tiennent dans une seule image, `web/img/champions.webp`, et celles des objets dans `web/img/objets.webp`. `planche()`, dans `outils/jeu.py`, respecte une règle : **une case ne change jamais de place**. Un appareil qui a gardé une ancienne liste montre donc toujours les bonnes images.

L'adresse de chaque planche contient son empreinte. `sheet()`, dans `web/sw.js`, ne garde que la bonne version.

### Sur l'appareil

`latest()` donne tout de suite la copie de l'appareil, puis celle du réseau si elle est différente. Les champions et les objets sont relus à chaque ouverture de l'espace membres. Les parties pros ne le sont qu'à l'ouverture de l'aide de draft, au plus toutes les trois heures.
