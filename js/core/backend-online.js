// Mode en ligne : comptes Firebase + base Firestore partagée par toute l'équipe.
//
// Pour rester dans l'offre gratuite, chaque appareil garde une copie locale et ne redemande
// que ce qui a changé (updatedAt). Une suppression est donc une marque « deleted », pas un effacement.
import { initializeApp } from '../../vendor/firebase/firebase-app.js';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator, onAuthStateChanged,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut,
  EmailAuthProvider, reauthenticateWithCredential, updatePassword, deleteUser,
} from '../../vendor/firebase/firebase-auth.js';
import {
  initializeFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager, CACHE_SIZE_UNLIMITED,
  collection, doc, query, where, orderBy, limit, onSnapshot, getDocsFromCache, getDocFromCache, getDocFromServer, getDocsFromServer, Timestamp, serverTimestamp,
  increment, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, terminate, clearIndexedDbPersistence, waitForPendingWrites,
} from '../../vendor/firebase/firebase-firestore.js';
import { state, patch, applyChanges, resetData, setSeats } from './store.js';
import { DEFAULT_PERMISSIONS, DEFAULT_SETTINGS } from './constants.js';
import { pref } from './kv.js';
import { uid as newId } from './dom.js';
import { onlineConfig } from './backend.js';

const OVERLAP = 5 * 60 * 1000; // marge de sécurité entre deux synchronisations
const DELTA = ['teams', 'people', 'matches', 'events', 'drafts', 'news', 'solo', 'rivals', 'faces'];

let auth;
let db;
let onError = () => {};
let stops = []; // écoutes liées au membre
let baseStops = []; // écoutes liées au compte
let scope = ''; // droits de lecture avec lesquels les écoutes ont été ouvertes

export const mode = 'online';
export const setErrorHandler = (fn) => { onError = fn; };

/* ---------- Démarrage ---------- */

export function start(config) {
  const { emulator, ...options } = config;
  const app = initializeApp(options);
  auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({ cacheSizeBytes: CACHE_SIZE_UNLIMITED, tabManager: persistentMultipleTabManager() }),
  });
  if (emulator) {
    connectAuthEmulator(auth, emulator.auth, { disableWarnings: true });
    connectFirestoreEmulator(db, emulator.host, emulator.port);
  }
  patch({ mode: 'online' });
  onAuthStateChanged(auth, (user) => {
    const elsewhere = state.user && !leaving; // la connexion s'est fermée sans nous : déconnecté depuis un autre onglet
    closeAll();
    if (!user) {
      patch({ phase: 'auth', user: null, member: null, club: null, clubKnown: false, preview: null });
      if (elsewhere) erase().then(() => location.reload());
      return;
    }
    patch({ user: { uid: user.uid, email: user.email }, phase: state.phase === 'app' ? 'app' : 'boot' });
    openAccount(user.uid);
  });
}

const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v);
function read(snap) {
  const d = snap.data({ serverTimestamps: 'estimate' });
  if (!d) return null;
  for (const k of ['createdAt', 'updatedAt', 'expiresAt', 'joinedAt', 'out']) if (k in d) d[k] = ms(d[k]);
  return d;
}

// Demande au serveur sans passer par la copie locale, que les onglets partagent
function ask(path, token, more) {
  const { projectId, emulator } = onlineConfig();
  const at = emulator ? `http://${emulator.host}:${emulator.port}` : 'https://firestore.googleapis.com';
  return fetch(`${at}/v1/projects/${projectId}/databases/(default)/documents/${path}`, { cache: 'no-store', ...more, headers: { Authorization: `Bearer ${token}` } });
}

// Ce compte n'est-il dans aucun club ? null : le serveur n'a rien dit de sûr
async function absent(uid) {
  for (let i = 0; i < 4; i += 1) {
    if (i) await new Promise((r) => { setTimeout(r, 700 * i); });
    if (auth.currentUser?.uid !== uid) return null;
    const r = await auth.currentUser.getIdToken().then((token) => ask(`members/${uid}`, token)).catch(() => null);
    if (r?.ok) return false;
    if (r?.status === 404) return true;
  }
  return null;
}

function openAccount(uid) {
  let known = false;
  const fail = (e) => {
    // Nos règles laissent toujours lire ces deux documents : un refus veut dire qu'elles ne sont pas publiées
    if (e.code === 'permission-denied') { if (auth.currentUser?.uid === uid) patch({ phase: 'closed' }); } else onError(e, 'Connexion à la base impossible');
  };
  // Avec les changements d'état : au deuxième lancement, « pas encore de club » vient de la copie locale et seul l'état dit que le serveur confirme
  baseStops.push(onSnapshot(doc(db, 'config', 'club'), { includeMetadataChanges: true }, (d) => {
    if (d.metadata.hasPendingWrites && !state.member) return; // création du club : on attend l'accord du serveur
    if (d.exists()) patch({ club: read(d), clubKnown: true });
    else if (!d.metadata.fromCache) patch({ club: null, clubKnown: true });
  }, fail));
  baseStops.push(onSnapshot(doc(db, 'members', uid), { includeMetadataChanges: true }, (d) => {
    // Compte tout juste créé : tant que le serveur n'a pas validé, il refuserait toute lecture
    if (!known && d.metadata.hasPendingWrites && !d.get('joinedAt')) return;
    if (!d.exists()) {
      if (d.metadata.fromCache) return; // seul le serveur peut dire que ce compte n'est pas, ou n'est plus, dans le club
      // Avec deux onglets, la base répond parfois « rien » une fraction de seconde avant d'envoyer le compte : on demande au serveur lui-même
      absent(uid).then((sure) => {
        if (sure === false || auth.currentUser?.uid !== uid) return;
        if (known || pref.get('synced')) { if (sure) sentOut('gone'); } else patch({ member: null, phase: 'join' });
      });
      return;
    }
    known = true;
    const member = { ...read(d), uid };
    if (member.status !== 'active') {
      closeMember();
      resetData();
      patch({ member, phase: 'blocked' });
      // L'appareil oublie l'équipe mais garde la connexion : si l'accès est rétabli, le site se rouvre tout seul
      if (pref.get('synced') && !d.metadata.fromCache) erase().then(() => location.reload());
      return;
    }
    if (member.out) checkSession(member.out);
    patch({ member, phase: 'app' });
    openMember();
  }, fail));
}

function openMember() {
  if (!stops.length) {
    stops.push(onSnapshot(doc(db, 'config', 'permissions'), (d) => {
      if (d.exists()) {
        const saved = d.data().roles || {};
        patch({ roles: { coach: { ...DEFAULT_PERMISSIONS.coach, ...saved.coach }, player: { ...DEFAULT_PERMISSIONS.player, ...saved.player } } });
      }
      openScoped();
    }, () => {}));
    stops.push(onSnapshot(doc(db, 'config', 'settings'), { includeMetadataChanges: true }, (d) => {
      gotSettings(d);
      if (!d.metadata.fromCache) arrived('settings');
    }, () => {}));
    for (const c of DELTA) syncDelta(c, stops);
    stops.push(() => later.forEach((f) => f()));
    reopen();
  }
  openScoped();
}

// Parties ajoutées après la première publication des règles. Tant que l'admin n'a pas publié les nouvelles, la base les refuse :
// chacune a son écoute, et son refus ne gêne pas le reste de l'app.
let later = [];
const refuse = (part) => () => { patch({ refused: { ...state.refused, [part]: true } }); if (part === 'coachOf') openScoped(); };
export function reopen() {
  later.forEach((f) => f());
  later = [];
  patch({ refused: {} }); // rouvre aussi la discussion (voir chat.js)
  later.push(onSnapshot(collection(db, 'voice'), { includeMetadataChanges: true }, (snap) => {
    // La copie locale date de la dernière ouverture : elle montrerait des gens partis depuis longtemps
    if (snap.metadata.fromCache) return;
    setSeats(snap.docs.map((d) => ({ uid: d.id, ...d.data(), at: ms(d.get('at')) })));
    for (const fn of [...seatFans]) fn(state.seats);
  }, () => setSeats(null)));
  syncDelta('slots', later, refuse('slots'));
  // Page visiteurs : ceux qui peuvent la remplir comparent ce qu'elle montre à ce que contient le club (voir showcase.js)
  if (state.member.role !== 'player' || state.member.coachOf?.length) {
    later.push(onSnapshot(doc(db, 'public', 'site'), { includeMetadataChanges: true }, (d) => { if (!d.metadata.fromCache && !d.metadata.hasPendingWrites) patch({ shown: d.exists() ? d.data() : null }); }, refuse('visit')));
  }
  // Page vide, que seules les règles de la version 1.4 laissent lire : elles connaissent les joueurs qui coachent une autre équipe
  if (state.member.role === 'admin' || state.member.coachOf?.length) later.push(onSnapshot(doc(db, 'config', 'coachOf'), () => {}, refuse('coachOf')));
  openScoped();
}

/* ---------- Vocal (voir voice-room.js) ---------- */

const seatFans = new Set();
export function onSeats(fn) {
  seatFans.add(fn);
  fn(state.seats || []);
  return () => seatFans.delete(fn);
}

// Part tout de suite, ou échoue : gardée pour plus tard, une présence ou un appel mentirait
const straight = (work) => runTransaction(db, async (t) => { work(t); }, { maxAttempts: 2 });
let freed = Promise.resolve();
let pass = '';
const readyToGo = async () => { pass = await auth.currentUser.getIdToken(); };

export function freeSeat(uid) {
  const gone = deleteDoc(doc(db, 'voice', uid));
  track(gone);
  if (uid === auth.currentUser?.uid) freed = gone.catch(() => {});
}
export async function sit(seat) {
  await freed; // la place précédente n'est peut-être pas encore rendue
  await readyToGo();
  await straight((t) => t.set(doc(db, 'voice', auth.currentUser.uid), { ...seat, at: serverTimestamp() }));
}
export async function keepSeat() {
  await readyToGo();
  await straight((t) => t.update(doc(db, 'voice', auth.currentUser.uid), { at: serverTimestamp() }));
}
// La page se ferme : le navigateur envoie cette demande-là même après, et les autres voient tout de suite qu'on est parti
export function dropSeat() {
  ask(`voice/${auth.currentUser.uid}`, pass, { method: 'DELETE', keepalive: true }).catch(() => {});
}

export const watchCalls = (fn, refused) => onSnapshot(query(collection(db, 'calls'), where('who', 'array-contains', auth.currentUser.uid)), { includeMetadataChanges: true },
  (snap) => { if (!snap.metadata.fromCache) fn(new Map(snap.docs.map((d) => [d.id, d.data()]))); }, refused);
export const writeCall = (id, values, whole) => straight((t) => t[whole ? 'set' : 'update'](doc(db, 'calls', id), { ...values, at: serverTimestamp() }));
export const eraseCall = (id) => { deleteDoc(doc(db, 'calls', id)).catch(() => {}); };

/* ---------- Page visiteurs (voir showcase.js) ---------- */

// Tout ce dont elle est faite est arrivé du serveur, et pas seulement de la copie gardée dans l'appareil
const fresh = new Set();
const arrived = (part) => { if (!fresh.has(part)) { fresh.add(part); patch({}); } };
export const caughtUp = () => ['settings', 'teams', 'people', 'matches', 'events'].every((c) => fresh.has(c));
// page : ce qu'il faut montrer, ou null pour fermer. Rend faux si un admin vient de la fermer depuis un autre appareil.
export async function writePage(page) {
  if (page && !(await getDocFromServer(doc(db, 'config', 'settings')).catch(() => null))?.get('visit')?.on) return false;
  track(setDoc(doc(db, 'public', 'site'), page ? { on: true, page, at: serverTimestamp() } : { on: false, at: serverTimestamp() }));
  return true;
}

// Un admin vient de leur retirer l'accès : ils sortent du vocal tout de suite
function hangUp(who) {
  for (const s of state.seats || []) if (who(s.uid)) freeSeat(s.uid);
}

// Lectures qui dépendent des droits : notes privées, liste des membres, invitations
let scopedStops = [];
function openScoped() {
  const m = state.member;
  if (!m) return;
  const r = m.role;
  const has = (p) => r === 'admin' || !!state.roles[r]?.[p];
  // Joueur qui coache aussi des équipes : il lit les notes du staff de ces équipes-là
  const coach = r === 'player' && !state.refused.coachOf ? (m.coachOf || []).filter((t) => (m.teamIds || []).includes(t)) : [];
  const staffed = state.roles.coach?.staffNotes ? coach : [];
  const writes = has('notes') || (coach.length > 0 && !!state.roles.coach?.notes);
  const key = JSON.stringify([m.uid, m.personId, has('staffNotes'), writes, has('invites'), r, [...(m.teamIds || [])].sort(), [...staffed].sort()]);
  if (key === scope) return;
  scope = key;
  scopedStops.forEach((f) => f());
  scopedStops = [];
  for (const c of ['notes', 'members', 'invites']) applyChanges(c, [...state.data[c].keys()].map((id) => ({ id, doc: null })));
  if (has('staffNotes')) {
    syncDelta('notes', scopedStops);
  } else {
    const notes = collection(db, 'notes');
    for (const who of ['all', m.personId, ...(m.teamIds || [])].filter(Boolean)) {
      scopedStops.push(listen('notes', query(notes, where('audience', 'array-contains', who))));
    }
    for (const t of staffed) scopedStops.push(listen('notes', query(notes, where('teamId', '==', t)), false, refuse('coachOf')));
    if (writes) scopedStops.push(listen('notes', query(notes, where('createdBy', '==', m.uid))));
  }
  if (r === 'admin') scopedStops.push(listen('members', collection(db, 'members')));
  if (has('invites')) scopedStops.push(listen('invites', collection(db, 'invites')));
}

// Date jusqu'à laquelle la copie locale est complète, pour chaque collection. La date du dernier document gardé ne suffit pas :
// on a pu y écrire soi-même (sa fiche, en rejoignant le club) sans avoir encore reçu ce que les autres ont fait avant.
const markOf = (col) => `${auth.currentUser?.uid}|${col}`;
const synced = (col) => pref.get('synced', {})[markOf(col)] || 0;
function markSynced(col, docs) {
  const before = synced(col);
  const at = docs.reduce((x, d) => (d.metadata.hasPendingWrites ? x : Math.max(x, ms(d.get('updatedAt')) || 0)), before);
  if (at > before) pref.set('synced', { ...pref.get('synced', {}), [markOf(col)]: at });
}

function listen(col, q, delta = false, refused = () => retrySoon(col)) {
  return onSnapshot(q, { includeMetadataChanges: delta }, async (snap) => {
    const live = !snap.metadata.fromCache;
    if (live && delta) markSynced(col, snap.docs);
    const out = [];
    for (const c of snap.docChanges()) {
      if (c.type !== 'removed') out.push({ id: c.doc.id, doc: withMine(col, c.doc.id, read(c.doc)) });
      else {
        // Sorti de la requête : soit effacé, soit une modification refusée par le serveur
        const kept = await getDocFromCache(c.doc.ref).catch(() => null);
        out.push({ id: c.doc.id, doc: withMine(col, c.doc.id, kept?.exists() ? read(kept) : null) });
      }
    }
    if (live) retries = 0;
    if (out.length) applyChanges(col, out);
    if (live && delta) arrived(col);
  }, (e) => {
    if (e.code === 'permission-denied') refused();
    else onError(e, `Lecture impossible (${col})`);
  });
}

// Un droit retiré ou rendu par un admin coupe les écoutes en cours : on les rouvre avec les nouveaux droits
let retries = 0;
let retryTimer = 0;
function retrySoon(col) {
  console.warn(`Lecture refusée (${col})`);
  if (retryTimer || retries >= 3) return;
  retries += 1;
  retryTimer = setTimeout(() => {
    retryTimer = 0;
    if (state.member?.status !== 'active') return;
    closeMember();
    openMember();
  }, 1500 * retries);
}

function syncDelta(col, bag, refused) {
  let closed = false;
  let stop = () => {};
  bag.push(() => { closed = true; stop(); });
  (async () => {
    const ref = collection(db, col);
    const cached = await getDocsFromCache(ref).catch(() => null);
    if (closed) return;
    if (cached?.size) applyChanges(col, cached.docs.map((d) => ({ id: d.id, doc: withMine(col, d.id, read(d)) })));
    const from = cached?.size ? synced(col) : 0;
    stop = listen(col, query(ref, where('updatedAt', '>', Timestamp.fromMillis(Math.max(0, from - OVERLAP)))), true, refused);
  })();
}

function closeMember() {
  [...stops, ...scopedStops].forEach((f) => f());
  stops = [];
  scopedStops = [];
  scope = '';
  fresh.clear();
  patch({ shown: undefined });
}
function closeAll() {
  closeMember();
  baseStops.forEach((f) => f());
  baseStops = [];
}

/* ---------- Écriture ---------- */

// Une écriture part au serveur dès qu'il y a du réseau.
function track(promise, undo) {
  patch({ pending: state.pending + 1 });
  promise.catch((e) => { onError(e); undo?.(); }).finally(() => patch({ pending: Math.max(0, state.pending - 1) }));
}
// Elle est visible tout de suite. Les écoutes ne suffisent pas : elles trient par date du serveur,
// et un document modifié hors ligne n'a pas encore la sienne.
function show(col, id, doc) {
  const by = auth.currentUser.uid;
  applyChanges(col, [{ id, doc: doc && { ...doc, updatedAt: Date.now(), updatedBy: by } }]);
}
// Refusée par le serveur : on revient à ce que contient la copie locale
const undo = (col, id) => async () => {
  const d = await getDocFromCache(doc(db, col, id)).catch(() => null);
  applyChanges(col, [{ id, doc: d?.exists() ? read(d) : null }]);
};
const stamp = () => ({ updatedAt: serverTimestamp(), updatedBy: auth.currentUser.uid });

// Ce qu'on vient de changer reste affiché tant que c'est en route : une écoute en retard d'une écriture montrerait l'ancienne version,
// et un appui à ce moment-là enregistrerait par-dessus.
const sending = new Map(); // 'matches/ID' → [changement…] : chacun reçoit le document et le rend modifié
const withMine = (col, id, doc) => (sending.get(`${col}/${id}`) || []).reduce((d, change) => change(d), doc);
function write(col, id, promise, change) {
  const key = `${col}/${id}`;
  const mine = sending.get(key) || [];
  sending.set(key, mine);
  mine.push(change);
  const arrived = () => { mine.splice(mine.indexOf(change), 1); if (!mine.length) sending.delete(key); };
  promise.then(arrived, arrived);
  track(promise, undo(col, id));
  show(col, id, change(state.data[col].get(id) || null));
}

export function save(col, data) {
  const { id = newId(), createdAt, createdBy, updatedAt, updatedBy, ...rest } = data;
  const ref = doc(db, col, id);
  const old = state.data[col].get(id);
  if (old) write(col, id, updateDoc(ref, { ...rest, ...stamp() }), (d) => d && { ...d, ...rest });
  else {
    const first = { createdAt: Date.now(), createdBy: auth.currentUser.uid };
    write(col, id, setDoc(ref, { ...rest, ...first, createdAt: serverTimestamp(), ...stamp() }), (d) => ({ ...first, ...d, ...rest }));
  }
  return id;
}

export function remove(col, id) {
  const gone = col === 'members' || col === 'invites' ? deleteDoc(doc(db, col, id)) : updateDoc(doc(db, col, id), { deleted: true, ...stamp() });
  if (col === 'members') hangUp((uid) => uid === id);
  write(col, id, gone, () => null);
}

export function rsvp(eventId, personId, entry) {
  write('events', eventId, updateDoc(doc(db, 'events', eventId), { [`rsvp.${personId}`]: entry, ...stamp() }), (d) => d && { ...d, rsvp: { ...d.rsvp, [personId]: entry } });
}

// Soirs libres d'une personne, remplacés d'un bloc
export function saveSlots(personId, days) {
  write('slots', personId, setDoc(doc(db, 'slots', personId), { days, ...stamp() }), () => ({ days }));
}

export const saveClub = (p) => track(updateDoc(doc(db, 'config', 'club'), { ...p, ...stamp() }));
export function saveRoles(roles) {
  track(setDoc(doc(db, 'config', 'permissions'), { roles, ...stamp() }));
  hangUp((uid) => roles[state.data.members.get(uid)?.role]?.voice === false);
}
// Deux réglages changés coup sur coup : le second part de l'écran, il doit déjà y trouver le premier
let settingsOut = 0;
const gotSettings = (d) => { if (d.exists() && !settingsOut) patch({ settings: { ...structuredClone(DEFAULT_SETTINGS), ...d.data() } }); };
export function saveSettings({ updatedAt, updatedBy, ...rest }) {
  const ref = doc(db, 'config', 'settings');
  const sent = setDoc(ref, { ...rest, ...stamp() });
  const settled = () => { settingsOut -= 1; getDocFromCache(ref).then(gotSettings, () => {}); };
  settingsOut += 1;
  sent.then(settled, settled);
  track(sent);
  patch({ settings: { ...structuredClone(DEFAULT_SETTINGS), ...rest } });
}
export const saveMe = (p) => track(updateDoc(doc(db, 'members', auth.currentUser.uid), p));

/* ---------- Discussion ---------- */

const msgs = (room) => collection(db, 'chat', room, 'msgs');
const message = (d) => ({ ...read(d), id: d.id, pending: d.metadata.hasPendingWrites });

// Suit les derniers messages d'un salon : onWindow(messages, venus du serveur ?). La demande est toujours la même : la copie locale y répond
// tout de suite, sans relire tous les vieux messages.
export function watchRoom(room, size, onWindow, onGone, onRefused) {
  const { uid } = auth.currentUser;
  return onSnapshot(query(msgs(room), orderBy('createdAt', 'desc'), limit(size)), { includeMetadataChanges: true }, (snap) => {
    onWindow(snap.docs.map(message), !snap.metadata.fromCache);
    for (const c of snap.docChanges()) {
      if (c.type !== 'removed') continue;
      // Sorti des derniers messages : poussé par de plus récents, ou refusé par la base et effacé de la copie locale
      getDocFromCache(c.doc.ref).catch(() => null).then((d) => { if (!d?.exists()) onGone(c.doc.id); });
    }
  }, () => { if (auth.currentUser?.uid === uid) onRefused(); });
}
// Une page de messages plus anciens ; demande du réseau
export const olderMessages = async (room, before, size) => (await getDocsFromServer(query(msgs(room), where('createdAt', '<', Timestamp.fromMillis(before)), orderBy('createdAt', 'desc'), limit(size)))).docs.map(message);

export function say(room, { text, name, person, reply }) {
  track(setDoc(doc(msgs(room), newId()), { text, name, person, reply, createdAt: serverTimestamp(), createdBy: auth.currentUser.uid, ...stamp() }));
}
export const unsay = (room, id) => track(updateDoc(doc(msgs(room), id), { deleted: true, text: '', reply: null, ...stamp() }));

/* ---------- Comptes ---------- */

export const signUp = (email, password) => createUserWithEmailAndPassword(auth, email, password);
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);

const confirmPassword = (password) => reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password));

export async function changePassword(current, next) {
  await confirmPassword(current);
  await updatePassword(auth.currentUser, next);
}

// Rien de l'équipe ne doit rester lisible sur l'appareil après la déconnexion
async function erase() {
  pref.set('synced', null);
  pref.drop('draft:');
  await terminate(db).then(() => clearIndexedDbPersistence(db)).catch(() => {});
}

let leaving = false;
async function leave() {
  leaving = true;
  closeAll();
  await signOut(auth);
  resetData();
  await erase();
}

export async function logout() {
  if (state.pending && navigator.onLine) await Promise.race([waitForPendingWrites(db), new Promise((r) => { setTimeout(r, 4000); })]);
  await leave();
  location.replace(location.pathname);
}

// Un admin a déconnecté ce compte : l'appareil oublie tout, puis la page de connexion dit pourquoi (voir gate.js)
async function sentOut(why) {
  if (leaving) return;
  pref.set('sentOut', why);
  await leave();
  history.replaceState(null, '', `${location.pathname}#/accueil`);
  location.reload();
}

// « Fermer sa session » : un admin note l'heure sur le compte. Toute session ouverte avant s'arrête, sur tous les appareils ; une nouvelle connexion repart.
function checkSession(closed) {
  auth.currentUser?.getIdTokenResult().then((t) => { if (Date.parse(t.authTime) < closed) sentOut('closed'); }, () => {}); // sans réseau : à la prochaine nouvelle du serveur
}

export async function deleteAccount(password) {
  await confirmPassword(password);
  const { uid } = auth.currentUser;
  const batch = writeBatch(db);
  if (state.member?.personId) batch.update(doc(db, 'people', state.member.personId), { uid: null, ...stamp() });
  if (state.member) batch.delete(doc(db, 'members', uid));
  leaving = true;
  closeAll();
  await batch.commit();
  await deleteUser(auth.currentUser);
  await erase();
  location.replace(location.pathname);
}

/* ---------- Club et invitations ---------- */

export async function createClub({ clubName, tag, name }) {
  const me = auth.currentUser;
  const personId = newId();
  const batch = writeBatch(db);
  batch.set(doc(db, 'config', 'club'), { name: clubName, tag, logo: '', ownerUid: me.uid, createdAt: serverTimestamp(), ...stamp() });
  batch.set(doc(db, 'config', 'permissions'), { roles: DEFAULT_PERMISSIONS, ...stamp() });
  batch.set(doc(db, 'config', 'settings'), { ...DEFAULT_SETTINGS, ...stamp() });
  batch.set(doc(db, 'members', me.uid), {
    name, email: me.email, role: 'admin', teamIds: [], personId, status: 'active', invite: null, joinedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'people', personId), {
    kind: 'staff', name, job: 'Manager', teamIds: [], uid: me.uid, createdAt: serverTimestamp(), createdBy: me.uid, ...stamp(),
  });
  await batch.commit();
}

const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const cleanCode = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const showCode = (c) => `${c.slice(0, 4)}-${c.slice(4)}`;

// roles : { kind, plays, coaches } de la fiche qui sera créée ; coachOf : équipes qu'un joueur coache en plus
export function createInvite({ role, teamIds, coachOf, roles, personId, maxUses, days }) {
  const a = new Uint32Array(8);
  crypto.getRandomValues(a);
  const code = Array.from(a, (x) => ABC[x % ABC.length]).join('');
  track(setDoc(doc(db, 'invites', code), {
    role, teamIds: teamIds || [], coachOf: coachOf || [], roles, personId: personId || null, maxUses, uses: 0,
    expiresAt: Timestamp.fromMillis(Date.now() + days * 864e5), createdAt: serverTimestamp(), createdBy: auth.currentUser.uid,
  }));
  return code;
}

export async function join(codeText, name) {
  const code = cleanCode(codeText);
  if (code.length !== 8) throw new Error('code-format');
  const ref = doc(db, 'invites', code);
  const snap = await getDocFromServer(ref);
  if (!snap.exists()) throw new Error('code-unknown');
  const inv = snap.data();
  if (inv.uses >= inv.maxUses) throw new Error('code-used');
  if (ms(inv.expiresAt) < Date.now()) throw new Error('code-expired');
  const me = auth.currentUser;
  const personId = inv.personId || newId();
  const batch = writeBatch(db);
  batch.set(doc(db, 'members', me.uid), {
    name, email: me.email, role: inv.role, teamIds: inv.teamIds, coachOf: inv.coachOf || [], personId, status: 'active', invite: code, joinedAt: serverTimestamp(),
  });
  batch.update(ref, { uses: increment(1) });
  if (inv.personId) batch.update(doc(db, 'people', personId), { uid: me.uid, ...stamp() });
  else {
    batch.set(doc(db, 'people', personId), {
      kind: inv.role === 'player' ? 'player' : 'staff', ...inv.roles, name, teamIds: inv.teamIds, uid: me.uid,
      status: 'main', job: inv.role === 'player' && !inv.coachOf?.length ? '' : 'Coach', createdAt: serverTimestamp(), createdBy: me.uid, ...stamp(),
    });
  }
  await batch.commit();
}

export function saveMember(uid, p) {
  track(updateDoc(doc(db, 'members', uid), p));
  if (p.status === 'blocked' || p.out) hangUp((x) => x === uid);
}
export const closeSession = (uid) => saveMember(uid, { out: serverTimestamp() });

/* ---------- Messages d'erreur ---------- */

const MESSAGES = {
  'auth/email-already-in-use': 'Un compte existe déjà avec cet email. Connecte-toi.',
  'auth/invalid-email': "Cet email n'est pas valide.",
  'auth/weak-password': 'Mot de passe trop court : 8 caractères minimum.',
  'auth/password-does-not-meet-requirements': 'Mot de passe trop simple.',
  'auth/invalid-credential': 'Email ou mot de passe incorrect.',
  'auth/wrong-password': 'Mot de passe incorrect.',
  'auth/user-not-found': 'Aucun compte avec cet email.',
  'auth/user-disabled': 'Ce compte a été désactivé.',
  'auth/too-many-requests': 'Trop d’essais. Attends quelques minutes.',
  'auth/network-request-failed': 'Pas de réseau. Vérifie ta connexion.',
  'auth/operation-not-allowed': "La connexion par email n'est pas activée. Dans Firebase : Authentication, « Sign-in method », « Email/password ».",
  'auth/configuration-not-found': "Authentication n'est pas encore activé dans Firebase.",
  'code-format': 'Un code fait 8 caractères, par exemple ABCD-2345.',
  'code-unknown': "Ce code n'existe pas. Vérifie-le avec ton admin.",
  'code-used': 'Ce code a déjà été utilisé. Demande-en un nouveau.',
  'code-expired': 'Ce code a expiré. Demande-en un nouveau.',
  'permission-denied': "Refusé : ton rôle ne permet pas de faire ça.",
  unavailable: 'Pas de réseau. Réessaie une fois connecté.',
  'resource-exhausted': 'La limite gratuite du jour est atteinte. Ça repart demain.',
};
export const explain = (e) => MESSAGES[e?.code] || MESSAGES[e?.message] || `Erreur inattendue (${e?.code || e?.message || 'inconnue'})`;
