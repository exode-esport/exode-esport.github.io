// État de l'app en mémoire. Les écrans lisent ici ; seul le « backend » y écrit.
import { DEFAULT_PERMISSIONS, DEFAULT_SETTINGS, OWN_TEAMS } from './constants.js';
import { setExtraChampions } from './champions.js';
import { rivalKey, namesOf } from './rivals.js';

export const COLLECTIONS = ['teams', 'people', 'matches', 'events', 'drafts', 'notes', 'news', 'solo', 'rivals', 'faces', 'slots', 'members', 'invites'];

const listeners = new Set();
let queued = false;

export const state = {
  phase: 'boot', // boot | welcome | auth | join | blocked | app
  mode: null, // online | local
  user: null, // { uid, email }
  member: null, // { uid, name, role, teamIds, coachOf, personId, status } ; coachOf : équipes qu'un joueur coache en plus
  club: null,
  clubKnown: false, // vrai dès que le serveur a dit si le club existe
  roles: structuredClone(DEFAULT_PERMISSIONS),
  settings: structuredClone(DEFAULT_SETTINGS),
  preview: null, // rôle simulé par un admin
  online: navigator.onLine,
  pending: 0, // écritures pas encore envoyées
  team: '', // équipe active, '' = toutes
  seats: [], // qui est dans le vocal [{ uid, room, name, person, at }], null si les règles de la base ne le connaissent pas encore
  refused: {}, // parties que les règles publiées dans Firebase ne connaissent pas encore : { chat, slots, coachOf, visit }
  shown: undefined, // ce que lisent les visiteurs : { on, page }, null si rien n'a jamais été montré, undefined tant qu'on ne le sait pas (voir showcase.js)
  data: Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()])),
};

function emit() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    for (const fn of [...listeners]) fn(state);
  });
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function patch(p) {
  Object.assign(state, p);
  if ('settings' in p) setExtraChampions(state.settings?.champions);
  emit();
}

// changes : [{ id, doc }] ; doc = null ou doc.deleted pour une suppression
export function applyChanges(col, changes) {
  const map = state.data[col];
  for (const { id, doc } of changes) {
    if (!doc || doc.deleted) map.delete(id);
    else map.set(id, { ...doc, id });
  }
  if (col === 'people') forget();
  if (changes.length) emit();
}

// Chacun confirme sa présence toutes les 3 minutes : on ne redessine que si quelqu'un est entré ou sorti
export function setSeats(seats) {
  const key = (l) => l && l.map((s) => `${s.uid} ${s.room} ${s.name}`).sort().join('|');
  const same = key(seats) === key(state.seats);
  state.seats = seats;
  if (!same) emit();
}

export function resetData() {
  for (const c of COLLECTIONS) state.data[c].clear();
  forget();
  emit();
}

/* ---------- Lecture ---------- */

export const get = (col, id) => (id ? state.data[col].get(id) || null : null);
export const list = (col, test) => {
  const all = [...state.data[col].values()];
  return test ? all.filter(test) : all;
};

export const teams = () => list('teams').sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || String(a.name).localeCompare(String(b.name), 'fr'));
export const team = (id) => get('teams', id);
export const person = (id) => get('people', id);

const LANE_ORDER = { baron: 0, jungle: 1, mid: 2, dragon: 3, support: 4 };
const STATUS_ORDER = { main: 0, sub: 1, trial: 2, inactive: 3 };
const byRoster = (a, b) => (STATUS_ORDER[a.status] ?? 1) - (STATUS_ORDER[b.status] ?? 1)
  || (LANE_ORDER[a.lane] ?? 9) - (LANE_ORDER[b.lane] ?? 9) || String(a.name).localeCompare(String(b.name), 'fr');

const inTeam = (p, teamId) => (p.teamIds || []).includes(teamId);
// On peut jouer dans une équipe et en coacher une autre : les listes « plays » et « coaches » d'une fiche le disent équipe par équipe.
// Une équipe absente des deux suit le type de la fiche (kind), qui valait pour toutes ses équipes avant la version 1.4.
export const playsIn = (p, t) => inTeam(p, t) && (!!p.plays?.includes(t) || (p.kind === 'player' && !p.coaches?.includes(t)));
export const coachesIn = (p, t) => inTeam(p, t) && (!!p.coaches?.includes(t) || (p.kind === 'staff' && !p.plays?.includes(t)));
export const rolesOf = (p) => ({ kind: p.kind, plays: (p.teamIds || []).filter((t) => playsIn(p, t)), coaches: (p.teamIds || []).filter((t) => coachesIn(p, t)) });
export const players = (teamId) => list('people', (p) => (teamId ? playsIn(p, teamId) : p.kind === 'player')).sort(byRoster);
export const staff = (teamId) => list('people', (p) => (teamId ? coachesIn(p, teamId) : p.kind === 'staff'))
  .sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr'));
// Matchs entre deux autres équipes (watch), sans aucun joueur du club : ils ne servent qu'aux stats des adversaires. Leurs parties sont
// rangées sous « seen », que les versions d'avant ne comptent pas : elles les prendraient pour des matchs du club.
const asSeen = (m) => (m?.watch ? { ...m, games: m.seen || [] } : claim(m));

// Quelqu'un a joué avec nous avant d'avoir sa fiche : ses parties portent son pseudo, sans « pid ». Elles lui reviennent dès que sa fiche existe.
let owners = null; // pseudo -> fiche
let claimed = new WeakMap();
function forget() { owners = null; claimed = new WeakMap(); }
function ownerOf(name) {
  if (!owners) {
    owners = new Map();
    for (const p of list('people')) {
      for (const k of namesOf(p).map(rivalKey)) if (k && (!owners.has(k) || owners.get(k).status === 'inactive')) owners.set(k, p);
    }
  }
  return owners.get(rivalKey(name))?.id;
}
function claim(m) {
  if (!m?.games?.some((g) => g.p?.some((p) => !p.pid && p.name))) return m;
  if (!claimed.has(m)) {
    const mine = (g) => (g.p || []).map((p) => {
      const id = !p.pid && p.name && ownerOf(p.name);
      return id && !g.p.some((q) => q.pid === id) ? { ...p, pid: id } : p;
    });
    claimed.set(m, { ...m, games: m.games.map((g) => ({ ...g, p: mine(g) })) });
  }
  return claimed.get(m);
}
export const matchOf = (id) => asSeen(get('matches', id));
export const watched = () => list('matches', (m) => m.watch).map(asSeen).sort((a, b) => (b.at || 0) - (a.at || 0));
export const matches = (teamId) => list('matches', (m) => !m.watch && (!teamId || m.teamId === teamId)).map(claim).sort((a, b) => (b.at || 0) - (a.at || 0));
export const myPerson = () => person(state.member?.personId);
export const nameOf = (x) => person(x.person)?.name || x.name || 'Quelqu’un'; // auteur d'un message, voix dans un salon
export const roomName = (id) => (id === 'club' ? 'Tout le club' : team(id)?.name || 'Équipe');

/* ---------- Droits ---------- */

const role = () => state.preview || state.member?.role || null;
const SCOPED = ['teams', 'matches', 'calendar', 'drafts', 'notes', 'people', 'news']; // droits qui se donnent équipe par équipe
// Équipes qu'un joueur coache en plus. Il y a les droits des coachs, et nulle part ailleurs. Même règle que coached() dans firestore.rules.
const coached = () => (role() === 'player' && !state.preview && !state.refused.coachOf ? (state.member?.coachOf || []).filter((t) => (state.member.teamIds || []).includes(t)) : []);

export function can(perm, teamId) {
  const r = role();
  if (!r) return false;
  if (r === 'admin') return true;
  // « Seulement ses équipes » : comparé dès qu'une équipe est précisée ('' = élément de tout le club)
  const ids = teamId === undefined ? null : [teamId].flat();
  const scoped = SCOPED.includes(perm);
  const p = state.roles[r];
  if (p?.[perm] && (!ids || !p[OWN_TEAMS] || !(scoped || perm === 'voice') || ids.some((t) => t && (state.member?.teamIds || []).includes(t)))) return true;
  return scoped && !!state.roles.coach?.[perm] && coached().some((t) => !ids || ids.includes(t));
}

export const isAdmin = () => role() === 'admin';
export const isMe = (personId) => !!personId && state.member?.personId === personId;
// Équipes par lesquelles on suit cette personne : celles où elle joue. Le coach d'une équipe n'écrit rien sur un autre coach qui joue ailleurs.
export const followedIn = (p) => { const { plays } = rolesOf(p); return p.kind === 'player' && p.teamIds?.length ? plays : p.teamIds?.length ? p.teamIds : ''; };
export const canEditPerson = (p) => can('people', p.teamIds?.length ? p.teamIds : '') || (isMe(p.id) && can('self'));

// Salon de discussion que ce rôle peut lire. Même règle que inRoom() dans firestore.rules : un joueur ne lit jamais une autre équipe.
export const inRoom = (room, r = role()) => room === 'club' || r === 'admin' || (r !== 'player' && !state.roles[r]?.[OWN_TEAMS]) || (state.member?.teamIds || []).includes(room);

// Équipes où l'on a le droit d'agir, pour remplir les listes de choix
export const teamsFor = (perm) => teams().filter((t) => can(perm, t.id));
