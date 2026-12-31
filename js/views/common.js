// Morceaux partagés entre plusieurs écrans.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, patch, teams, team, person, myPerson, matches, can, isAdmin } from '../core/store.js';
import { pref } from '../core/kv.js';
import { backend, rsvp as sendRsvp } from '../core/backend.js';
import { score, result, gamesOf, rowsOf, championTable } from '../core/stats.js';
import { videosOf } from '../core/videos.js';
import { RSVP, LANES, eventType, DEFAULT_MATCH_TYPES } from '../core/constants.js';
import * as f from '../core/format.js';
import { btn, chips, toast, champIcon, lane, empty, rulesSteps } from '../ui/kit.js';
import { link } from '../app.js';

// Choix de l'équipe active : il vaut pour toute l'app
export function teamBar() {
  const all = teams();
  if (all.length < 2) return null;
  return chips([{ id: '', label: 'Tout le club' }, ...all.map((t) => ({ id: t.id, label: t.name, color: t.color }))], state.team, (id) => {
    pref.set('team', id);
    patch({ team: id });
  }, { label: 'Équipe affichée' });
}

// Partie de l'app que les règles publiées dans Firebase ne connaissent pas encore
export function rulesNeeded(ic, what) {
  const again = (kind) => btn('Réessayer', { kind, onclick: () => backend().reopen() });
  if (!isAdmin()) return empty(ic, 'Pas encore prêt', 'Un admin doit d’abord mettre à jour la base de l’équipe.', again());
  return h('div.card.stack-l', h('div.stack', h('h3', 'Encore une étape'), h('p.muted', `Ta base ne connaît pas encore ${what}. C’est à faire une seule fois, de préférence sur un ordinateur.`)),
    rulesSteps(), h('p.muted', 'Attends une minute après la publication, puis réessaie.'), again('red'));
}

export const matchTypes = () => (state.settings.matchTypes?.length ? state.settings.matchTypes : DEFAULT_MATCH_TYPES);
export const typeLabel = (id) => matchTypes().find((t) => t.id === id)?.label || 'Match';

const WORD = { win: 'Victoire', loss: 'Défaite', draw: 'Nul' };
export const resultWord = (m) => WORD[result(m)] || 'À compléter';

// Les deux équipes d'un match, telles qu'on les écrit : nous et eux, ou les deux équipes d'un match observé
export const sideNames = (m) => (m.watch ? [m.opp0?.name || 'Équipe 1', m.opp?.name || 'Équipe 2'] : [state.club?.name || 'EXODE', m.opp?.name || 'Adversaire']);

// Match entre deux autres équipes. side : l'équipe dont on regarde la page (0 ou 1), pour dire si elle a gagné
const filmed = (m) => videosOf(m).length > 0 && icon('video', 17, 'Avec vidéo');
export function watchedRow(m, side = null) {
  const r = result(m);
  const { w, l } = score(m);
  const names = sideNames(m);
  const won = side === null ? null : (r === 'win') === (side === 0);
  return h('a.m-row', { href: link(`match/${m.id}`), class: r && r !== 'draw' && won !== null ? (won ? 'win' : 'loss') : r === 'draw' ? 'draw' : '' },
    h('i'),
    h('span.m-t', h('b', names.join(' – '), filmed(m)), h('small', [typeLabel(m.type), m.comp, f.day(m.at)].filter(Boolean).join(' · '))),
    h('span.m-s', h('strong', r ? `${w}–${l}` : '–'), h('small', !r ? 'À compléter' : r === 'draw' ? 'Nul' : side === null ? `Gagné par ${names[r === 'win' ? 0 : 1]}` : won ? 'Gagné' : 'Perdu')));
}

// comp : montrer nos champions (première partie), sur un grand écran
export function matchRow(m, { showTeam, comp } = {}) {
  const r = result(m);
  const { w, l } = score(m);
  const t = team(m.teamId);
  return h('a.m-row', { href: link(`match/${m.id}`), class: r },
    h('i'),
    h('span.m-t', h('b', m.opp?.name || 'Adversaire inconnu', filmed(m)),
      h('small', [typeLabel(m.type), m.comp, f.day(m.at), showTeam && t?.name].filter(Boolean).join(' · '))),
    comp && h('span.m-c.only-l', LANES.flatMap((x) => (m.games?.[0]?.p || []).filter((p) => p.lane === x.id && p.champ).slice(0, 1)).map((p) => champIcon(p.champ, 34))),
    h('span.m-s', h('strong', r ? `${w}–${l}` : '–'), h('small', resultWord(m))));
}

export function rsvpButtons(ev, { who, compact } = {}) {
  const pid = who || myPerson()?.id;
  if (!pid || (!who && !can('rsvp'))) return null;
  const mine = ev.rsvp?.[pid]?.s;
  return h('div.rsvp', { role: 'group', 'aria-label': 'Ma réponse' }, RSVP.map((o) => h('button', {
    class: [o.id, mine === o.id && 'on'], 'aria-pressed': String(mine === o.id),
    onclick: (e) => {
      e.preventDefault();
      sendRsvp(ev.id, pid, { s: o.id, at: Date.now() });
      if (!compact) toast(`Réponse enregistrée : ${o.label.toLowerCase()}`, { kind: 'good' });
    },
  }, icon(o.icon, 17), o.label)));
}

export const eventRow = (ev) => {
  const d = new Date(ev.at);
  const t = team(ev.teamId);
  const yes = Object.values(ev.rsvp || {}).filter((r) => r.s === 'yes').length;
  return h('a.row', { href: link(`evenement/${ev.id}`) },
    h('span.datebox', h('b', String(d.getDate())), h('small', d.toLocaleDateString('fr-FR', { month: 'short' }))),
    h('span.row-t', h('b', ev.title || eventType(ev.type).label),
      h('small', [f.time(ev.at), ev.title && eventType(ev.type).label, t?.name].filter(Boolean).join(' · '))),
    h('span.row-e', yes ? h('span.tag.good', icon('check', 14), String(yes)) : null, icon('right', 18)));
};

// who : écrire le nom du joueur, utile pour les records de tout le club
export const recordRows = (recs, { who } = {}) => h('div.rows', recs.map((r) => h('a.row', { href: link(`match/${r.row.m.id}`) },
  r.row.p ? champIcon(r.row.p.champ, 42) : h('span', { style: { width: '42px', display: 'grid', placeItems: 'center', color: 'var(--red-2)' } }, lane('mid', 22)),
  h('span.row-t', h('b', r.label), h('small', [who && r.row.p && personName(r.row.p.pid), `contre ${r.row.m.opp?.name || '?'}`, f.day(r.row.m.at)].filter(Boolean).join(' · '))),
  h('span.row-e', h('b.cond', { style: { fontSize: '21px', color: 'var(--ink)' } }, r.fmt === 'dur' ? f.duration(r.v) : f.byFormat[r.fmt](r.v))))));

export const personName = (id) => person(id)?.name || 'Ancien membre';

// Champions à proposer en premier pour un de nos joueurs : ceux joués en match, puis ceux de sa fiche
export function favourites(pid) {
  if (!pid) return [];
  const played = championTable(rowsOf(gamesOf(matches()), pid)).slice(0, 5).map((c) => c.id);
  const pool = (person(pid)?.pool || []).filter((c) => c.lv >= 2).map((c) => c.id);
  return [...new Set([...played, ...pool])].slice(0, 10);
}

export const safeUrl = (u) => {
  const t = String(u || '').trim();
  if (!t) return '';
  const full = /^https?:\/\//i.test(t) ? t.replace(/^http:/i, 'https:') : `https://${t}`;
  try { return new URL(full).href; } catch { return ''; }
};
