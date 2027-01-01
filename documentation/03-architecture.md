# 3. Architecture

[Accueil](README.md) · Page précédente : [2. Technologies](02-technologies.md) · Page suivante : [4. Données et sécurité](04-donnees-et-securite.md)

Le site est une **application à page unique** : le navigateur charge une seule page, et le JavaScript change ce qu'elle montre.

## Les couches

```mermaid
flowchart TB
  ecrans["Écrans<br/>web/js/views/"]
  kit["Composants<br/>web/js/ui/"]
  cadre["Navigation et cadre<br/>web/js/app.js"]
  calculs["Calculs sans affichage<br/>stats.js, draft.js, ocr-parse.js…"]
  etat["État en mémoire<br/>web/js/core/store.js"]
  facade["Façade des données<br/>web/js/core/backend.js"]
  enligne["Mode en ligne<br/>backend-online.js"]
  local["Mode local<br/>backend-local.js"]
  firestore[("Firestore")]
  idb[("IndexedDB")]
  cadre --> ecrans
  ecrans --> kit
  ecrans --> calculs
  ecrans -->|"lisent"| etat
  ecrans -->|"demandent un changement"| facade
  facade --> enligne
  facade --> local
  enligne -->|"écrit"| etat
  local -->|"écrit"| etat
  enligne <--> firestore
  local <--> idb
  etat -->|"prévient"| cadre
```

La règle centrale est écrite en tête de `web/js/core/store.js` : « Les écrans lisent ici ; seul le "backend" y écrit. » Les données circulent donc dans un seul sens : un écran demande un changement à la façade, la façade l'écrit, l'état change, l'écran se redessine.

Seule exception voulue : la discussion. Ses messages restent dans `web/js/core/chat.js`, parce qu'il en arrive sans arrêt et qu'un redessin fermerait le clavier. L'état ne garde que ce qui sert à compter les messages non lus.

## Le démarrage

```mermaid
sequenceDiagram
  participant N as Navigateur
  participant B as boot.js
  participant V as visit.js
  participant M as main.js
  participant R as app.js
  participant D as backend-online.js
  N->>B: charge index.html puis boot.js
  alt Personne de passage
    B->>V: visit()
    V-->>B: faux si la page visiteurs est fermée
  end
  opt Membre, ou page visiteurs fermée
    B->>M: importe main.js
    M->>M: setRoutes(), enregistre sw.js
    M->>R: startRouter()
    R-->>N: écran d'attente
    M->>D: useOnline() puis start()
    D-->>R: la phase change, l'écran suit
  end
```

1. **`web/js/boot.js`** décide qui arrive. La fonction `inside()` reconnaît un membre à une adresse interne (`#/…`), à un site installé, ou à une marque laissée sur l'appareil à la dernière connexion.
2. **`web/js/main.js`** déclare les écrans, enregistre le service worker, lance la navigation, puis les données.
3. Si un fichier n'arrive pas, `boot.js` recharge la page une fois tout seul, puis affiche un bouton « Réessayer ».

### Les phases

La variable `state.phase` dit où en est la personne. Tant qu'elle ne vaut pas `app`, c'est `gate()`, dans `web/js/views/gate.js`, qui dessine l'écran.

```mermaid
stateDiagram-v2
  [*] --> boot
  boot --> welcome: aucune base configurée
  boot --> auth: personne de connecté
  auth --> boot: connexion réussie
  boot --> join: compte sans club
  boot --> app: membre actif
  boot --> blocked: accès retiré
  boot --> closed: règles non publiées
  join --> app: code d'invitation accepté
  app --> blocked: accès retiré
  app --> auth: déconnexion
  welcome --> app: mode local
```

La phase `closed` arrive quand la base refuse une lecture que les règles autorisent toujours : c'est le signe qu'elles ne sont pas publiées (`openAccount()`, dans `web/js/core/backend-online.js`). Le commentaire de `state.phase`, dans `store.js`, oublie cette phase.

## La navigation

Les adresses utilisent la partie après le `#` (`#/match/abc`). Le serveur ne la reçoit jamais : un hébergement de fichiers simples suffit, sans réglage.

`setRoutes()` reçoit la liste des écrans : une adresse, une fonction, un onglet.

```js
['match/:id', Match, 'matchs'],
['match/:id/modifier', MatchEdit, 'matchs'],
```

Un morceau qui commence par `:` est un paramètre. `match()`, dans `web/js/app.js`, compare l'adresse à chaque modèle et rend le premier qui convient. Une adresse inconnue mène à l'accueil.

### Le contrat d'un écran

Un écran est une fonction. Elle reçoit les paramètres de l'adresse et rend un objet qui décrit ce qu'il faut montrer :

| Champ | Rôle |
|---|---|
| `title` | Titre de la barre du haut et de l'onglet |
| `body` | Contenu de la page |
| `sub` | Zone qui reste sous le titre pendant le défilement |
| `actions` | Boutons de la barre du haut |
| `fab` | Bouton principal : flottant sur téléphone, dans la barre sur PC |
| `wide` | Utiliser toute la largeur |
| `live` | `false` si l'écran se redessine lui-même |
| `shown` | Fonction appelée une fois l'écran affiché |

`build()` appelle cette fonction et place le résultat. Si elle échoue, l'erreur reste dans cet écran : « Cet écran n'a pas pu s'afficher ». Le reste du site continue.

### Quand l'écran se redessine

Tout changement de l'état prévient `startRouter()`, qui regroupe les redessins sur la prochaine image (`requestAnimationFrame`). Le redessin est complet : l'écran est refait en entier, puis la position de défilement est remise. Trois précautions évitent de gêner la personne :

- rien ne se redessine sous un champ en cours de saisie ; le redessin attend que le champ perde la main (`focusout`) ;
- un écran qui a déclaré `live: false` n'est jamais refait par la navigation : c'est le cas de la discussion, de l'aide de draft, de la saisie d'un match et de la page « Le club » ;
- la position de défilement de chaque page visitée est gardée pour le bouton retour (`onHash()`).

Les choix faits dans un écran, comme un filtre ou un onglet, survivent aux redessins grâce à `ui(clé, valeurs de départ)`.

## L'état en mémoire

`web/js/core/store.js` garde un seul objet, `state`, et deux façons de le changer :

| Fonction | Ce qu'elle fait |
|---|---|
| `patch(p)` | Change des valeurs simples : la phase, le membre, les réglages… |
| `applyChanges(col, changes)` | Applique des changements à une collection : ajoute, remplace ou retire des documents |
| `subscribe(fn)` | Demande à être prévenu à chaque changement ; rend la fonction qui arrête |
| `get(col, id)` et `list(col, test)` | Lisent un document, ou une liste |

`emit()` regroupe les annonces : dix changements de suite ne préviennent qu'une fois, grâce à `queueMicrotask`.

Le même fichier répond aux questions de tous les écrans : `players(teamId)`, `matches(teamId)`, `can(droit, équipe)`. Certaines réponses sont calculées à la lecture et jamais enregistrées. Par exemple, `claim()` rattache une ancienne partie à un joueur dont la fiche a été créée après coup, d'après son pseudo.

## L'accès aux données

`web/js/core/backend.js` est la seule porte vers les données. Derrière, deux versions ont les mêmes fonctions (`save`, `remove`, `rsvp`, `saveClub`, `saveRoles`, `saveSettings`) :

| Mode | Fichier | Où vont les données | Quand |
|---|---|---|---|
| En ligne | `web/js/core/backend-online.js` | Firestore, avec une copie dans l'appareil | Le cas normal |
| Local | `web/js/core/backend-local.js` | IndexedDB, sur cet appareil seulement | Si aucune base n'est configurée, ou si l'appareil avait choisi ce mode |

Le mode local sert aux essais (`outils/essais/serveur.py 8123`) : la configuration de la base étant écrite dans `web/js/config.js`, le site publié démarre toujours en ligne, sauf sur un appareil resté en mode local. Quand un club local passe en ligne, ses données sont proposées à l'envoi (`enter()`, dans `web/js/main.js`).

Le fonctionnement du mode en ligne est détaillé dans la [page 4](04-donnees-et-securite.md).

## L'interface

- **`h()`**, dans `web/js/core/dom.js`, fabrique les éléments : `h('div.carte', { onclick }, 'texte')`. Un texte devient toujours un nœud texte, jamais du HTML : un pseudo piégé ne peut pas exécuter de code.
- **`web/js/ui/kit.js`** contient les composants : boutons, champs, lignes, fenêtres, messages courts, choix d'un champion.
- **`web/js/ui/charts.js`** dessine les graphiques en SVG (un format d'image fait de formes, que le navigateur dessine).
- **`web/css/app.css`** s'adapte à la largeur de l'écran. Les onglets sont en bas sur un téléphone, sur le côté à partir de 860 pixels ou téléphone couché, et remplacés par un menu complet à gauche à partir de 1200 pixels (`sideMenu()`, dans `web/js/views/more.js`).

Les fenêtres gèrent seules la touche Échap, le déplacement au clavier et le bouton retour d'Android (`sheet()`).

## La page visiteurs

`web/js/visit.js` est un petit programme à part. Il n'utilise ni l'état, ni le SDK de Firebase : il lit un seul document, `public/site`, par une simple requête web. La page s'ouvre donc vite, même la première fois.

Il montre d'abord la dernière page connue, gardée dans l'appareil, puis la remplace si elle a changé. Le contenu de ce document est préparé par les appareils du staff (voir [page 4](04-donnees-et-securite.md#ce-que-voient-les-visiteurs)).
