# 7. Aide de draft

[Accueil](README.md) · Page précédente : [6. Lecture des captures](06-lecture-des-captures.md) · Page suivante : [8. Vocal et vidéos](08-vocal-et-videos.md)

La draft est la phase où chaque équipe choisit et bannit des champions. L'aide de draft répond à trois questions : qui prendre, qui bannir, quoi acheter.

Elle repose sur une idée simple : **que prendraient les équipes pros, à cette place, avec ces alliés et contre ces adversaires ?** Elle ne dit pas qui va gagner (voir [plus bas](#pourquoi-aucune-chance-de-gagner-nest-affichée)).

| Fichier | Rôle |
|---|---|
| `web/js/core/draft.js` | Le modèle : uniquement des calculs |
| `web/js/core/build.js` | Les objets à acheter |
| `web/js/views/draft.js` | L'écran |
| `web/js/core/game-data.js` | Chargement des parties pros, des champions et des objets |
| `outils/essais/draft.js`, `outils/essais/draft.py` | La mesure de sa justesse |

## Les données

Toutes les statistiques viennent de Wild Rift. Aucune ne vient de League of Legends sur PC : l'en-tête de `outils/jeu.py` et celui de `web/js/core/build.js` le disent, pour les champions comme pour les objets. La bibliothèque du jeu PC (Data Dragon) ne sert qu'à traduire des noms du chinois au français, et à donner une image quand celle de Wild Rift manque (`outils/jeu.py`).

| Source | Contenu | Fonction |
|---|---|---|
| Ligue pro chinoise (WRL), relevée par WRPedia | Les parties de `web/data/pro.json`, relues chaque jour | `proGames()` |
| Matchs du club | Ceux où au moins trois champions sont connus de chaque côté | `ownGames()` |
| Matchs observés | Parties entre deux autres équipes, ajoutées par capture | `ownGames()` |
| Traits des champions | Part de dégâts magiques, résistance, contrôles, voies | `web/data/jeu.json` |

La personne peut choisir la source, la période et la version du jeu. `study()` filtre les parties puis relance l'apprentissage.

## Ce que le modèle apprend

`learn()` parcourt les parties une fois et compte : qui est pris à quelle voie, avec qui, contre qui, qui est banni, qui gagne. Trois corrections rendent ces comptes plus justes :

- **Les parties récentes comptent plus.** Une partie perd la moitié de son poids tous les 14 jours : `poids = 0,5 ^ (jours / 14)`. Les jours se comptent depuis la dernière partie de la même source. Ainsi, entre deux saisons, les matchs du club ne font pas disparaître ceux des pros.
- **Battre une équipe faible n'apprend pas grand-chose.** `strengths()` estime la force de chaque équipe d'après ses résultats. Une victoire ne compte que pour ce qu'elle a de surprenant.
- **Un champion indisponible n'est pas un champion refusé.** En mode *fearless*, un champion joué ne revient plus dans la série. `usedBefore()` le repère et ne le compte pas comme « disponible mais pas pris ».

## La note d'un champion

Pour chaque champion disponible à une voie, `advise()` additionne des termes :

```text
note = base + duel + résultats + adversaires + alliés + équilibre + résistance
```

| Terme | Ce qu'il mesure | Calcul |
|---|---|---|
| Base | À quel point on le prend à cette voie quand il est libre | `ln((prises + 0,35 × crainte × part + 0,05) / (fois libre + crainte + 2))` |
| Duel | Le choisit-on contre cet adversaire direct ? | `ln(affinité)`, avec k = 6 |
| Résultats | Gagne-t-il plus que prévu ? | `3 × somme des surprises / (parties + 8)` |
| Adversaires | Le choisit-on contre chacun des champions d'en face ? | Somme des `ln(affinité)`, avec k = 5 |
| Alliés | Le choisit-on avec chacun de nos champions ? | Somme des `ln(affinité)`, avec k = 5 |
| Équilibre | Apporte-t-il le type de dégâts qui manque ? | `1,7 × sa magie × (0,5 − magie moyenne des alliés)` |
| Résistance | Personne n'encaisse, et lui oui | `+ 0,6` |

La **crainte** vaut 0,15 fois ses bans : un champion presque toujours banni est rarement libre, et ses bans disent aussi qu'on le prendrait. La **part** est la proportion de ses parties jouées à cette voie.

### L'affinité

L'affinité dit combien de fois plus souvent que d'habitude deux champions se retrouvent ensemble. C'est la fonction `lift()` :

```text
affinité = (fois vus ensemble + k) / (fois attendues par hasard + k)
```

Exemple inventé. Sur 100 équipes, le champion A est pris 10 fois au milieu, et le champion B apparaît dans 20 équipes. Par hasard, on les verrait ensemble 10 × 20 / 100 = 2 fois. On les a vus ensemble 6 fois. Avec k = 5, l'affinité vaut (6 + 5) / (2 + 5) = 1,57 : on prend A une fois et demie plus souvent quand B est là.

Le nombre **k** joue le rôle de parties imaginaires, tout à fait ordinaires. Il empêche deux parties de faire une règle : sans lui, l'affinité de cet exemple vaudrait 3.

### De la note au pourcentage

Les notes sont transformées en parts dont la somme fait 100 %, par une fonction appelée **softmax** : `part = e^note / somme des e^note`. Un pourcentage de 30 % se lit donc « trois équipes pros sur dix prendraient ce champion ici ».

`reasons()`, dans `web/js/views/draft.js`, traduit ensuite les termes les plus forts en phrases, pour que le conseil soit expliqué et pas seulement affirmé.

## Les autres conseils

| Conseil | Fonction | Principe |
|---|---|---|
| Équipes complètes | `bestTeams()` | Avance voie par voie en gardant les 160 meilleures ébauches (une **recherche en faisceau**), puis propose quatre équipes qui diffèrent d'au moins deux champions |
| Bans | `banList()` | `ban + (1 − ban) × prise` : ce que les pros bannissent, plus ce que l'adversaire prendrait contre cette équipe |
| Niveaux S+ à C | `tiers()` | Part des parties où le champion est pris ou banni, quand il est disponible : S+ à partir de 50 %, S à 30 %, A à 15 %, B à 5 %, C en dessous |
| Composition | `shape()` | Notes de 0 à 10 : résistance, engagement, protection, contrôle, et partage des dégâts |
| Bilan d'un champion | `record()` | Victoires, alliés, adversaires, objets, parties courtes ou longues |
| Objets | `advice()`, dans `build.js` | Voir ci-dessous |

### Quoi acheter

`threats()` regarde ce que l'équipe d'en face impose : soins, boucliers, résistance, dégâts magiques ou physiques, contrôles, assassins. `advice()` cherche ensuite les objets dont les effets y répondent et qui conviennent au style du champion (`styleOf()`).

Aucun nom d'objet n'est écrit dans ce fichier. Tout part des effets et des chiffres de `web/data/jeu.json`. Un nouvel objet est donc proposé de lui-même, et un objet retiré du jeu ne l'est plus.

## Ce que valent ces conseils

La fonction `judge()` rejoue la saison pro. Pour chaque journée, le modèle n'apprend que des journées d'avant. Dans chaque partie, elle cache un champion, demande au modèle qui il prendrait, et compare.

Pour connaître la justesse sur les parties du moment, lancer l'essai `draft` ([page 11](11-lancer-tester-publier.md#les-essais)). Il affiche :

- la part des cas où le vrai choix des pros est le premier conseil, dans les 3, les 5 ou les 10 premiers ;
- pour chaque tranche de pourcentages, ce qui était annoncé et ce qui est arrivé.

`outils/essais/draft.py` échoue dans trois cas :

| Contrôle | Seuil |
|---|---|
| Vrai choix dans les 3 premiers conseils | Au moins 62 % |
| Vrai choix dans les 5 premiers conseils | Au moins 74 % |
| Écart entre l'annonce et le résultat | Moins de 15 points, dans chaque tranche d'au moins 40 cas |

L'écran annonce « 2 fois sur 3 » pour les 3 premiers et « 4 fois sur 5 » pour les 5 premiers. Ces mots sont écrits en dur dans `web/js/views/draft.js` : ils ne suivent pas tout seuls un changement du modèle.

### À savoir pour lire ces chiffres

- **La mesure se fait sur des drafts complètes.** Le modèle connaît les neuf autres champions et tous les bans. En pleine draft, il en sait moins, et aucun essai ne mesure sa justesse à ce moment-là.
- **Les réglages ont été choisis sur la même saison.** Les constantes en haut de `draft.js` sont celles qui devinent le mieux cette saison pro.
- **Une seule ligue.** `outils/pros.py` ne lit que la ligue chinoise WRL.

## Pourquoi aucune chance de gagner n'est affichée

`web/js/views/draft.js` l'écrit dans « Comment c'est calculé » : « sur ces parties, la draft seule ne dit pas qui va gagner, le niveau des équipes compte bien plus ». Le pourcentage affiché est donc la part des équipes qui prendraient le champion, rien d'autre.

Aucun essai de `outils/essais/` ne mesure cette affirmation.

## Les réglages du modèle

| Constante dans `web/js/core/draft.js` | Valeur | Rôle |
|---|---|---|
| `HALF` | 14 | Jours au bout desquels une partie compte moitié moins |
| `PAIR` | 5 | Parties imaginaires pour les alliés et les adversaires |
| `DUEL` | 6 | Parties imaginaires pour l'adversaire direct |
| `WINS` | 3 | Poids des résultats |
| `MIX` | 1,7 | Poids de l'équilibre entre dégâts physiques et magiques |
| `WALL` | 0,6 | Poids de la résistance |
| `FEAR` | 0,15 | Part des bans comptée comme une envie de prendre |

Après tout changement, relancer l'essai `draft` ([page 11](11-lancer-tester-publier.md#les-essais)).

## L'écran

- **L'appui répond tout de suite.** `draw()` montre le choix, puis `drawAdvice()` calcule.
- **Le résultat de `learn()` est gardé** tant que les parties et les réglages ne changent pas.
- **Une draft tient dans son adresse** (`write()` et `read()`). Un lien suffit pour la partager.
- **« Partie suivante »** retire les champions déjà joués, pour une série en *fearless*.
