// Mode « sur cet appareil » : mêmes fonctions que le mode en ligne, mais tout reste dans l'appareil.
import { state, patch, applyChanges, resetData, COLLECTIONS } from './store.js';
import { DEFAULT_PERMISSIONS, DEFAULT_SETTINGS } from './constants.js';
import { kvGet, kvSet, kvDel } from './kv.js';
import { uid, debounce } from './dom.js';

const KEY = 'local';
const ME = { uid: 'local', role: 'admin', status: 'active' };
let docs = {};
let onError = () => {};

const flush = debounce(() => {
  kvSet(KEY, { club: state.club, roles: state.roles, settings: state.settings, docs, me: state.member })
    .catch((e) => onError(e, 'Enregistrement impossible sur cet appareil'));
}, 150);

export const mode = 'local';
export const setErrorHandler = (fn) => { onError = fn; };
export const exists = async () => !!(await kvGet(KEY));

export async function start() {
  const saved = (await kvGet(KEY)) || {};
  docs = Object.fromEntries(COLLECTIONS.map((c) => [c, saved.docs?.[c] || {}]));
  resetData();
  patch({
    mode: 'local', phase: 'app', user: { uid: 'local', email: '' }, preview: null, pending: 0,
    member: { name: 'Moi', teamIds: [], personId: null, ...saved.me, ...ME },
    club: { name: 'EXODE', tag: 'EXD', ...saved.club, ownerUid: 'local' },
    roles: saved.roles || structuredClone(DEFAULT_PERMISSIONS),
    settings: { ...structuredClone(DEFAULT_SETTINGS), ...saved.settings },
  });
  for (const c of COLLECTIONS) applyChanges(c, Object.entries(docs[c]).map(([id, doc]) => ({ id, doc })));
}

// Le club d'exemple de la version 1.0.0 n'existe plus : ses données inventées s'effacent au démarrage.
// Ce que la personne y avait créé elle-même est gardé pour le vrai club, sauf ce qui parle d'une équipe ou d'un joueur inventé.
export async function dropSample() {
  const { club, docs: all } = (await kvGet(KEY)) || {};
  if (!club?.example) return;
  const fake = new Set(Object.values(all).flatMap((col) => Object.keys(col).filter((id) => col[id].createdBy === 'exemple')));
  const about = (d) => [d.teamId, d.personId, ...(d.games || []).flatMap((g) => (g.p || []).map((p) => p.pid))];
  const data = Object.fromEntries(Object.entries(all).map(([c, col]) => [c, Object.entries(col).filter(([id, d]) => !fake.has(id) && !about(d).some((x) => fake.has(x)))
    .map(([id, d]) => ({ id, ...d, ...(d.teamIds && { teamIds: d.teamIds.filter((t) => !fake.has(t)) }) }))]));
  if (Object.keys(data).some((c) => c !== 'faces' && data[c].length)) await kvSet('toImport', { app: 'exode', format: 1, data });
  await kvDel(KEY);
}

export async function stop() {
  resetData();
}

export async function wipe() {
  docs = {};
  await kvDel(KEY);
  resetData();
}

export function save(col, data) {
  const { id = uid(), ...rest } = data;
  const now = Date.now();
  const old = docs[col][id];
  const doc = { createdAt: now, createdBy: 'local', ...old, ...rest, updatedAt: now, updatedBy: 'local' };
  docs[col][id] = doc;
  applyChanges(col, [{ id, doc }]);
  flush();
  return id;
}

export function remove(col, id) {
  delete docs[col][id];
  applyChanges(col, [{ id, doc: null }]);
  flush();
}

export const saveSlots = (personId, days) => save('slots', { id: personId, days });

export function rsvp(eventId, personId, entry) {
  const ev = docs.events[eventId];
  if (ev) save('events', { id: eventId, rsvp: { ...ev.rsvp, [personId]: entry } });
}

const saveConfig = (key) => (value) => {
  patch({ [key]: key === 'club' ? { ...state.club, ...value } : value });
  flush();
};
export const saveClub = saveConfig('club');
export const saveRoles = saveConfig('roles');
export const saveSettings = saveConfig('settings');

export function saveMe(p) {
  patch({ member: { ...state.member, ...p } });
  flush();
}
