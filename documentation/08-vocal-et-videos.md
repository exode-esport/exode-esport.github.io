# 8. Vocal et vidéos

[Accueil](README.md) · Page précédente : [7. Aide de draft](07-aide-de-draft.md) · Page suivante : [9. Hors ligne et mises à jour](09-hors-ligne-et-mises-a-jour.md)

Ces deux fonctions ont un point commun : les fichiers lourds et les voix ne passent jamais par la base de l'équipe. Firestore ne sert qu'à se donner rendez-vous, puis à garder un lien.

## Le vocal

Il y a un salon par équipe et un pour tout le club. Les voix vont **directement d'un appareil à l'autre**, grâce à WebRTC. Chaque appareil ouvre une liaison avec chacun des autres : on parle de **maillage**.

| Fichier dans `web/js/core/` | Rôle |
|---|---|
| `voice.js` | Ce que l'écran utilise : entrer, sortir, couper le micro, régler le volume, reprendre après une coupure |
| `voice-room.js` | La classe `Room` (un salon) et la classe `Peer` (une liaison avec une personne) |
| `voice-meter.js` | Mesure du son dans un AudioWorklet, pour savoir qui parle |

### Se trouver, puis se parler

Deux navigateurs ne peuvent pas s'appeler sans s'être échangé leurs adresses. Cet échange s'appelle la **signalisation**, et il passe par Firestore :

- `voice/{compte}` : qui est dans quel salon, une place par personne ;
- `calls/{compte1_compte2}` : le rendez-vous entre deux appareils, que seules ces deux personnes peuvent lire.

```mermaid
sequenceDiagram
  participant A as Appareil A
  participant F as Firestore
  participant B as Appareil B
  A->>F: sit() : je suis dans le salon
  B->>F: sit() : moi aussi
  F-->>A: liste des présents
  F-->>B: liste des présents
  A->>F: calls : offre et adresses de A
  F-->>B: l'offre arrive
  B->>F: calls : réponse et adresses de B
  F-->>A: la réponse arrive
  A->>B: voix, en direct
  B->>A: voix, en direct
```

Des deux comptes, le premier par ordre alphabétique appelle toujours l'autre. Ils ne peuvent donc pas s'appeler en même temps.

Pour connaître leur adresse vue de l'extérieur, les appareils interrogent deux serveurs STUN, ceux de Google et de Cloudflare. Aucune voix n'y passe.

### Rester en ligne

| Situation | Ce qui se passe |
|---|---|
| Présence | Chacun la confirme toutes les 3 minutes, et passe pour parti au bout de 7 (`BEAT`, `STALE`). Un rythme lent ménage l'offre gratuite. |
| Liaison coupée | Nouvel essai toutes les quelques secondes, de plus en plus espacé (`Peer.tick()`). Après 20 secondes sans succès, l'écran affiche « Pas de liaison avec toi ». |
| Changement de réseau, retour sur la page | Nouvel essai immédiat (`hurry()`) |
| Page fermée | Le navigateur envoie quand même le départ (`dropSeat()`), et les autres le voient tout de suite |
| Page rouverte en moins d'une minute | Le site reprend le salon tout seul. Au-delà, il le propose (`resume()`). |
| Seul pendant 30 minutes, ou silence de 2 heures | Le site quitte le salon (`ALONE`, `QUIET`) |

### Le son

- Le micro est ouvert avec suppression de l'écho, réduction du bruit et volume automatique (`openMic()`).
- `tune()` règle le format de la voix (Opus) : 40 kbit/s au plus, presque rien pendant les silences, et des paquets de 40 ms au lieu de 20. L'appareil se réveille donc deux fois moins souvent, ce qui laisse plus de place au jeu.
- Le volume de chaque personne se règle de 0 à 200 %. Au-delà de 100 %, la voix passe par un amplificateur (`Peer.volume()`).
- Changer de micro ne coupe pas la liaison (`Room.use()`).

### Parler avec l'ancienne application

L'en-tête de `voice-room.js` prévient : c'est le même langage que l'application Android 1.4, et il ne faut rien y changer d'un seul côté. Cela concerne les champs de `voice` et de `calls`, et les deux canaux de données `mots` et `passage`.

Le canal `passage` sert seulement à deux téléphones Android de l'ancienne application qui n'arrivent pas à se joindre : un coéquipier fait suivre leurs paquets (`carry()`). Un navigateur sait les faire suivre, pas s'en servir pour lui.

### Limites du vocal

- **Dix personnes par salon**, soi compris : `meet()` refuse une dixième liaison. Chaque appareil envoie sa voix autant de fois qu'il y a d'interlocuteurs.
- **Pas de relais.** Si deux réseaux empêchent toute liaison directe, ces deux personnes ne s'entendent pas. Une liaison directe montre aussi à chaque appareil l'adresse IP des autres. La liste `ICE`, dans `voice-room.js`, ne contient que des serveurs STUN.
- **Sur iPhone**, le système coupe le micro d'un site dès qu'on change d'application. Sur Android, il faut garder EXODE ouvert derrière le jeu. L'écran « Vocal » l'explique (`tips()`, dans `web/js/views/voice.js`).

## Les vidéos

Une vidéo est toujours rattachée à un match. Il y a deux façons d'en ajouter une (`web/js/views/videos.js`) :

- **Coller un lien.** `readLink()`, dans `web/js/core/links.js`, reconnaît YouTube, Google Drive, Twitch et Streamable, et les lit dans la page. Tout autre lien s'ouvre dans un nouvel onglet.
- **Envoyer un fichier.** Il part de l'appareil vers YouTube, et le lien revient tout seul dans le match.

### L'envoi sur YouTube

```mermaid
sequenceDiagram
  participant P as Personne
  participant S as youtube.js
  participant G as Google
  participant Y as YouTube
  participant F as Firestore
  P->>S: choisit une vidéo
  S->>G: signIn() : demande l'accord
  G-->>S: droit d'une heure, gardé en mémoire
  S->>Y: open() : titre et visibilité
  Y-->>S: adresse où envoyer le fichier
  loop par morceaux de 64 Mo
    S->>Y: put() : un morceau
    Y-->>S: dernier octet reçu
  end
  Y-->>S: identifiant de la vidéo
  S->>F: finish() : lien ajouté au match
```

Le fichier ne passe par aucun serveur du projet. Le droit prêté par Google reste en mémoire : il n'est écrit nulle part, et disparaît avec la page.

`deliver()`, dans `web/js/core/youtube.js`, suit l'envoi jusqu'au bout :

- Après une coupure, il demande à YouTube ce qu'il a déjà reçu et n'envoie que le reste.
- Il attend de plus en plus longtemps entre deux essais, jusqu'à 30 secondes, et s'arrête après huit échecs de suite. « Réessayer » reprend alors au même endroit.
- Une liaison où rien ne part pendant 90 secondes est considérée comme morte (`STILL`).
- Une seule vidéo part à la fois. L'écran reste allumé, et le navigateur demande confirmation avant de fermer la page (`guard()`).

Les refus de YouTube sont traduits en phrases qui disent quoi faire (`WHY` et `refused()`).

### Le réglage, à faire une fois

Un admin crée un **identifiant client** dans son compte Google et le colle dans « Administration », « Envoi sur YouTube ». L'écran le guide en six étapes (`setup()`, dans `web/js/views/upload.js`).

Un identifiant client n'est pas un secret : il dit seulement quel site demande l'accord. Le site n'a jamais besoin du **code secret** que Google donne à côté, et refuse de l'enregistrer si quelqu'un le colle par erreur. Le bouton « Essayer » fait tout le chemin jusqu'à la réponse de YouTube sans envoyer de vidéo (`check()`).

### La visibilité

| Choix | Effet |
|---|---|
| Non répertoriée (par défaut) | Visible sur le site et par toute personne qui a le lien, introuvable par une recherche |
| Publique | Trouvable par tout le monde |
| Privée | Seul le propriétaire de la chaîne peut la voir : elle ne se lit pas sur le site pour les autres |

### Limites des vidéos

- **Nombre d'envois.** YouTube en limite le nombre : ses refus pour quota dépassé sont traduits par un message (`quotaExceeded`, dans `youtube.js`).
- **Durée.** Au-delà de 15 minutes, YouTube refuse la vidéo si la chaîne n'a pas été confirmée (`LONG`).
- **Accord.** Google le redemande au bout d'une heure. Un envoi déjà commencé continue sans lui.
- **Essais.** Ils utilisent un faux serveur YouTube (`outils/essais/faux_youtube.py`), jamais le vrai.
