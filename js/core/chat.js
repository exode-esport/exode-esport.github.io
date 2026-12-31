// Discussion écrite : un salon par équipe, et « club » pour tout le monde.
// Les messages restent ici plutôt que dans store.js : il en arrive sans arrêt, et l'écran de discussion se redessine
// lui-même pour ne jamais fermer le clavier.
import { state, patch, subscribe, teams, can, inRoom, myPerson } from './store.js';
import { backend } from './backend.js';
import { pref } from './kv.js';
import { OWN_TEAMS } from './constants.js';

const FEW = 10; // assez pour compter les messages non lus d'un salon fermé : la base gratuite limite le nombre de lectures
const PAGE = 40;
export const MAX = 2000; // même limite dans firestore.rules

// salon -> { size, stop, msgs, top : date du plus récent, live : le serveur a envoyé cette page, floor : depuis cette date il ne manque rien, 0 = depuis le début }
const open = new Map();
const fans = new Set();
let told = '';

// Prévenu à chaque message
export function onChat(fn) {
  fans.add(fn);
  return () => fans.delete(fn);
}
function tell() {
  for (const fn of [...fans]) fn();
  // Le reste de l'app ne montre que les messages non lus
  const key = rooms().map((r) => `${r.id}${ready(r.id)}${unread(r.id)}${last(r.id)?.id}`).join();
  if (key !== told) { told = key; patch({}); }
}

/* ---------- Salons ---------- */

export const available = () => state.mode === 'online';
export const rooms = () => (available() ? [...teams().filter((t) => inRoom(t.id)), { id: 'club' }] : []);

// Un admin peut lire toutes les équipes : seules les siennes le préviennent, sauf s'il n'en a aucune
const myTeams = () => new Set([...(state.member?.teamIds || []), ...(myPerson()?.teamIds || [])]);
export const followed = () => {
  const mine = myTeams();
  return rooms().filter((r) => r.id === 'club' || !mine.size || mine.has(r.id));
};

const time = (m) => (m.pending ? Infinity : m.createdAt); // pas encore parti : après tous les autres
export const messages = (room) => [...(open.get(room)?.msgs.values() || [])].sort((a, b) => time(a) - time(b) || a.createdAt - b.createdAt);
export const last = (room) => messages(room).at(-1);
export const ready = (room) => !!open.get(room)?.live;
// Faux juste après l'ouverture de l'app, tant que la base n'a pas dit où des messages attendent
export const loaded = () => teams().length > 0 && followed().every((r) => ready(r.id));
export const more = (room) => ready(room) && open.get(room).floor > 0;
export const top = (room) => open.get(room)?.top || 0;

/* ---------- Lu, non lu ---------- */

export const seen = (room) => pref.get('chatSeen', {})[room] ?? state.member?.joinedAt ?? 0;
export const fresh = (room, since = seen(room)) => messages(room).filter((m) => m.createdAt > since && m.createdBy !== state.user?.uid);
export const unread = (room) => fresh(room).length;
export const unreadAll = () => followed().reduce((n, r) => n + unread(r.id), 0);

export function markRead(room) {
  const at = top(room);
  if (at <= seen(room)) return;
  pref.set('chatSeen', { ...pref.get('chatSeen', {}), [room]: at });
  patch({});
}

/* ---------- Écouter la base ---------- */

function listen(room, size) {
  const r = open.get(room) || { msgs: new Map(), top: 0, floor: 0, live: false };
  r.stop?.();
  r.size = size;
  r.live = false;
  open.set(room, r);
  r.stop = backend().watchRoom(room, size, (list, live) => {
    const dates = list.filter((m) => !m.pending).map((m) => m.createdAt);
    if (live && (dates.length || list.length < size)) {
      const low = list.length < size ? 0 : Math.min(...dates);
      if (r.live && r.top >= low) r.floor = Math.min(r.floor, low);
      else {
        // Première réponse, ou trop de messages pendant une coupure : il pourrait en manquer avant ceux-là
        for (const [id, m] of r.msgs) if (m.createdAt < low) r.msgs.delete(id);
        r.floor = low;
      }
      r.live = true;
    }
    r.top = Math.max(r.top, ...dates);
    for (const m of list) if (m.deleted) r.msgs.delete(m.id); else r.msgs.set(m.id, m);
    tell();
  }, (id) => { r.msgs.delete(id); tell(); }, () => {
    // Tout le monde peut lire le salon du club : s'il est refusé, les règles publiées ne connaissent pas encore la discussion
    if (room === 'club') patch({ refused: { ...state.refused, chat: true } });
  });
}

// Salon affiché : une page entière de messages
export function enter(room) {
  const r = open.get(room);
  if (r && r.size < PAGE) listen(room, PAGE);
}

export async function older(room) {
  const r = open.get(room);
  const list = await backend().olderMessages(room, r.floor + 1, PAGE);
  for (const m of list) if (!m.deleted) r.msgs.set(m.id, m);
  r.floor = list.length < PAGE ? 0 : Math.min(...list.map((m) => m.createdAt));
  tell();
}

// Ouvre un salon dès qu'on y a droit, le ferme quand on n'y a plus droit
let rights = '';
subscribe(() => {
  const on = available() && state.phase === 'app' && !state.refused.chat;
  const { role, teamIds } = (on && state.member) || {};
  const want = on ? ['club', ...teams().map((t) => t.id).filter((id) => inRoom(id, role))] : [];
  const key = JSON.stringify([role, teamIds, state.roles[role]?.[OWN_TEAMS]]);
  for (const [id, r] of open) if (key !== rights || !want.includes(id)) { r.stop(); open.delete(id); }
  rights = key;
  for (const id of want) if (!open.has(id)) listen(id, FEW);
});

/* ---------- Écrire ---------- */

export const canWrite = () => can('chat') && !state.preview;
export const canErase = (m) => !state.preview && (m.createdBy === state.user?.uid || state.member?.role === 'admin');

export function send(room, text, to) {
  backend().say(room, {
    text: text.trim().slice(0, MAX), name: (myPerson()?.name || state.member.name || '').slice(0, 60), person: state.member.personId,
    reply: to ? { id: to.id, name: to.name.slice(0, 60), text: to.text.slice(0, 200) } : null,
  });
}
export const erase = (room, id) => backend().unsay(room, id);
