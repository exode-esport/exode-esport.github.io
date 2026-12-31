// Envoi direct d'une vidéo sur YouTube. Le fichier part de l'appareil vers Google, sans passer par un serveur à nous. Google demande à la personne
// son compte et son accord, puis prête au site un droit d'une heure : il reste en mémoire et n'est écrit nulle part.
import { state, matchOf } from './store.js';
import { writeVideos } from './videos.js';
import { uid } from './dom.js';

const SCOPE = 'https://www.googleapis.com/auth/youtube.upload';
const LIBRARY = 'https://accounts.google.com/gsi/client';
const SEND = 'https://www.googleapis.com/upload/youtube/v3/videos';
// Le fichier part par morceaux (YouTube veut des multiples de 256 Ko) : après certaines coupures, le navigateur renvoie de lui-même toute la requête
const PART = 64 * 2 ** 20;

export const LONG = 15 * 60; // au-delà, YouTube refuse la vidéo si la chaîne n'a pas été confirmée
export const findClient = (text) => /\d+-\w+\.apps\.googleusercontent\.com/.exec(text || '')?.[0] || '';
export const linked = () => state.mode === 'online' && !!findClient(state.club?.google);

// code : 'google' s'il suffit de redonner son accord, 'net' s'il suffit de réessayer
const failure = (friendly, code = '') => Object.assign(new Error(friendly), { friendly, code });

/* ---------- Accord de Google ---------- */

let library = null;
// Va chercher la fenêtre de connexion de Google. À faire avant l'appui sur le bouton : elle doit s'ouvrir pendant l'appui, sinon le navigateur la bloque.
export function prepare() {
  library ??= new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = LIBRARY;
    el.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google.accounts.oauth2) : reject());
    el.onerror = reject;
    document.head.append(el);
  }).catch(() => {
    library = null;
    throw failure('La fenêtre de Google ne se charge pas. Vérifie ton réseau, ou coupe ton bloqueur de pub pour ce site.');
  });
  return library;
}

let pass = null; // { value, until }
export const signed = () => !!pass && pass.until > Date.now();
export const forget = () => { pass = null; };

const CLOSED = {
  popup_failed_to_open: 'Ton navigateur a bloqué la fenêtre de Google. Autorise les fenêtres pour ce site, puis recommence.',
  popup_closed: 'La fenêtre de Google s’est fermée avant la fin.',
};
export async function signIn(client = state.club.google) {
  const oauth = await prepare();
  await new Promise((resolve, reject) => {
    oauth.initTokenClient({
      client_id: findClient(client),
      scope: SCOPE,
      callback: (r) => {
        if (r.error) reject(failure(r.error === 'access_denied' ? 'Google n’a pas reçu ton accord.' : `Google a refusé : ${r.error_description || r.error}`));
        else if (!oauth.hasGrantedAllScopes(r, SCOPE)) reject(failure('Il manque l’accord pour YouTube : recommence, et coche la case dans la fenêtre de Google.'));
        else {
          pass = { value: r.access_token, until: Date.now() + (Number(r.expires_in) - 60) * 1000 };
          resolve();
        }
      },
      error_callback: (e) => reject(failure(CLOSED[e?.type] || 'La connexion à Google n’a pas marché. Réessaie.')),
    }).requestAccessToken();
  });
}

/* ---------- Refus de YouTube ---------- */

const NOT_ON = 'YouTube n’est pas encore activé dans le projet Google du club (Administration, Envoi sur YouTube, étape 1). Si tu viens de le faire, attends quelques minutes.';
const TIRED = 'EXODE a envoyé trop de vidéos aujourd’hui. Réessaie demain.';
const NO_LEAVE = 'Il manque l’accord pour YouTube : recommence, et coche la case dans la fenêtre de Google.';
const WHY = {
  youtubeSignupRequired: 'Ce compte Google n’a pas encore de chaîne YouTube. Crée-la sur YouTube, puis recommence.',
  uploadLimitExceeded: 'YouTube n’accepte plus de vidéo sur cette chaîne aujourd’hui. Réessaie demain.',
  quotaExceeded: TIRED, dailyLimitExceeded: TIRED, rateLimitExceeded: TIRED, RATE_LIMIT_EXCEEDED: TIRED,
  accessNotConfigured: NOT_ON, SERVICE_DISABLED: NOT_ON,
  insufficientPermissions: NO_LEAVE, ACCESS_TOKEN_SCOPE_INSUFFICIENT: NO_LEAVE,
  invalidTitle: 'YouTube refuse ce titre. Change-le, puis recommence.',
  invalidDescription: 'YouTube refuse cette description. Change-la, puis recommence.',
};
const reasonsOf = (body) => [...(body?.error?.errors || []), ...(body?.error?.details || [])].map((x) => x.reason).filter(Boolean);
const knownReason = (body) => reasonsOf(body).find((r) => WHY[r]);
function refused({ status, body }) {
  const reasons = reasonsOf(body);
  const known = knownReason(body);
  if (known) return failure(WHY[known], WHY[known] === NO_LEAVE ? 'google' : '');
  if (status === 401) { forget(); return failure('Google redemande ton accord pour continuer.', 'google'); }
  return failure(`YouTube a refusé la vidéo (${reasons[0] || status}).`);
}

/* ---------- Envois ---------- */

// { id, file, title, text, privacy, kids, to: { match, name, game, show }, state, sent, left, why, code }
// state : wait (son tour viendra), send, net (coupure, il reprendra seul), stop (il faut agir : voir why et code)
const jobs = [];
const fans = new Set();
let ended = () => {};
export const uploads = () => jobs;
export const onEnd = (fn) => { ended = fn; }; // (envoi, { url, channel, kept })
export function onUploads(fn) { fans.add(fn); return () => fans.delete(fn); }

const leaving = (e) => e.preventDefault(); // « Quitter le site ? » : fermer la page arrêterait l'envoi
let awake = null; // l'écran reste allumé : éteint, le téléphone couperait l'envoi
let guarded = false;
function guard() {
  const on = jobs.some((j) => j.state !== 'stop');
  if (on !== guarded) { guarded = on; window[on ? 'addEventListener' : 'removeEventListener']('beforeunload', leaving); }
  if (!on) { awake?.then((w) => w?.release()); awake = null; } else if (!awake && !document.hidden) {
    awake = navigator.wakeLock?.request('screen').then((w) => { w.addEventListener('release', () => { awake = null; }); return w; }).catch(() => null) || null;
  }
}
document.addEventListener('visibilitychange', guard);

function tell() {
  guard();
  for (const fn of [...fans]) fn(jobs);
}

export function send(list) {
  for (const x of list) jobs.push({ ...x, id: uid(), state: 'wait', sent: 0 });
  tell();
  run();
}

export function drop(job) {
  const i = jobs.indexOf(job);
  if (i < 0) return;
  jobs.splice(i, 1);
  job.gone = true;
  job.request?.abort();
  job.wake?.();
  tell();
}
export const dropAll = () => [...jobs].forEach(drop);

export async function again(job) {
  if (job.code === 'google' || !signed()) await signIn();
  for (const j of jobs) if (j === job || (j.state === 'stop' && j.code === 'google')) Object.assign(j, { state: 'wait', why: '', code: '' });
  tell();
  run();
}

let busy = false;
async function run() {
  const job = !busy && jobs.find((j) => j.state === 'wait');
  if (!job) return;
  busy = true;
  job.state = 'send';
  tell();
  try {
    const video = await deliver(job);
    if (!job.gone) finish(job, video);
  } catch (e) {
    if (!e.friendly) console.error(e);
    Object.assign(job, { state: 'stop', why: e.friendly || 'L’envoi s’est arrêté à cause d’une erreur.', code: e.friendly ? e.code : 'net' });
  }
  busy = false;
  tell();
  run();
}

function finish(job, video) {
  const url = `https://youtu.be/${video.id}`;
  const { match, ...rest } = job.to;
  const m = matchOf(match);
  if (m) writeVideos(m, (all) => [...all, { id: job.id, url, ...rest }]);
  jobs.splice(jobs.indexOf(job), 1);
  ended(job, { url, channel: video.snippet?.channelTitle || '', kept: !!m });
}

// Suit la vidéo jusqu'au bout. Après une coupure, on demande à YouTube ce qu'il a déjà reçu et on ne renvoie que le reste.
async function deliver(job) {
  let from = job.session ? null : 0; // premier octet à envoyer ; null : à lui demander
  let safe = 0; // octets qu'il dit avoir gardés
  let misses = 0;
  while (!job.gone) {
    const r = !job.session ? await open(job, job.file.size, job.file.type) : await put(job, from);
    if (job.gone) break;
    if (r.session) { job.session = r.session; from = 0; continue; }
    if (r.status === 200 || r.status === 201) return r.body;
    if (r.status === 308) {
      const stuck = from !== null && r.next <= from;
      if (r.next > safe) { safe = r.next; misses = 0; }
      from = r.next;
      job.sent = from;
      if (!stuck) continue;
    }
    const lost = !!job.session && (r.status === 404 || r.status === 410); // resté trop longtemps en plan : YouTube a tout oublié
    const astray = !!job.session && from !== null && (r.status === 416 || (r.status === 400 && !knownReason(r.body))); // pas le morceau attendu : on lui redemande où il en est
    if (!lost && !astray && r.status && r.status < 500 && ![308, 408, 429].includes(r.status)) throw refused(r);
    if (lost) { job.session = ''; job.sent = 0; safe = 0; }
    from = job.session ? null : 0;
    if (!(await job.file.slice(0, 1).arrayBuffer().then(() => true, () => false))) throw failure('Le fichier a été déplacé ou effacé pendant l’envoi. Choisis-le à nouveau.');
    misses += 1;
    if (misses > 8) throw failure('Le réseau coupe trop souvent. L’envoi reprendra là où il en était.', 'net');
    Object.assign(job, { state: 'net', left: null, marks: [] });
    tell();
    await hold(job, Math.min(30, 2 ** misses) * 1000);
    job.state = 'send';
    tell();
  }
  return null;
}

// Attend un peu. Sans réseau, attend son retour ; repart aussitôt si la personne revient sur le site.
const hold = (job, ms) => new Promise((resolve) => {
  const back = () => { if (!document.hidden) job.wake(); };
  const timer = setInterval(() => { if (navigator.onLine) job.wake(); }, ms);
  job.wake = () => {
    clearInterval(timer);
    window.removeEventListener('online', job.wake);
    document.removeEventListener('visibilitychange', back);
    job.wake = null;
    resolve();
  };
  window.addEventListener('online', job.wake);
  document.addEventListener('visibilitychange', back);
});

// Annonce la vidéo à YouTube, qui répond par l'adresse où envoyer le fichier
async function open({ title, text = '', privacy, kids = false }, size, type) {
  if (!signed()) throw failure('Google redemande ton accord pour continuer.', 'google');
  const r = await fetch(`${SEND}?uploadType=resumable&part=snippet,status`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${pass.value}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': type || 'application/octet-stream' },
    body: JSON.stringify({ snippet: { title, description: text, categoryId: '20' }, status: { privacyStatus: privacy, selfDeclaredMadeForKids: kids } }), // 20 : jeux vidéo
  }).catch(() => null);
  if (!r) return { status: 0 };
  if (r.ok) return { session: r.headers.get('Location') || '', status: r.headers.has('Location') ? 200 : 500 };
  return { status: r.status, body: await r.json().catch(() => null) };
}

const STILL = 90; // secondes sans que rien ne parte : la liaison est morte, même si le navigateur ne s'en est pas aperçu
const put = (job, from) => new Promise((resolve) => {
  const { size } = job.file;
  const end = Math.min(size, from + PART);
  const x = new XMLHttpRequest();
  const marks = (job.marks ||= []); // [heure, octets partis] des 15 dernières secondes, d'un morceau à l'autre
  let moved = Date.now();
  const dog = setInterval(() => { if (Date.now() - moved > STILL * 1000) x.abort(); }, 5000);
  x.open('PUT', job.session);
  if (signed()) x.setRequestHeader('Authorization', `Bearer ${pass.value}`); // l'adresse d'envoi suffit si l'heure est passée entre-temps
  if (from !== 0 || end < size) x.setRequestHeader('Content-Range', from === null ? `bytes */${size}` : `bytes ${from}-${end - 1}/${size}`);
  x.upload.onprogress = (e) => {
    if (from === null) return;
    moved = Date.now();
    job.sent = Math.min(size, from + e.loaded);
    marks.push([moved, job.sent]);
    while (marks.length > 2 && moved - marks[0][0] > 15000) marks.shift();
    const [[t, s]] = marks;
    job.left = moved - t > 1500 && job.sent > s ? ((size - job.sent) * (moved - t)) / (job.sent - s) / 1000 : null;
    tell();
  };
  x.onloadend = () => {
    clearInterval(dog);
    job.request = null;
    let body = null;
    try { body = JSON.parse(x.responseText); } catch { /* réponse vide, ou coupure */ }
    resolve({ status: x.status, body, next: x.status === 308 ? Number(/-(\d+)$/.exec(x.getResponseHeader('Range') || '')?.[1] ?? -1) + 1 : 0 });
  };
  job.request = x;
  x.send(from === null ? null : job.file.slice(from, end, job.file.type));
});

/* ---------- Essai du réglage ---------- */

// Fait tout le chemin jusqu'à la réponse de YouTube, sans jamais lui envoyer de vidéo : rien n'apparaît sur la chaîne
export async function check(client) {
  await signIn(client);
  const r = await open({ title: 'Essai EXODE', privacy: 'private' }, 1000000, 'video/mp4');
  if (!r.status) throw failure('Pas de réponse de YouTube. Vérifie ton réseau.');
  if (r.status !== 200) throw refused(r);
}

/* ---------- Fichier choisi ---------- */

// Durée en secondes, ou null si l'appareil ne sait pas lire ce fichier
export const lengthOf = (file) => new Promise((resolve) => {
  const v = document.createElement('video');
  const url = URL.createObjectURL(file);
  const end = (x) => { clearTimeout(timer); v.removeAttribute('src'); URL.revokeObjectURL(url); resolve(Number.isFinite(x) && x > 0 ? x : null); };
  const timer = setTimeout(() => end(null), 6000);
  v.preload = 'metadata';
  v.onloadedmetadata = () => end(v.duration);
  v.onerror = () => end(null);
  v.src = url;
});
export const isVideo = (file) => file.size > 0 && (file.type.startsWith('video/') || (!file.type && /\.(mp4|m4v|mov|mkv|webm|avi|3gp|ts|wmv|flv)$/i.test(file.name)));
