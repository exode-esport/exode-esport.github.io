// Vocabulaire du site : voies, rôles, droits, stats suivies.

export const LANES = [
  { id: 'baron', label: 'Baron', long: 'Voie du Baron' },
  { id: 'jungle', label: 'Jungle', long: 'Jungle' },
  { id: 'mid', label: 'Milieu', long: 'Voie du milieu' },
  { id: 'dragon', label: 'Dragon', long: 'Voie du Dragon' },
  { id: 'support', label: 'Support', long: 'Support' },
];
export const laneOf = (id) => LANES.find((l) => l.id === id) || null;

export const PLAYER_STATUS = [
  { id: 'main', label: 'Titulaire' },
  { id: 'sub', label: 'Remplaçant' },
  { id: 'trial', label: 'À l’essai' },
  { id: 'inactive', label: 'Inactif' },
];

export const STAFF_JOBS = ['Coach', 'Coach assistant', 'Analyste', 'Manager', 'Capitaine', 'Préparateur mental', 'Créateur de contenu'];

export const RANKS = ['Fer', 'Bronze', 'Argent', 'Or', 'Platine', 'Émeraude', 'Diamant', 'Maître', 'Grand Maître', 'Challenger', 'Monarque'];

export const POOL_LEVELS = [
  { id: 3, label: 'Maîtrisé', hint: 'Jouable en match officiel' },
  { id: 2, label: 'Solide', hint: 'Jouable en scrim' },
  { id: 1, label: 'En travail', hint: 'À entraîner' },
];

export const DEFAULT_MATCH_TYPES = [
  { id: 'scrim', label: 'Scrim' },
  { id: 'official', label: 'Officiel' },
  { id: 'tournament', label: 'Tournoi' },
  { id: 'ranked', label: 'Classée à 5' },
  { id: 'other', label: 'Autre' },
];

export const EVENT_TYPES = [
  { id: 'scrim', label: 'Scrim', icon: 'swords' },
  { id: 'training', label: 'Entraînement', icon: 'target' },
  { id: 'match', label: 'Match officiel', icon: 'trophy' },
  { id: 'review', label: 'Analyse vidéo', icon: 'play' },
  { id: 'meeting', label: 'Réunion', icon: 'users' },
  { id: 'other', label: 'Autre', icon: 'calendar' },
];
export const eventType = (id) => EVENT_TYPES.find((t) => t.id === id) || EVENT_TYPES[EVENT_TYPES.length - 1];

export const RSVP = [
  { id: 'yes', label: 'Présent', icon: 'check' },
  { id: 'maybe', label: 'Peut-être', icon: 'clock' },
  { id: 'no', label: 'Absent', icon: 'x' },
];

export const GRADES = ['S+', 'S', 'A', 'B', 'C', 'D'];
export const MULTI = [
  { id: 2, label: 'Doublé' },
  { id: 3, label: 'Triplé' },
  { id: 4, label: 'Quadruplé' },
  { id: 5, label: 'Quintuplé' },
];

// Stats individuelles saisissables en plus du champion et du K/D/A. L'admin peut en masquer ou en ajouter.
export const PLAYER_STATS = [
  { k: 'gold', label: 'Or', short: 'Or' },
  { k: 'dmg', label: 'Dégâts aux champions', short: 'Dégâts' },
  { k: 'taken', label: 'Dégâts subis', short: 'Subis' },
  { k: 'heal', label: 'Soins et boucliers (shield)', short: 'Soins/shield' },
  { k: 'pts', label: 'Performance (note chiffrée du jeu)', short: 'Perf' }, // 410, 652… à droite de l'or ; le meilleur est MVP ou SVP
  { k: 'tdmg', label: 'Dégâts aux tours', short: 'Tours' },
  { k: 'cs', label: 'Sbires et monstres', short: 'Sbires' },
  { k: 'vis', label: 'Balises', short: 'Balises' },
  { k: 'cc', label: 'Contrôles (secondes)', short: 'Contrôle' },
  { k: 'grade', label: 'Note du jeu (S+, S, A…)', short: 'Note', kind: 'grade' },
  { k: 'mvp', label: 'MVP / SVP', short: 'MVP', kind: 'mvp' },
  { k: 'mk', label: 'Multi-éliminations', short: 'Multi', kind: 'multi' },
];

export const TEAM_STATS = [
  { k: 'tow', label: 'Tours', icon: 'tower' },
  { k: 'dra', label: 'Dragons', icon: 'dragon' },
  { k: 'eld', label: 'Dragons ancestraux', icon: 'flame' },
  { k: 'bar', label: 'Barons', icon: 'baron' },
  { k: 'her', label: 'Hérauts', icon: 'eye' },
  { k: 'inh', label: 'Inhibiteurs', icon: 'bolt' },
];
export const TEAM_FLAGS = [
  { k: 'fb', label: 'Premier sang', short: '1er sang', sign: true }, // sign : le jeu le montre par un symbole sous le pseudo du joueur
  { k: 'ft', label: 'Première tour', short: '1re tour', sign: true },
  { k: 'fd', label: 'Premier dragon' },
];

// Droits réglables par l'admin. L'ordre est celui de l'écran « Droits ».
export const PERMS = [
  { id: 'club', label: 'Modifier le club', hint: 'Nom, logo, stats suivies, types de matchs' },
  { id: 'teams', label: 'Gérer les équipes', hint: 'Créer, renommer, réordonner, supprimer' },
  { id: 'people', label: 'Gérer joueurs et staff', hint: 'Ajouter, modifier, transférer, retirer' },
  { id: 'matches', label: 'Gérer les matchs', hint: 'Matchs, stats des joueurs et fiches des adversaires' },
  { id: 'calendar', label: 'Gérer le calendrier', hint: 'Créer et modifier les évènements' },
  { id: 'drafts', label: 'Gérer les compositions', hint: 'Drafts, bans et plans de jeu' },
  { id: 'notes', label: 'Écrire notes et objectifs', hint: 'Retours aux joueurs, objectifs à atteindre' },
  { id: 'staffNotes', label: 'Voir les notes du staff', hint: 'Lire les notes privées' },
  { id: 'news', label: 'Publier des annonces', hint: 'Les membres les voient en ouvrant le site' },
  { id: 'invites', label: 'Inviter des membres', hint: 'Jamais avec le rôle admin' },
  { id: 'self', label: 'Modifier sa propre fiche', hint: 'Riot ID, champions, photo, contact' },
  { id: 'rsvp', label: 'Répondre aux évènements', hint: 'Présent, peut-être ou absent' },
  { id: 'chat', label: 'Écrire dans la discussion', hint: 'Sans ce droit, on peut seulement lire' },
  { id: 'voice', label: 'Parler dans le vocal', hint: 'Entrer dans les salons du club' },
];
export const OWN_TEAMS = 'ownTeamsOnly';

export const ROLES = [
  { id: 'admin', label: 'Admin', hint: 'Peut tout changer' },
  { id: 'coach', label: 'Coach', hint: 'Staff sportif' },
  { id: 'player', label: 'Joueur', hint: 'Membre de l’équipe' },
];
export const roleLabel = (id) => ROLES.find((r) => r.id === id)?.label || id;

export const DEFAULT_PERMISSIONS = {
  coach: {
    club: false, teams: false, people: true, matches: true, calendar: true, drafts: true,
    notes: true, staffNotes: true, news: true, invites: false, self: true, rsvp: true, chat: true, voice: true, ownTeamsOnly: true,
  },
  player: {
    club: false, teams: false, people: false, matches: false, calendar: false, drafts: false,
    notes: false, staffNotes: false, news: false, invites: false, self: true, rsvp: true, chat: true, voice: true, ownTeamsOnly: true,
  },
};

export const TEAM_COLORS = ['#ff4a52', '#d5dae2', '#f0b84e', '#7aa7ff', '#36d8c5', '#c08bff', '#ff8ac0', '#8fd45a'];

// visit : page visiteurs, fermée tant qu'un admin ne l'ouvre pas (voir showcase.js)
export const DEFAULT_SETTINGS = { off: [], custom: [], matchTypes: DEFAULT_MATCH_TYPES, champions: [], visit: { on: false, about: '', links: [], photos: false } };
