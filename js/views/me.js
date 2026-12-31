// Onglet « Moi » : mes stats, ce que disent mes coachs, mes objectifs, mes rendez-vous.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, list, get, matches, myPerson, can, canEditPerson, isAdmin, rolesOf } from '../core/store.js';
import { gamesOf, rowsOf, measure, gradeSummary, strengths, presence } from '../core/stats.js';
import * as f from '../core/format.js';
import { section, btn, iconBtn, chips, empty, tile, tag, row, split } from '../ui/kit.js';
import { formStrip } from '../ui/charts.js';
import { link, go, ui, unreadNotes } from '../app.js';
import { eventRow, typeLabel, resultWord } from './common.js';
import { identity, statsTab, champsTab, gamesTab, wrstatsUrl } from './person.js';
import { noteCard, noteSheet } from './notes.js';
import { personSheet, freeFiles, linkAccount, newFile } from './person-edit.js';
import { soloCard } from './solo.js';
import { pastSection } from './past.js';
import { upcoming } from './home.js';

const memory = () => ui('moi', { tab: 'sum', days: 0, type: '', metric: 'kda', show: 10 });

// Ouvre l'onglet sur une rubrique précise
export function openMe(tab = 'sum') {
  memory().tab = tab;
  go('moi');
}

const inMyTeams = (me, teamId) => !teamId || (me.teamIds || []).includes(teamId);
const newest = (a, b) => b.createdAt - a.createdAt;
const cards = (notes) => notes.map((n) => noteCard(n, { inPerson: true }));

function notesFor(me) {
  const mine = list('notes', (n) => n.personId === me.id).sort(newest);
  const words = mine.filter((n) => n.kind !== 'goal');
  return { fresh: words.filter((n) => !n.seenAt), read: words.filter((n) => n.seenAt), goals: mine.filter((n) => n.kind === 'goal' && !n.done), done: mine.filter((n) => n.kind === 'goal' && n.done) };
}

const solo = (me) => soloCard(me, get('solo', me.id), wrstatsUrl(me.riotId, state.settings.region));

/* ---------- Résumé ---------- */

// L'écart avec l'adversaire direct : la flèche dit le sens, la couleur dit si c'est bien
const gapRow = ({ m, a, b, gain }) => {
  const up = a > b;
  const tone = gain > 0 ? 'good' : 'bad';
  return row({
    lead: h('span', { style: { color: gain > 0 ? 'var(--win)' : 'var(--loss)' } }, icon(up ? 'up' : 'down')), title: m.label,
    sub: `Toi ${f.byFormat[m.fmt](a)} · en face ${f.byFormat[m.fmt](b)}`, end: tag(`${up ? '+' : '−'}${Math.round(Math.abs((a - b) / b) * 100)} %`, tone),
  });
};

function meetings(me) {
  const next = upcoming().filter((e) => inMyTeams(me, e.teamId)).slice(0, 3);
  const past = presence(list('events'), me);
  if (!next.length && !past.n) return null;
  return section('Tes rendez-vous', h('a', { href: link('calendrier') }, 'Calendrier'),
    next.length > 0 && h('div.rows', next.map(eventRow)),
    past.n > 0 && h('p.muted', `Jusqu’ici : présent ${past.yes} fois sur ${past.n}${past.none ? `, ${past.none} sans réponse` : ''}.`));
}

function summary(me, rows) {
  const { fresh, read, goals } = notesFor(me);
  const value = (k) => measure(rows, k, state.settings).v;
  const wins = rows.filter((r) => r.g.win).length;
  const grades = gradeSummary(rows);
  const s = strengths(rows, state.settings);
  const versusWhom = h('p.muted', `Comparé au joueur d’en face à la même voie, sur ${f.plural(s.n, 'partie')}.`);
  const more = h('button', { onclick: () => openMe('coach') }, 'Tout voir');
  const past = pastSection(me, true);
  return [
    fresh.length > 0 ? section('Nouveau de tes coachs', more, cards(fresh.slice(0, 3))) : read.length > 0 && section('Dernier mot de tes coachs', more, cards(read.slice(0, 1))),
    goals.length > 0 && section(goals.length > 1 ? 'Tes objectifs' : 'Ton objectif', fresh.length || read.length ? null : more, cards(goals.slice(0, 3))),
    rows.length > 0 ? section('Tes stats', h('button', { onclick: () => openMe('stats') }, 'Tout voir'),
      h('div.tiles',
        tile('KDA', f.dec(value('kda'), 2), { sub: `${f.dec(value('k'))} / ${f.dec(value('d'))} / ${f.dec(value('a'))}` }),
        tile('Victoires', f.pct(value('wr')), { sub: `${wins} V – ${rows.length - wins} D` }),
        tile('Participation', f.pct(value('kp')), { sub: 'aux kills' }),
        grades && tile('Note moyenne', grades.avg, { sub: f.plural(grades.n, 'note') })),
      formStrip(rows, 12)) : !past && empty('stats', 'Pas encore de stats', 'Elles apparaîtront dès qu’un match où tu as joué sera enregistré.', linkBtn()),
    s.good.length > 0 && section('Tes points forts', null, h('div.rows', s.good.map(gapRow)), !s.bad.length && versusWhom),
    s.bad.length > 0 && section('À travailler', null, h('div.rows', s.bad.map(gapRow)), versusWhom),
    past,
    solo(me),
  ];
}

/* ---------- Ce que disent les coachs ---------- */

const matchNote = (m) => h('article.card.stack', { style: { gap: '9px' } },
  h('div.spread', { style: { alignItems: 'flex-start' } },
    h('span', { style: { color: 'var(--red-2)' } }, icon('swords')),
    h('div.grow', h('h3', { style: { fontSize: '16.5px', overflowWrap: 'anywhere' } }, `Contre ${m.opp?.name || 'un adversaire inconnu'}`),
      h('small', [typeLabel(m.type), resultWord(m), f.day(m.at)].join(' · '))),
    h('a.link', { href: link(`match/${m.id}`) }, 'Le match')),
  h('p.prose', m.notes));

// Ce qui a été écrit pour moi, ou null s'il n'y a rien
function words(me, rows, st, refresh) {
  const { fresh, read, goals, done } = notesFor(me);
  const team = list('notes', (n) => !n.personId && inMyTeams(me, n.teamId)).sort(newest);
  const played = [...new Set(rows.map((r) => r.m))].filter((m) => m.notes).reverse();
  if (!fresh.length && !read.length && !goals.length && !done.length && !team.length && !played.length) return null;
  return [
    fresh.length > 0 && section('Nouveau', null, cards(fresh)),
    goals.length > 0 && section(goals.length > 1 ? 'Tes objectifs' : 'Ton objectif', null, cards(goals)),
    read.length > 0 && section('Pour toi', null, cards(read.slice(0, st.show))),
    team.length > 0 && section('Pour l’équipe', null, cards(team.slice(0, st.show))),
    played.length > 0 && section('Après tes matchs', null, played.slice(0, st.show).map(matchNote)),
    done.length > 0 && section('Objectifs atteints', null, cards(done.slice(0, st.show))),
    [read, team, played, done].some((l) => l.length > st.show) && btn('Voir plus', { block: true, onclick: () => { st.show += 20; refresh(); } }),
  ];
}

const coachTab = (...a) => words(...a) || empty('note', 'Rien pour le moment', 'Les retours de tes coachs, tes objectifs et leurs notes après les matchs apparaîtront ici.');

/* ---------- Compte sans fiche de joueur ---------- */

const linkBtn = (kind) => isAdmin() && freeFiles().length > 0 && btn('J’ai déjà une fiche de joueur', { icon: 'link', kind, onclick: () => linkAccount() });

function playToo(me) {
  if (!can('people', me.teamIds?.length ? me.teamIds : '')) return null;
  return h('div.card.stack', h('div', h('h3', 'Tu joues aussi ?'), h('p.muted', 'Ta fiche est celle d’un membre du staff. Ajoute l’équipe où tu joues pour avoir tes stats ici. Tu restes coach des autres.')),
    h('div.btns', btn('Je suis aussi joueur', { kind: 'red', icon: 'swords', onclick: () => personSheet({ ...me, kind: 'player', plays: me.teamIds || [], coaches: rolesOf(me).coaches }) }), linkBtn()));
}

function staffView(me, rows, st, refresh) {
  const wrote = can('notes') ? list('notes', (n) => n.createdBy === state.user?.uid && n.personId !== me.id).sort(newest) : [];
  return [
    playToo(me),
    can('notes') && h('div.btns', btn('Écrire un retour', { icon: 'note', onclick: () => noteSheet(null, { kind: 'note' }) }), btn('Fixer un objectif', { icon: 'target', onclick: () => noteSheet(null, { kind: 'goal' }) })),
    meetings(me),
    wrote.length > 0 && section('Tes derniers retours', h('a', { href: link('suivi') }, 'Tout voir'), wrote.slice(0, 5).map((n) => noteCard(n))),
    words(me, rows, st, refresh),
    pastSection(me, true),
  ];
}

/* ---------- L'onglet ---------- */

export function Me(_, { refresh }) {
  const me = myPerson();
  const st = memory();
  if (!me) {
    const boss = isAdmin();
    return {
      title: 'Moi',
      body: empty('user', 'Ton compte n’a pas de fiche', boss ? 'Il en faut une de joueur pour voir tes stats ici.' : 'Demande à un admin de te relier à ta fiche : tes stats apparaîtront ici.',
        boss && h('div.stack', linkBtn('red'), btn('Créer ma fiche', { icon: 'plus', kind: freeFiles().length ? '' : 'red', onclick: newFile }))),
    };
  }
  const rows = rowsOf(gamesOf(matches()), me.id);
  const isPlayer = me.kind === 'player';
  const unread = unreadNotes();
  const tabs = [{ id: 'sum', label: 'Résumé' }, { id: 'stats', label: 'Stats' }, { id: 'coach', label: 'Coachs', count: unread || null }, { id: 'champs', label: 'Champions' }, { id: 'games', label: 'Matchs' }];
  const show = {
    sum: () => summary(me, rows), stats: () => [solo(me), statsTab(me, st, refresh, true)], coach: () => coachTab(me, rows, st, refresh), champs: () => champsTab(me), games: () => gamesTab(me, true),
  };
  return {
    title: 'Moi', wide: true,
    actions: canEditPerson(me) && iconBtn('edit', 'Modifier ma fiche', () => personSheet(me)),
    body: split([
      ['b', identity(me)],
      ['a', isPlayer && chips(tabs, st.tab, (v) => { st.tab = v; refresh(); }, { label: 'Rubrique' })],
      ['a', isPlayer ? show[st.tab]() : staffView(me, rows, st, refresh)],
      ['b', isPlayer && st.tab === 'sum' && meetings(me)],
    ], { flip: true }),
  };
}
