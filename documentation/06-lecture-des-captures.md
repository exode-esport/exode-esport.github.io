# 6. Lecture des captures

[Accueil](README.md) · Page précédente : [5. Patterns](05-patterns.md) · Page suivante : [7. Aide de draft](07-aide-de-draft.md)

Le site lit une capture d'écran de Wild Rift et remplit la partie : joueurs, champions, K/D/A, or, objets, médailles, vainqueur, durée. **L'image est lue dans le navigateur et n'est envoyée nulle part.** La lecture de texte dans une image s'appelle l'**OCR** (reconnaissance optique de caractères).

## Ce qui est lu

| Écran du jeu | Ce qu'on en tire |
|---|---|
| Tableau de fin de partie | Pseudos, K/D/A, or, points de performance, champions, objets, médailles, MVP, camp, voies, premier sang, première tour, vainqueur, durée |
| Onglet Stats, première page (« Général ») | Dégâts infligés et subis, soins et boucliers. Facultatif. |

Les autres pages de l'onglet Stats sont reconnues, seulement pour pouvoir dire qu'elles ne servent pas (`PAGES`, dans `web/js/core/ocr-pages.js`).

Une image peut arriver de quatre façons : le bouton « Remplir avec une capture », Ctrl+V, un glisser-déposer, ou le bouton « Partager » d'Android quand le site est installé (`receiveImages()` et `watchImages()`, dans `web/js/views/capture.js`).

## Le trajet d'une image

```mermaid
flowchart TB
  image["Image choisie, collée, déposée ou partagée"]
  subgraph travailleur["Web Worker, à part de la page"]
    lignes["find()<br/>repère les lignes de texte"]
    mots["read() puis split()<br/>lit chaque ligne, la coupe en mots"]
    lignes --> mots
  end
  tri["parseCapture()<br/>range les mots : deux équipes, cinq lignes"]
  nombres["recheck() et settle()<br/>contrôlent les nombres"]
  pseudos["spell()<br/>relit les pseudos de près"]
  dessins["recognise(), readMarks(), readItems()<br/>champions, médailles, objets"]
  revue["review()<br/>la personne vérifie"]
  partie[("Partie du match")]
  image --> lignes
  mots --> tri
  tri --> nombres
  nombres --> pseudos
  pseudos --> dessins
  dessins --> revue
  revue -->|"Utiliser"| partie
  revue -.->|"corrections retenues"| dessins
```

L'enchaînement est dans `web/js/views/capture.js` : `readAll()` lit les images, `digest()` les trie, `analyse()` fait la lecture fine, `review()` montre le résultat.

| Étape | Fichier dans `web/js/core/` | Ce qu'elle fait |
|---|---|---|
| Ouvrir l'image | `reader.js`, `readImage()` | La réduit à 3200 pixels au plus, garde un aperçu large de 1600 pixels, trouve la date de la capture |
| Repérer le texte | `reader-worker.js`, `find()` | Un modèle dit où sont les lignes de texte |
| Lire le texte | `reader-worker.js`, `read()`, `split()`, `together()` | Un second modèle lit chaque ligne ; l'encre de l'image sert à couper entre les mots |
| Ranger les mots | `ocr-parse.js`, `parseCapture()` | Cherche trois colonnes à écart égal (kills, morts, assists). Rien n'est à une place fixe : téléphones et tablettes n'ont pas les mêmes proportions. |
| Contrôler les nombres | `digits.js`, `recheck()` | Compare chaque chiffre au dessin des chiffres du jeu |
| Vérifier les totaux | `ocr-parse.js`, `settle()` | Les kills des cinq joueurs doivent faire le total de l'équipe |
| Relire les pseudos | `names.js`, `spell()` | Un modèle plus précis, puis d'autres écritures si besoin |
| Reconnaître les champions | `portraits.js`, `recognise()` | Compare le portrait aux têtes officielles, sous plusieurs cadrages |
| Lire les symboles | `marks.js`, `readMarks()`, `verdict()` | Médailles, MVP, camp, voies, vainqueur |
| Reconnaître les objets | `gear.js`, `readItems()` | Compare chaque case aux images officielles |

## Le lecteur

Les modèles d'OCR viennent du projet PaddleOCR et tournent dans le navigateur grâce à ONNX Runtime Web. Chaque fichier se télécharge la première fois qu'il sert, puis reste dans le cache `lecteur-1`.

| Fichier dans `web/vendor/lecteur/` | Rôle | Taille | Quand |
|---|---|---|---|
| `ort-wasm-simd-threaded.wasm` | Moteur qui exécute les modèles | 14,8 Mo | Première capture |
| `lignes-tiny.onnx` | Repère les lignes | 1,8 Mo | Première capture |
| `texte-tiny.onnx` | Lit toute l'image | 4,5 Mo | Première capture |
| `texte.onnx` | Relit de près les pseudos et les nombres hésitants (latin, chinois, japonais) | 21,2 Mo | Premier tableau de fin de partie |
| `coreen.onnx` | Coréen | 13,5 Mo | Si un pseudo reste inexpliqué |
| `thai.onnx`, `cyrillique.onnx`, `grec.onnx`, `arabe.onnx` | Autres écritures | Environ 8 Mo chacun | Si besoin, un à la fois |

Le premier tableau demande donc environ 42 Mo de téléchargement. L'écran le dit, avec l'avancement.

Trois détails comptent pour qui touche à cette partie :

- Le travailleur s'arrête après une minute sans demande, car les modèles occupent beaucoup de mémoire (`stop()`, dans `reader.js`). Après une erreur, il est relancé à neuf.
- Le calcul se fait sur un seul fil (`numThreads = 1`) : en utiliser plusieurs exige des en-têtes que l'hébergeur n'envoie pas.
- `SIZES` et `KEEP`, dans `reader-worker.js`, doivent changer si un fichier du lecteur change. Sinon le téléchargement est refusé, ou l'ancien fichier reste.

## Comment une erreur est repérée

Un nombre est lu plusieurs fois, de façons différentes :

1. le modèle d'OCR donne une première valeur ;
2. `recheck()` relit le même endroit en le comparant au dessin des chiffres du jeu ;
3. `settle()` vérifie que les sommes tombent juste, et peut déduire un nombre manquant ;
4. en cas de désaccord, `confirm()` demande au modèle précis de trancher.

Ce qui reste douteux est noté dans `doubt` et s'affiche en rouge dans l'écran de vérification, avec le morceau d'image d'où vient le nombre. Rien n'est enregistré avant l'appui sur « Utiliser ».

Le vainqueur suit la même logique : le titre de l'écran, sinon sa couleur (bleu pour une victoire, rouge pour une défaite), et le badge MVP doit dire la même chose (`verdict()` et `crown()`).

## Trouver à quel match appartient la partie

Le site essaie de ne rien demander :

| Question | Réponse du code |
|---|---|
| Est-ce la suite d'un match déjà commencé ? | `continues()` : même soirée, et au moins trois adversaires en commun |
| Quel match était prévu ? | `planned()` : cherche dans le calendrier, et d'après les joueurs reconnus |
| Cette partie est-elle déjà enregistrée ? | `already()` : mêmes K/D/A et même or, par exemple si deux personnes ont fait la capture |
| À quelle partie va cette page de stats ? | `pairUp()` : il faut les mêmes pseudos, et aussi le même or ou le même score |
| Aucun joueur du club sur l'image ? | Le match est « observé » : il ne compte que pour les fiches des adversaires |

## Ce qui reste, ce qui part

| Donnée | Où elle va |
|---|---|
| L'image entière | Nulle part. Elle reste dans la page, le temps de la vérification. |
| Les nombres, pseudos, champions, objets | Dans le match, après validation |
| Un petit portrait de champion (48 × 48 pixels) | Dans la collection `faces`, seulement quand la personne corrige un champion mal reconnu |

Ce dernier point est la seule partie d'image qui quitte l'appareil. Elle sert à toute l'équipe : `recognise()` compare les portraits suivants à ceux qui ont été corrigés (`learn()` et `cutFace()`). De la même façon, `learnName()` retient un nouveau pseudo d'un joueur du club.

## Limites

- Seuls le tableau de fin de partie et la première page de l'onglet Stats sont lus.
- Un changement de dessin de ces écrans par Riot peut demander de revoir les modèles de `digits.js`, `marks.js` et `gear.js`.
- Un navigateur sans WebAssembly récent ne peut pas lire les captures (`ready`, dans `reader.js`) : il faut au moins iOS 16.4 sur iPhone. La saisie à la main reste possible.
