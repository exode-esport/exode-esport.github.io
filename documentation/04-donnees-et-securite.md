# 4. Données et sécurité

[Accueil](README.md) · Page précédente : [3. Architecture](03-architecture.md) · Page suivante : [5. Patterns](05-patterns.md)

Les données de l'équipe sont dans Firestore. Le navigateur lui parle directement, sans programme à nous entre les deux. C'est donc la base elle-même qui vérifie les droits.

## Modèle de données

Une **collection** est un tiroir, un **document** est une fiche dans ce tiroir. Les liens ci-dessous sont de simples identifiants notés dans les documents : Firestore ne les contrôle pas.

```mermaid
erDiagram
  members ||--o| people : "personId"
  people }o--o{ teams : "teamIds"
  matches }o--o| teams : "teamId"
  matches ||--o{ games : "games"
  games ||--o{ rows : "p et e"
  rows }o--o| people : "pid"
  events }o--o| teams : "teamId"
  drafts }o--o| teams : "teamId"
  notes }o--o| people : "personId"
  slots ||--|| people : "même identifiant"
  solo ||--|| people : "même identifiant"
  invites ||--o{ members : "invite"
```

`games` et `rows` ne sont pas des collections : les parties sont rangées dans leur match, et les dix joueurs dans leur partie.

| Collection | Contenu d'un document |
|---|---|
| `teams` | Nom, sigle, couleur, logo, niveau, ordre d'affichage |
| `people` | Fiche d'un joueur ou d'un membre du staff : pseudo, voie, équipes, champions, photo. `uid` la relie à un compte. |
| `matches` | Équipe, date, type, adversaire, parties, vidéos, notes. Un match entre deux autres équipes porte `watch` et range ses parties dans `seen` au lieu de `games`. |
| `events` | Rendez-vous : type, date, équipe, réponses de chacun dans `rsvp` |
| `slots` | Soirs libres d'une personne, 60 jours au plus |
| `drafts` | Composition préparée : champions, bans, plan de jeu |
| `notes` | Retour ou objectif. `audience` dit qui peut le lire. |
| `news` | Annonce du staff |
| `rivals` | Fiche d'un adversaire, en complément de ce que les matchs disent déjà |
| `faces` | Portrait d'un champion corrigé à la main, pour mieux le reconnaître la fois suivante |
| `solo` | Ancien relevé du rang classé, écrit par l'application Android |
| `members` | Un document par compte : rôle, équipes, état de l'accès |
| `invites` | Code d'invitation : rôle, équipes, nombre d'usages, date limite |

À côté de ces treize collections, déclarées dans `COLLECTIONS` (`web/js/core/store.js`) :

| Chemin | Contenu |
|---|---|
| `config/club`, `config/permissions`, `config/settings` | Nom et logo du club, droits de chaque rôle, réglages |
| `public/site` | La page visiteurs, prête à afficher |
| `chat/{salon}/msgs` | Messages de la discussion |
| `voice`, `calls` | Qui est dans le vocal, et les rendez-vous entre deux appareils (voir [page 8](08-vocal-et-videos.md)) |
| `config/app`, `apk` | Mises à jour de l'ancienne application Android |

Une partie (`games[]`) contient le résultat, la durée, le camp, les bans, les totaux d'équipe, puis deux listes : `p` pour nos joueurs et `e` pour ceux d'en face. Chaque ligne porte le champion, la voie et les chiffres. **Un chiffre inconnu est absent, il ne vaut jamais zéro** : les moyennes ne comptent que ce qui a été vu (`web/js/core/stats.js`).

Les photos et les logos sont réduits dans le navigateur, puis écrits en texte dans le document (`shrinkImage()`, dans `web/js/ui/kit.js`). Il n'y a pas de stockage de fichiers.

## Synchronisation

L'offre gratuite de Firestore limite le nombre de lectures par jour. Le mode en ligne est construit autour de cette limite, comme le dit l'en-tête de `web/js/core/backend-online.js`.

### Lire : seulement ce qui a changé

Chaque document porte `updatedAt`, la date de sa dernière modification, écrite par le serveur. Pour chaque collection, `syncDelta()` :

1. affiche tout de suite la copie gardée dans l'appareil ;
2. demande au serveur les seuls documents modifiés depuis la dernière synchronisation, avec cinq minutes de marge (`OVERLAP`) ;
3. reste à l'écoute : tout changement arrive ensuite de lui-même.

`markSynced()` note la date jusqu'à laquelle la copie est complète. La date du dernier document gardé ne suffirait pas : la personne a pu écrire elle-même un document sans avoir encore reçu ce que les autres ont fait avant.

### Effacer : une marque, pas une disparition

Un document vraiment effacé ne serait jamais « modifié depuis hier » : les autres appareils ne sauraient pas qu'il a disparu. `remove()` écrit donc `deleted: true`, et chaque appareil le retire de ce qu'il montre. Seuls les membres et les invitations sont effacés pour de bon, car eux ne passent pas par cette synchronisation.

### Écrire : visible tout de suite

```mermaid
sequenceDiagram
  participant E as Écran
  participant B as backend-online.js
  participant S as store.js
  participant F as Firestore
  E->>B: save('matches', match)
  B->>F: envoie l'écriture
  B->>S: show() affiche le changement
  S-->>E: l'écran se redessine
  alt Acceptée
    F-->>B: confirmation
    B->>B: pending baisse de un
  else Refusée par les règles
    F-->>B: permission-denied
    B->>S: undo() remet la version d'avant
    S-->>E: l'écran revient en arrière, avec un message
  end
```

- Le changement s'affiche sans attendre le réseau. Hors ligne, il part au retour de la connexion.
- `state.pending` compte les écritures en route.
- `withMine()` garde à l'écran ce que la personne vient de changer, même si une écoute en retard apporte l'ancienne version.
- Chaque écriture porte `stamp()` : l'heure du serveur et le compte de la personne. Les règles exigent ce tampon pour toutes les fiches de l'équipe.

`save()` n'envoie que les champs qu'on lui donne. Deux écritures sur des champs différents d'un même document se complètent ; sur un même champ, la dernière arrivée l'emporte. Les parties d'un match forment un seul champ : deux personnes qui modifient le même match en même temps peuvent donc s'écraser.

## Comptes et invitations

La connexion se fait par adresse mail et mot de passe, avec Firebase Authentication. Avoir un compte ne donne accès à rien : il faut un document dans `members`.

- **Le premier compte** crée le club et en devient le propriétaire (`createClub()`, règle `founding()`).
- **Les suivants** ont besoin d'un code de huit caractères, sans lettres qui se confondent (`createInvite()`).

```mermaid
sequenceDiagram
  participant A as Admin
  participant F as Firestore
  participant P as Nouvelle personne
  A->>F: createInvite() : rôle, équipes, usages, date limite
  A-->>P: lien ou code
  P->>F: crée son compte, puis join(code)
  Note over P,F: en un seul lot : membre créé, fiche reliée, usage compté
  F->>F: invited() compare le rôle et les équipes au code
  F-->>P: accepté, ou tout est refusé
```

`join()` écrit tout dans un **lot** (`writeBatch`) : les écritures passent ensemble ou pas du tout. La règle `invited()` vérifie que le rôle et les équipes sont exactement ceux du code, et que le compteur d'usages augmente dans le même lot. Une personne ne peut donc pas choisir son rôle.

Un admin peut aussi bloquer un compte, ou fermer toutes ses sessions (`closeSession()`). L'appareil concerné efface alors sa copie des données, tout comme à la déconnexion (`erase()`).

## Rôles et droits

Il y a trois rôles et quatorze droits, déclarés dans `PERMS` (`web/js/core/constants.js`). Les valeurs de départ :

| Droit | Coach | Joueur |
|---|:---:|:---:|
| `club` : modifier le club et ses réglages | | |
| `teams` : gérer les équipes | | |
| `people` : gérer joueurs et staff | ✓ | |
| `matches` : gérer les matchs | ✓ | |
| `calendar` : gérer le calendrier | ✓ | |
| `drafts` : gérer les compositions | ✓ | |
| `notes` : écrire notes et objectifs | ✓ | |
| `staffNotes` : voir les notes du staff | ✓ | |
| `news` : publier des annonces | ✓ | |
| `invites` : inviter des membres | | |
| `self` : modifier sa propre fiche | ✓ | ✓ |
| `rsvp` : répondre aux évènements | ✓ | ✓ |
| `chat` : écrire dans la discussion | ✓ | ✓ |
| `voice` : parler dans le vocal | ✓ | ✓ |
| `ownTeamsOnly` : ces droits valent seulement dans ses équipes | ✓ | ✓ |

L'admin a tous les droits. Les deux autres colonnes se règlent sur l'écran « Droits », et sont gardées dans `config/permissions`.

Chaque droit est vérifié deux fois :

| Où | Fonction | À quoi elle sert |
|---|---|---|
| Dans le site | `can(droit, équipe)`, dans `web/js/core/store.js` | Cacher les boutons inutiles. Ce n'est pas une protection. |
| Dans la base | `can()`, `canIn()`, `canAmong()`, `canSome()`, dans `firebase/firestore.rules` | Refuser pour de vrai |

Ces deux versions doivent dire la même chose. Changer l'une oblige à changer l'autre.

## Les règles de sécurité

`firebase/firestore.rules` est la seule vraie barrière. Le site est public et son code aussi : n'importe qui peut envoyer une demande à la base sans passer par lui. Le fichier `web/js/config.js` contient l'identifiant du projet Firebase, qui n'est pas un secret.

Un exemple, les matchs :

```text
match /matches/{id} {
  allow read: if active();
  allow create: if stamped() && canIn('matches', next().teamId);
  allow update: if stamped() && canIn('matches', resource.data.teamId) && canIn('matches', next().teamId);
}
```

En clair : tout membre actif peut lire. Pour créer, il faut le tampon et le droit `matches` dans l'équipe du match. Pour modifier, il faut ce droit dans l'ancienne équipe **et** dans la nouvelle, sinon on pourrait prendre le match d'une autre équipe. Il n'y a aucune ligne `delete` : effacer est refusé, seule la marque `deleted` existe.

Les règles les plus importantes à connaître :

| Sujet | Règle |
|---|---|
| Lecture sans compte | Un seul document, `public/site` |
| Discussion | `inRoom()` : le salon du club pour tous, celui d'une équipe pour ses membres et les admins. Un coach lit les autres salons si l'admin a décoché « Seulement ses équipes ». Un joueur, jamais. |
| Message effacé | Son texte est vraiment vidé, pas seulement caché |
| Notes | Lisibles par leur auteur, leur `audience`, et qui a le droit `staffNotes` |
| Sa propre fiche | Une liste précise de champs, pas les équipes ni le rôle |
| Présence à un rendez-vous | Chacun ne peut répondre que pour lui |
| Propriétaire | Son rôle et son accès ne peuvent pas être changés par un autre admin |

Les tests de ces règles sont décrits en [page 11](11-lancer-tester-publier.md#les-essais).

### Publier de nouvelles règles

Elles ne partent pas avec le site : un admin les colle à la main dans la console de Firebase. Il peut donc arriver que le site soit plus récent que les règles. Dans ce cas, chaque partie refusée est notée dans `state.refused`, le reste continue de marcher, et l'écran concerné propose la marche à suivre (`refuse()` et `reopen()` dans `backend-online.js`, `rulesSteps()` dans `web/js/ui/kit.js`).

## Ce que voient les visiteurs

```mermaid
flowchart LR
  staff["Appareil d'un membre du staff<br/>showcase() prépare la page"]
  doc[("public/site<br/>un seul document")]
  visiteur["visit.js<br/>sans compte"]
  staff -->|"publish(), si le contenu a changé"| doc
  doc -->|"lecture libre"| visiteur
```

Les visiteurs ne lisent jamais les matchs eux-mêmes. `showcase()`, dans `web/js/core/showcase.js`, fabrique un résumé qui contient seulement ce qui peut être montré : résultats et scores, prochains matchs, équipes, vidéos cochées. Les stats n'y sont pas : elles ne peuvent donc pas fuir par cette page.

Chaque appareil du staff compare la page publiée à l'état du club, et la remplace si elle a changé. Un match, un joueur ou un rendez-vous peut être caché un par un (`hide`). Les joueurs inactifs ou à l'essai n'apparaissent pas.

La page est fermée par défaut. Un admin l'ouvre dans « Administration », « Page visiteurs ».

## Protections dans la page

- **Politique de sécurité du contenu**, dans `web/index.html` : tout est interdit par défaut, puis chaque source permise est nommée.
- **Jamais de HTML fabriqué à partir de données** : voir `h()` en [page 5](05-patterns.md#fabriquer-les-éléments-sans-html).
- **Export Excel** : une cellule qui commence par `=`, `+`, `-` ou `@` est neutralisée, pour qu'un tableur ne l'exécute pas (`csv()`, dans `web/js/views/admin.js`).
- **Liens** : un lien saisi par un membre est ramené à une adresse `https`, ou écarté (`safeUrl()`, dans `web/js/views/common.js`).

## Sauvegarde

L'écran « Sauvegarde et export » enregistre le club dans un fichier JSON (`backupData()`), et peut le restaurer (`importData()`). Le fichier ne contient ni les comptes, ni les invitations, ni les droits des rôles, ni la discussion, ni les soirs libres. Aucune sauvegarde n'est automatique.
