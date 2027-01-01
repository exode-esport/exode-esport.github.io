import { state, patch, subscribe, list, team, teams, person } from './core/store.js';
import { onBackendError, onlineConfig, useOnline, useLocal, backend } from './core/backend.js';
import * as local from './core/backend-local.js';
import { pref, kvGet, kvDel } from './core/kv.js';
import { phone } from './core/device.js';
import { setRoutes, startRouter } from './app.js';
import { toast, ask } from './ui/kit.js';
import { gate } from './views/gate.js';
import { Home } from './views/home.js';
import { Teams, Team } from './views/teams.js';
import { Person } from './views/person.js';
import { Matches, Match } from './views/matches.js';
import { MatchEdit } from './views/match-edit.js';
import { Videos } from './views/videos.js';
import { YouTube, uploadBar } from './views/upload.js';
import { Stats } from './views/stats.js';
import { Calendar, EventView } from './views/calendar.js';
import { Slots } from './views/slots.js';
import { Drafts } from './views/drafts.js';
import { Draft } from './views/draft.js';
import { Notes } from './views/notes.js';
import { News } from './views/news.js';
import { More, Admin, sideMenu } from './views/more.js';
import { Me } from './views/me.js';
import { Voice, voiceBar, voiceBack } from './views/voice.js';
import { Chat } from './views/chat.js';
import { Rivals, Rival, RivalTeam } from './views/rivals.js';
import { Club, Members, Rights, TrackedStats, Lists, Backup, importData, countText } from './views/admin.js';
import { Settings } from './views/settings.js';
import { Rules } from './views/rules.js';
import { Visitors } from './views/visitors.js';
import { watchShowcase } from './core/showcase.js';
import { watchImages } from './views/capture.js';
import { voice } from './core/voice.js';
import { loadGame } from './core/game-data.js';
import { uploads, dropAll } from './core/youtube.js';

setRoutes([
  ['accueil', Home, 'accueil'],
  ['equipes', Teams, 'equipes'],
  ['equipe/:id', Team, 'equipes'],
  ['fiche/:id', Person, 'equipes'],
  ['matchs', Matches, 'matchs'],
  ['match/nouveau', MatchEdit, 'matchs'],
  ['match/:id', Match, 'matchs'],
  ['match/:id/modifier', MatchEdit, 'matchs'],
  ['videos', Videos, 'videos'],
  ['video/:id/:film', Match, 'videos'],
  ['stats', Stats, 'stats'],
  ['moi', Me, 'moi'],
  ['plus', More, 'plus'],
  ['vocal', Voice, 'plus'],
  ['discussion', Chat, 'plus'],
  ['discussion/:room', Chat, 'plus'],
  ['calendrier', Calendar, 'plus'],
  ['creneaux', Slots, 'plus'],
  ['evenement/:id', EventView, 'plus'],
  ['draft', Draft, 'plus'],
  ['draft/:etat', Draft, 'plus'],
  ['drafts', Drafts, 'plus'],
  ['suivi', Notes, 'plus'],
  ['annonces', News, 'plus'],
  ['adversaires', Rivals, 'plus'],
  ['adversaire/:id', Rival, 'plus'],
  ['equipe-adverse/:id', RivalTeam, 'plus'],
  ['admin', Admin, 'plus'],
  ['admin/club', Club, 'plus'],
  ['admin/visiteurs', Visitors, 'plus'],
  ['admin/youtube', YouTube, 'plus'],
  ['admin/membres', Members, 'plus'],
  ['admin/droits', Rights, 'plus'],
  ['admin/stats', TrackedStats, 'plus'],
  ['admin/listes', Lists, 'plus'],
  ['admin/sauvegarde', Backup, 'plus'],
  ['admin/regles', Rules, 'plus'],
  ['reglages', Settings, 'plus'],
], gate, [voiceBar, uploadBar], sideMenu);

onBackendError((e, what) => {
  console.error(what || '', e);
  toast(what || backend().explain?.(e) || 'Une erreur est survenue', { kind: 'bad' });
});

window.addEventListener('online', () => patch({ online: true }));
window.addEventListener('offline', () => patch({ online: false }));

// Clavier ouvert : la barre du bas s'efface, elle prendrait la place du texte
const root = document.documentElement;
const view = window.visualViewport;
let tall = 0;
let across = 0;
function keyboard() {
  const wide = Math.round(view.width * view.scale);
  const high = view.height * view.scale;
  if (wide !== across) { across = wide; tall = 0; } // téléphone tourné
  tall = Math.max(tall, high);
  const open = phone && high < tall * 0.8 && !!document.activeElement?.matches('input, textarea, select');
  if (open === root.classList.contains('kb')) return;
  root.classList.toggle('kb', open);
  // Le champ touché peut se retrouver sous le clavier qui vient de s'ouvrir
  if (open) requestAnimationFrame(() => document.activeElement?.scrollIntoView?.({ block: 'nearest' }));
}
if (view) { view.addEventListener('resize', keyboard); keyboard(); }

/* ---------- À l'entrée dans l'app ---------- */

let entered = false;
async function enter() {
  voiceBack();
  pref.set('invite', null);
  if (state.mode === 'online' && state.member.role === 'admin') {
    const waiting = await kvGet('toImport').catch(() => null);
    if (waiting) {
      const yes = await ask({ title: 'Envoyer tes données en ligne ?', text: `Cet appareil contient ${countText(waiting)}. Les ajouter au club en ligne ?`, ok: 'Envoyer', cancel: 'Non merci' });
      if (yes) { await importData(waiting); toast('Données envoyées au club', { kind: 'good' }); }
      await kvDel('toImport');
    }
  }
}

// Les équipes d'un joueur suivent sa fiche : c'est ce qui décide des notes et des rendez-vous qu'il voit
const aligned = new Set();
function alignTeams() {
  if (state.mode !== 'online' || state.member?.role !== 'admin') return;
  for (const m of list('members', (x) => x.role === 'player')) {
    const p = person(m.personId);
    if (!p) continue;
    const want = [...(p.teamIds || [])].sort();
    const key = `${m.id}:${want}`;
    if (want.join() === [...(m.teamIds || [])].sort().join() || aligned.has(key)) continue;
    aligned.add(key); // une seule tentative par valeur, pour ne jamais boucler
    backend().saveMember(m.id, { teamIds: want, coachOf: (m.coachOf || []).filter((t) => want.includes(t)) });
  }
}

subscribe(() => {
  if (state.phase !== 'app') { entered = false; return; }
  if (state.team && teams().length && !team(state.team)) { pref.set('team', ''); patch({ team: '' }); return; }
  if (!entered) { entered = true; enter(); }
  alignTeams();
});

// Cet appareil est celui d'un membre : la prochaine fois, le site s'ouvre droit sur son espace (voir boot.js)
let inside = null;
subscribe(() => {
  const now = !!state.user || state.mode === 'local';
  if (state.phase !== 'boot' && now !== inside) { inside = now; pref.set('member', now); }
});

// Plus personne de connecté : ce compte ne laisse rien derrière lui
subscribe(() => { if (state.phase === 'auth' && pref.get('chatSeen')) pref.set('chatSeen', null); });
subscribe(() => { if (!['boot', 'app'].includes(state.phase) && uploads().length) dropAll(); });

/* ---------- Nouvelle version du site ---------- */

// sw.js garde tout le site dans l'appareil : il s'ouvre sans réseau, et toujours dans une version entière
const worker = navigator.serviceWorker;
const inUse = () => voice() || uploads().length > 0; // recharger la page couperait le vocal ou l'envoi d'une vidéo
if (worker) {
  let had = !!worker.controller; // faux à la toute première visite : la page vient du réseau, la recharger ne sert à rien
  let fresh = true; // la page vient de s'ouvrir : on peut encore changer de version sans gêner
  setTimeout(() => { fresh = false; }, 4000);
  worker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    const use = () => reg.waiting?.postMessage('maintenant');
    const ready = () => {
      if (!reg.waiting || !worker.controller) return;
      if (fresh && !inUse()) use(); else toast('Nouvelle version d’EXODE', { action: { label: 'Mettre à jour', run: () => { had = true; use(); } }, ms: 20000 });
    };
    ready();
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') ready(); }); });
    let last = Date.now();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 36e5) { last = Date.now(); reg.update().catch(() => {}); } });
  }).catch((e) => console.warn('Site non gardé dans l’appareil', e));
  worker.addEventListener('controllerchange', () => { if (had && !inUse()) location.reload(); });
}

/* ---------- Démarrage ---------- */

const invited = /^#\/invitation\/([a-z0-9-]{8,9})$/i.exec(location.hash)?.[1];
if (invited) {
  pref.set('invite', invited.toUpperCase());
  history.replaceState(null, '', `${location.pathname}#/accueil`);
}

patch({ team: pref.get('team', '') });
startRouter();
loadGame().catch((e) => console.warn(e));
watchImages();
watchShowcase();

(async () => {
  await local.dropSample().catch((e) => console.error(e));
  const mode = pref.get('mode');
  if (mode === 'local' && await local.exists().catch(() => false)) await useLocal();
  else if (onlineConfig()) await useOnline();
  else patch({ phase: 'welcome' });
})().catch((e) => {
  console.error(e);
  patch({ phase: 'welcome' });
  toast('Démarrage incomplet. Recharge la page.', { kind: 'bad' });
});
