// Vocal de l'équipe. Il vit dans cette page : la fermer raccroche. Le salon lui-même est dans voice-room.js.
import { state, patch, subscribe, can, isAdmin, teamsFor, myPerson, nameOf } from './store.js';
import { backend } from './backend.js';
import { pref } from './kv.js';
import { Room } from './voice-room.js';

const STALE = 7 * 60000; // sans nouvelle de quelqu'un depuis 7 minutes, il est parti (même durée dans voice-room.js)

let room = null; // le salon ouvert
let now = null; // ce qu'en montrent les écrans
let wanted = '';
let turn = 0; // chaque demande annule la précédente
const fans = new Set();
const tell = () => { for (const fn of [...fans]) fn(); };

// Prévenu très souvent (à chaque fois que quelqu'un se met à parler) : ne redessiner que le nécessaire
export function onVoice(fn) {
  fans.add(fn);
  return () => fans.delete(fn);
}

// null, ou { room, me, online, muted, speaking, tap, mic, why, silenced, mics, outs, peers: [{ uid, name, person, state, muted, speaking, rtt, lost }] }
export const voice = () => now;
export const joining = () => wanted;
export const supported = () => !!(window.RTCPeerConnection && window.AudioContext && navigator.mediaDevices?.getUserMedia);
export const available = () => supported() && state.mode === 'online' && !state.preview;

let drawing = 0;
function push() {
  clearTimeout(drawing);
  drawing = 0;
  now = room && { ...room.state(), mic: !!room.track, why, silenced: !!room.track?.muted, ...devices };
  tell();
}
const soon = () => { drawing ||= setTimeout(push, 60); };

/* ---------- Salons ---------- */

export const rooms = () => (can('voice') ? [{ id: 'club' }, ...teamsFor('voice')] : []);

export const seatsIn = (id) => (state.seats || []).filter((s) => s.room === id && s.at > Date.now() - STALE && s.uid !== state.user?.uid)
  .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'fr'));

// Quelqu'un dont l'appareil s'est éteint finit par disparaître de la liste
let shown = '';
setInterval(() => {
  if (document.hidden || state.phase !== 'app') return;
  const key = rooms().map((r) => seatsIn(r.id).length).join();
  if (key !== shown) { shown = key; patch({}); }
}, 30000);

/* ---------- Micro ---------- */

let ctx = null;
let stream = null;
let why = ''; // sans micro, pourquoi : denied, none, busy
let devices = { mics: [], outs: [] };
const mine = () => pref.get('voice', {});
const track = () => stream?.getAudioTracks()[0];

function closeMic() {
  for (const t of stream?.getTracks() || []) { t.onended = null; t.stop(); }
  stream = null;
}

async function openMic() {
  if (track()?.readyState === 'live') return track();
  closeMic();
  why = '';
  try {
    const got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, ...(mine().mic && { deviceId: mine().mic }) } });
    if (track()?.readyState === 'live') { got.getTracks().forEach((t) => t.stop()); return track(); } // demandé deux fois
    stream = got;
  } catch (e) {
    console.warn('Micro indisponible', e);
    why = { NotFoundError: 'none', NotReadableError: 'busy' }[e.name] || 'denied';
    return null;
  }
  const t = track();
  t.onmute = t.onunmute = soon; // un appel, une autre app ou l'iPhone en arrière-plan : le micro n'envoie plus que du silence
  t.onended = () => { room?.use(null); why = 'none'; push(); setTimeout(repair, 800); }; // casque débranché
  meter().catch((e) => console.warn('Voix non mesurée', e));
  look();
  return t;
}

// Dit qui parle. Sa sortie est muette ; sans elle, certains navigateurs ne le feraient pas tourner.
async function meter() {
  const from = stream;
  await ctx.audioWorklet.addModule(new URL('voice-meter.js', import.meta.url));
  if (from !== stream) return;
  const node = new AudioWorkletNode(ctx, 'voix');
  node.port.onmessage = (e) => { if (from === stream) room?.talks(e.data); };
  ctx.createMediaStreamSource(from).connect(node).connect(ctx.destination);
}

// Le micro marchait, puis s'est arrêté : on le reprend dès que la page est à l'écran
async function repair() {
  if (!room || document.hidden || why === 'denied' || (room.track && track()?.readyState === 'live')) return;
  const r = room;
  const t = await openMic();
  if (r === room) r.use(t);
  push();
}

async function look() {
  const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  const kind = (k) => all.filter((d) => d.kind === k && d.deviceId && d.label).map((d) => ({ id: d.deviceId, label: d.label }));
  const mics = kind('audioinput');
  const inUse = track()?.getSettings().deviceId;
  devices = { mics, outs: 'setSinkId' in HTMLMediaElement.prototype ? kind('audiooutput') : [], micId: mics.some((d) => d.id === inUse) ? inUse : mics[0]?.id || '', outId: mine().out || 'default' };
  soon();
}

export async function setMic(id) {
  pref.set('voice', { ...mine(), mic: id });
  closeMic();
  room?.use(await openMic());
  push();
}
export function setOut(id) {
  pref.set('voice', { ...mine(), out: id });
  room?.speaker(id);
  look();
}
// Le micro avait été refusé : on le redemande
export const askMic = () => setMic(mine().mic);

/* ---------- Entrer, sortir, régler ---------- */

const WHY = {
  refused: () => (!can('voice') ? 'Un admin a retiré le vocal à ton rôle' : isAdmin() ? 'La base refuse le vocal : publie ses nouvelles règles dans Firebase' : 'La base refuse le vocal : un admin doit la mettre à jour'),
  removed: () => 'Tu n’es plus dans le vocal : rejoint sur un autre appareil, ou retiré par un admin',
  alone: () => 'Vocal arrêté : tu y étais seul depuis 30 minutes',
  quiet: () => 'Vocal arrêté : personne n’a parlé depuis deux heures',
  broken: () => 'Le vocal n’a pas pu démarrer dans ce navigateur',
};
let say = () => {};
export const setVoiceMessage = (fn) => { say = fn; };

function stop() {
  turn += 1;
  wanted = '';
  if (state.user) room?.close(); else room?.hang();
  room = null;
  closeMic();
  ctx?.close();
  ctx = null;
  note(null);
}

export async function join(id, { muted = room?.muted } = {}) { // le micro reste coupé quand on change de salon
  stop();
  wanted = id;
  const asked = turn;
  push();
  try {
    ctx = new AudioContext(); // pendant l'appui sur le bouton : après, l'iPhone le refuse
    ctx.resume();
    if (mine().out) ctx.setSinkId?.(mine().out).catch(() => {});
    const t = await openMic();
    if (asked !== turn) return;
    const me = myPerson();
    room = new Room({
      id, me: state.user.uid, name: (me?.name || state.member.name || '').slice(0, 60), person: me?.id || '', muted: !!muted, gains: gains(), sink: mine().out, ctx, changed: soon, left: leave,
    });
    room.use(t);
    wanted = '';
    note(id);
    push();
  } catch (e) {
    console.error(e);
    if (asked === turn) leave('broken');
  }
}

export function leave(reason) {
  stop();
  if (WHY[reason]) say(WHY[reason]());
  push();
}

export function mute(on) {
  room?.mute(on);
  push();
}

// Volume de chacun, ou de tout le monde avec « all » ; 1 = normal
const gains = () => mine().gains || {};
export const gain = (id) => gains()[id] ?? 1;
export function setGain(id, v) {
  const all = { ...gains() };
  if (v === 1) delete all[id]; else all[id] = v;
  pref.set('voice', { ...mine(), gains: all });
  room?.setGains(all);
}

export const kick = (uid) => backend().freeSeat(uid);

/* ---------- La page change d'état ---------- */

// Retenu tant que l'onglet existe : le navigateur peut fermer la page en arrière-plan pour faire de la place, ou on l'actualise
const NOTE = 'exode.vocal';
const note = (id) => (id ? sessionStorage.setItem(NOTE, JSON.stringify({ room: id, muted: room.muted, at: Date.now() })) : sessionStorage.removeItem(NOTE));
setInterval(() => { if (room) note(room.id); }, 15000);

// À l'ouverture de la page. offer(nom du salon, rejoindre) : coupé depuis trop longtemps pour rouvrir le micro sans le demander.
export function resume(offer) {
  const last = JSON.parse(sessionStorage.getItem(NOTE) || 'null');
  if (!last || room || wanted || !available() || !rooms().some((r) => r.id === last.room)) return;
  sessionStorage.removeItem(NOTE);
  const again = () => join(last.room, last);
  if (Date.now() - last.at < 60000) again(); else offer(last.room, again);
}

function wake() {
  if (!room) return;
  ctx.resume().catch(() => {});
  room.hurry();
  repair();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
document.addEventListener('pointerdown', () => { if (ctx?.state === 'suspended') ctx.resume().catch(() => {}); });
window.addEventListener('online', wake);
navigator.connection?.addEventListener?.('change', wake);
navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (room) { look(); repair(); } });
window.addEventListener('pagehide', () => {
  if (!room) return;
  note(room.id);
  backend().dropSeat();
  room.hang();
  room = now = null;
  closeMic();
});
// Déconnecté, ou accès retiré
subscribe(() => { if ((room || wanted) && state.phase !== 'app') leave(); });
