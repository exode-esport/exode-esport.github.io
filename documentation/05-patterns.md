# 5. Patterns

[Accueil](README.md) · Page précédente : [4. Données et sécurité](04-donnees-et-securite.md) · Page suivante : [6. Lecture des captures](06-lecture-des-captures.md)

Un **pattern** est une solution connue à un problème qui revient souvent. Cette page liste ceux que le code utilise vraiment, avec un exemple précis et ce qu'il apporte.

| Famille | Patterns |
|---|---|
| Interface | [Écran décrit par une fonction](#écran-décrit-par-une-fonction) · [Éléments sans HTML](#fabriquer-les-éléments-sans-html) · [Fenêtre qui rend une réponse](#fenêtre-qui-rend-une-réponse) · [Affichage d'abord, calcul ensuite](#affichage-dabord-calcul-ensuite) · [État dans l'adresse](#état-dans-ladresse) |
| Données | [Magasin observable](#magasin-observable) · [Façade](#façade-à-deux-versions) · [Écriture optimiste](#écriture-optimiste) · [Suppression douce](#synchronisation-par-différences-et-suppression-douce) · [Calculer au lieu d'enregistrer](#calculer-au-lieu-denregistrer) · [Droits en données](#droits-rangés-dans-les-données) · [Ancienne copie d'abord](#ancienne-copie-dabord-nouvelle-ensuite) |
| Solidité | [Tout ou rien](#tout-ou-rien) · [Panne isolée](#panne-isolée) · [Réponse en retard ignorée](#réponse-en-retard-ignorée) · [Refuser une donnée suspecte](#refuser-une-donnée-suspecte) |
| Calcul | [Fonctions pures](#fonctions-pures) · [Travailleur à part](#travailleur-à-part) · [Proposer, puis faire vérifier](#proposer-puis-faire-vérifier) · [Charger à la demande](#charger-à-la-demande) |

## Interface

### Écran décrit par une fonction

**Problème.** Sans framework, chaque écran risque de gérer à sa façon son titre, ses boutons et ses erreurs.

**Exemple.** Un écran est une fonction qui rend un objet `{ title, body, actions, fab, live… }`. `build()`, dans `web/js/app.js`, se charge du reste. `News()`, dans `web/js/views/news.js`, en est un exemple court.

**Apport.** Un écran ne connaît pas le cadre qui l'entoure. Une erreur dans l'un d'eux ne casse pas les autres.

### Fabriquer les éléments sans HTML

**Problème.** Construire une page en collant du texte dans du HTML permet à un pseudo malveillant d'exécuter du code.

**Exemple.** `h()`, dans `web/js/core/dom.js` :

```js
h('div.carte', { onclick }, 'texte', autreElement)
```

Le texte passe toujours par un nœud texte du navigateur.

**Apport.** Cette famille d'attaques est écartée par construction. `h()` applique aussi la typographie française (`tidy()`) à tout ce qui s'affiche.

### Fenêtre qui rend une réponse

**Problème.** Une question comme « Supprimer ce match ? » oblige souvent à couper le code en plusieurs fonctions.

**Exemple.** `ask()`, dans `web/js/ui/kit.js`, rend une **promesse** : un objet qui donnera sa valeur plus tard. Le code attend la réponse sur une seule ligne, comme dans `enter()` (`web/js/main.js`) :

```js
const yes = await ask({ title: 'Envoyer tes données en ligne ?', … });
if (yes) { … }
```

`pickChampion()` fonctionne de la même façon.

**Apport.** Le code se lit dans l'ordre où la personne agit.

### Affichage d'abord, calcul ensuite

**Problème.** Un calcul un peu long fige l'écran juste après un appui.

**Exemple.** Dans `web/js/views/draft.js`, `draw()` montre tout de suite le champion choisi, puis laisse `drawAdvice()` calculer les conseils juste après l'image suivante. `study()` garde le dernier calcul en mémoire, et ne le refait que si les parties ou les réglages ont changé.

**Apport.** L'appui répond immédiatement, même sur un téléphone lent.

### État dans l'adresse

**Problème.** Partager une draft en cours demanderait de l'enregistrer quelque part.

**Exemple.** `write()` et `read()`, dans `web/js/views/draft.js`, rangent toute la draft dans l'adresse `#/draft/…`. `read()` contrôle chaque morceau reçu et ignore ce qui n'est pas un nom de champion possible.

**Apport.** Un lien suffit, sans écriture dans la base et sans droit particulier.

## Données

### Magasin observable

**Problème.** Plusieurs écrans montrent les mêmes données et doivent rester d'accord.

**Exemple.** `web/js/core/store.js` garde l'état et prévient ses abonnés : `subscribe(fn)` pour s'abonner, `patch()` et `applyChanges()` pour changer l'état, `emit()` pour prévenir une seule fois après une série de changements.

**Apport.** Une seule version des faits. Un écran ne sait pas d'où vient un changement : d'un appui ici, d'un coéquipier, ou de la copie locale.

### Façade à deux versions

**Problème.** Le même site doit marcher avec Firebase ou seulement sur un appareil.

**Exemple.** `web/js/core/backend.js` expose `save()`, `remove()`, `rsvp()`… et les transmet à `backend-online.js` ou à `backend-local.js`, choisis au démarrage par `useOnline()` ou `useLocal()`.

**Apport.** Aucun écran ne parle à Firebase. Changer de base demanderait de réécrire un fichier, pas le site.

### Écriture optimiste

**Problème.** Attendre le serveur après chaque appui rend le site lent, et inutilisable hors ligne.

**Exemple.** `write()`, dans `web/js/core/backend-online.js`, montre le changement tout de suite (`show()`), suit l'envoi (`track()`), et revient à la version d'avant en cas de refus (`undo()`).

**Apport.** Le site répond toujours vite. Une erreur se voit, et l'écran ne ment pas longtemps.

### Synchronisation par différences et suppression douce

**Problème.** Relire toutes les fiches à chaque ouverture dépasserait vite l'offre gratuite.

**Exemple.** `syncDelta()` ne demande que les documents modifiés depuis la dernière fois. `remove()` écrit `deleted: true` au lieu d'effacer, pour que la suppression soit vue comme une modification.

**Apport.** Peu de lectures, et un site utilisable hors ligne. En échange, les fiches effacées restent dans la base.

### Calculer au lieu d'enregistrer

**Problème.** Un chiffre enregistré à deux endroits finit par être faux dans l'un des deux.

**Exemple.** `rivalIndex()`, dans `web/js/core/rivals.js`, refait la base des adversaires à partir des matchs. Aucune statistique n'est écrite dans la base : `web/js/core/stats.js` les calcule à l'affichage.

**Apport.** Corriger un match corrige tout ce qui en dépend.

### Droits rangés dans les données

**Problème.** Ce qu'un coach ou un joueur peut faire se décide dans le club, pas dans le code.

**Exemple.** Les droits de chaque rôle sont un document, `config/permissions`. `can()` le lit dans `web/js/core/store.js`, et `has()` le lit dans `firebase/firestore.rules`.

**Apport.** Cocher une case change ce que la base accepte, sans publier de code.

### Ancienne copie d'abord, nouvelle ensuite

On l'appelle souvent *stale-while-revalidate*.

**Problème.** Attendre le réseau pour montrer des données qui changent peu.

**Exemple.** `latest()`, dans `web/js/core/game-data.js`, donne d'abord la copie de l'appareil, puis celle du réseau si elle est différente. La page visiteurs fait de même (`visit()`, dans `web/js/visit.js`).

**Apport.** Affichage immédiat, puis à jour.

## Solidité

### Tout ou rien

**Problème.** Un travail en plusieurs étapes interrompu au milieu laisse un état incohérent.

**Exemples.**

- `install()`, dans `web/sw.js` : une version du site n'est utilisable que si tous ses fichiers sont arrivés, avec la bonne empreinte.
- `join()`, dans `web/js/core/backend-online.js` : le membre, sa fiche et l'usage du code sont écrits en un seul lot.

**Apport.** Jamais de demi-version, jamais de demi-membre.

### Panne isolée

**Problème.** Une partie qui ne marche pas ne doit pas emporter le reste.

**Exemples.**

- `refuse()`, dans `backend-online.js` : si les règles de la base ne connaissent pas encore le vocal ou les créneaux, seule cette partie se ferme.
- `analyse()`, dans `web/js/views/capture.js` : si la relecture fine échoue, la première lecture suffit.
- `outils/donnees.yml` : si la lecture des parties pros échoue, celle des champions a lieu quand même, et les anciennes données restent.

**Apport.** Le site se dégrade par morceaux au lieu de tomber.

### Réponse en retard ignorée

**Problème.** Une réponse peut arriver après que la personne est passée à autre chose.

**Exemples.** `join()`, dans `web/js/core/voice.js`, compare un numéro de tour (`turn`) avant d'utiliser le micro. Dans `web/js/core/voice-room.js`, chaque liaison porte un numéro (`life`) : les évènements de l'ancienne liaison sont ignorés.

**Apport.** Changer de salon deux fois de suite ne mélange pas deux connexions.

### Refuser une donnée suspecte

**Problème.** Une source extérieure peut changer de forme ou renvoyer une liste vide.

**Exemples.** `champions()` et `objets()`, dans `outils/jeu.py`, refusent une liste qui a fondu d'un coup. `loadGame()`, dans `web/js/core/game-data.js`, refuse un fichier sans assez de champions.

**Apport.** Le site garde d'anciennes données justes plutôt que de nouvelles données fausses.

## Calcul

### Fonctions pures

**Problème.** Un calcul mêlé à l'affichage est difficile à vérifier.

**Exemple.** `web/js/core/stats.js`, `web/js/core/draft.js` et `web/js/core/ocr-parse.js` ne font que calculer : mêmes données en entrée, mêmes résultats en sortie, rien d'affiché ni d'enregistré.

**Apport.** Les essais `outils/essais/calculs.js` et `outils/essais/draft.js` les vérifient directement, sans passer par l'écran.

### Travailleur à part

**Problème.** Lire une image demande beaucoup de calcul : faite dans la page, la lecture la figerait.

**Exemple.** `ask()`, dans `web/js/core/reader.js`, numérote chaque demande et l'envoie à `reader-worker.js`, qui tourne dans un Web Worker. Ce travailleur est arrêté après une minute sans demande, pour rendre la mémoire.

**Apport.** La page reste vive pendant la lecture.

### Proposer, puis faire vérifier

**Problème.** Une lecture automatique se trompe parfois, et une statistique fausse ne se voit pas.

**Exemple.** `review()`, dans `web/js/views/capture.js`, montre chaque nombre lu avec le morceau d'image d'où il vient, et signale ceux qui sont douteux. Rien n'entre dans le match avant l'appui sur « Utiliser ».

**Apport.** La machine fait le gros du travail, la personne garde le dernier mot. Ses corrections servent aux lectures suivantes (`learn()`).

### Charger à la demande

**Problème.** Le lecteur de captures pèse des dizaines de mégaoctets, et Firebase près d'un.

**Exemples.** `import()` charge `backend-online.js`, donc Firebase, seulement dans l'espace membres. `model()`, dans `web/js/core/reader-worker.js`, télécharge chaque modèle la première fois qu'il sert. `loadPros()` ne lit les parties pros qu'à l'ouverture de l'aide de draft.

**Apport.** Un visiteur ne télécharge que la page visiteurs.
