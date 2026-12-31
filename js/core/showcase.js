// Page visiteurs : tout ce qu'on peut lire sans compte passe par ici, et rien d'autre ne sort de l'espace privé.
// Jamais de stats, de score, de champions, de notes, de lieu, de code de partie ni de présences.
import { state, list, teams, players, staff, matches, can, subscribe } from './store.js';
import { result } from './stats.js';
import { videosOf } from './videos.js';
import { eventType, DEFAULT_MATCH_TYPES } from './constants.js';
import { backend } from './backend.js';

const KEEP = 30; // résultats gardés par équipe
const PAST = 6 * 36e5; // un rendez-vous commencé reste montré le temps d'être joué

// Réglages de l'admin : { on, about, links, photos }
export const visit = () => state.settings.visit || {};
export const versus = (type) => ['scrim', 'match'].includes(type);

export function showcase(now = Date.now()) {
  const v = visit();
  const club = state.club || {};
  const types = state.settings.matchTypes?.length ? state.settings.matchTypes : DEFAULT_MATCH_TYPES;
  const seen = (p) => !p.hide && !['inactive', 'trial'].includes(p.status);
  const all = [...teams().map((t) => t.id), '']; // '' : ce qui concerne tout le club
  return {
    club: { name: club.name || 'EXODE', logo: club.logo || '' },
    about: v.about || '',
    links: [club.youtube, ...(v.links || [])].filter(Boolean),
    teams: teams().map((t) => ({
      id: t.id, name: t.name || '', color: t.color || '', info: t.info || '',
      players: players(t.id).filter(seen).map((p) => ({ name: p.name, lane: p.lane || '', sub: p.status === 'sub', photo: (v.photos && p.photo) || '' })),
      staff: staff(t.id).filter(seen).map((p) => ({ name: p.name, job: p.job || 'Staff' })),
    })),
    results: all.flatMap((id) => matches().filter((m) => (m.teamId || '') === id && !m.hide && result(m)).sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1)).slice(0, KEEP).map((m) => ({
      id: m.id, team: id, at: m.at, r: result(m), opp: m.opp?.name || '', type: types.find((x) => x.id === m.type)?.label || 'Match', comp: m.comp || '',
      films: videosOf(m).filter((x) => x.show).map((x) => ({ url: x.url, name: x.name || '' })),
    }))),
    next: list('events', (e) => versus(e.type) && !e.hide && e.at > now - PAST).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(0, KEEP)
      .map((e) => ({ id: e.id, team: e.teamId || '', at: e.at, opp: e.opp || '', title: e.opp ? '' : e.title || '', type: eventType(e.type).label })),
  };
}

/* ---------- La tenir à jour ---------- */

// Chaque appareil du staff compare ce que lisent les visiteurs (state.shown) à ce que contient le club, et le remplace s'il y a une différence.

// Même contenu, quel que soit l'ordre des clés ; un rendez-vous passé ne vaut pas la peine d'une écriture
const text = (x) => (Array.isArray(x) ? `[${x.map(text)}]` : x && typeof x === 'object' ? `{${Object.keys(x).sort().map((k) => `${k}:${text(x[k])}`)}}` : JSON.stringify(x ?? null));
const alive = (p) => text({ ...p, next: (p?.next || []).filter((e) => e.at > Date.now() - PAST) });

let sent = '';
async function publish() {
  if (state.mode !== 'online' || state.phase !== 'app' || state.preview || !state.online || state.pending || state.shown === undefined || !backend().caughtUp()) return;
  const open = !!state.shown?.on;
  if (!visit().on) {
    if (open && can('club')) backend().writePage(null);
    return;
  }
  if (!['club', 'matches', 'calendar', 'people', 'teams'].some((p) => can(p))) return;
  const page = showcase();
  const what = text(page);
  // Un autre appareil peut encore avoir la version d'avant du site : chacun n'écrit qu'une fois la même chose, sinon ils se répondraient sans fin
  if (open && (what === sent || alive(state.shown.page) === alive(page))) return;
  if (await backend().writePage(page)) sent = what;
}

let timer = 0;
export const watchShowcase = () => subscribe(() => { timer ||= setTimeout(() => { timer = 0; publish(); }, 2500); });
