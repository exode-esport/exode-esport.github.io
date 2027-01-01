# Documentation technique du site EXODE

EXODE est une équipe de Wild Rift. Son site rassemble les matchs, les statistiques, le calendrier, la discussion, le vocal, les vidéos, les fiches des adversaires et une aide de draft (la draft est le choix des champions avant une partie). Il s'ouvre dans un navigateur, sur téléphone et sur PC : <https://exode-esport.github.io/>.

Ces pages décrivent la **version 2.6.2**, celle que porte `APP_VERSION` dans `web/js/config.js`. Elles s'adressent à un développeur qui découvre le projet.

## L'essentiel

- **Pas de construction.** Le site est du JavaScript écrit à la main, sans framework ni compilation : les fichiers servis sont les fichiers écrits.
- **Pas de serveur à nous.** GitHub Pages sert les fichiers, Firebase garde les comptes et les données, YouTube garde les vidéos.
- **Les calculs se font sur l'appareil.** Lecture des captures d'écran, statistiques, aide de draft : rien ne passe par un serveur de calcul.
- **La base vérifie tout.** Chaque lecture et chaque écriture passe par les règles de `firebase/firestore.rules`, quoi que fasse le site.
- **Le site s'ouvre sans réseau.** L'appareil garde une version entière du site, ou aucune.

```mermaid
flowchart LR
  subgraph appareil["Téléphone ou PC"]
    site["Site EXODE<br/>dans le navigateur"]
    copie[("Copies gardées<br/>site et données")]
    site <--> copie
  end
  sources["WRPedia, Riot, Tencent<br/>parties pros, champions, objets"]
  actions["GitHub Actions<br/>une fois par jour"]
  pages["GitHub Pages<br/>fichiers du site"]
  firebase["Firebase<br/>comptes et base Firestore"]
  youtube["YouTube<br/>vidéos"]
  autres["Appareils des coéquipiers"]
  sources --> actions
  actions -->|"données du jour"| pages
  pages -->|"fichiers"| site
  site <-->|"données de l'équipe"| firebase
  site -->|"envoi direct"| youtube
  site <-->|"voix, en direct"| autres
```

## Les pages

| Page | Ce qu'on y trouve |
|---|---|
| [1. Vue d'ensemble](01-vue-d-ensemble.md) | À quoi sert le site, qui l'utilise, où est rangé quoi, l'ancienne application Android |
| [2. Technologies](02-technologies.md) | Langages, services, bibliothèques et outils, avec leur rôle et leur version |
| [3. Architecture](03-architecture.md) | Démarrage, navigation, état en mémoire, accès aux données, interface |
| [4. Données et sécurité](04-donnees-et-securite.md) | Collections Firestore, synchronisation, comptes, rôles, règles de sécurité |
| [5. Patterns](05-patterns.md) | Les façons de faire qui reviennent dans le code, avec un exemple précis pour chacune |
| [6. Lecture des captures](06-lecture-des-captures.md) | Comment une capture d'écran devient les chiffres d'une partie |
| [7. Aide de draft](07-aide-de-draft.md) | Le modèle, ses formules, ses résultats mesurés et leurs limites |
| [8. Vocal et vidéos](08-vocal-et-videos.md) | Les voix d'un appareil à l'autre, l'envoi de vidéos sur YouTube |
| [9. Hors ligne et mises à jour](09-hors-ligne-et-mises-a-jour.md) | Installation d'une version, changement de version, données renouvelées chaque jour |
| [10. Choix techniques](10-choix-techniques.md) | Chaque choix visible dans le code, la raison quand le code la donne, les conséquences |
| [11. Lancer, tester, publier](11-lancer-tester-publier.md) | Les commandes, les essais, la mise en ligne, les conventions, les recettes courantes |
| [12. Limites](12-limites.md) | Ce que les essais simulent, les limites visibles dans le code, les restes à nettoyer |

## Par où commencer

| Besoin | Lire |
|---|---|
| Comprendre le projet en un quart d'heure | Pages 1 et 3 |
| Modifier ou ajouter un écran | Page 3, puis les recettes de la page 11 |
| Toucher aux données ou aux droits | Page 4, en entier, avant d'écrire une ligne |
| Publier une nouvelle version | Page 11 |
| Savoir pourquoi c'est fait ainsi | Page 10 |
| Chercher d'où vient un problème | Page 12, puis la page du sujet |

## Comment lire ces pages

- **Le code est la seule source de vérité.** Tout ce qui est écrit ici a été tiré des fichiers du projet. Si une page et le code se contredisent, le code a raison et la page est à corriger.
- Les chemins partent du dossier `EXODE` : `web/js/app.js` est le fichier `EXODE/web/js/app.js`.
- Les fonctions sont citées par leur nom, sans numéro de ligne : les lignes bougent à chaque version.
- Un terme technique est expliqué à sa première apparition. Les technologies sont toutes définies dans la [page 2](02-technologies.md).
- Une raison n'est donnée que si un commentaire ou un texte du code l'écrit. Sinon, la page décrit le choix sans l'expliquer.
- Les commentaires du code sont en français et expliquent souvent le pourquoi. Si un commentaire contredit ce que fait le code, c'est le comportement du code qui compte.
- Les chiffres qui changent (nombre de champions, de parties, résultats d'essais) ne sont pas recopiés : la page dit où les lire.
- Ces pages ne contiennent ni clé, ni mot de passe, ni adresse mail, ni nom de joueur, ni vrai match. Il faut que cela reste ainsi.
