import { h } from '../core/dom.js';
import { state, matches, players, person } from '../core/store.js';
import {
  gamesOf, teamSummary, leaderboard, metricsFor, metric, rowsOf, championTable, allRows, enemyRows, banTable, duos, opponents, records, isNum,
} from '../core/stats.js';
import { laneOf } from '../core/constants.js';
import { champName } from '../core/champions.js';
import * as f from '../core/format.js';
import { section, chips, segment, empty, tile, avatar, champIcon, select, field, btn, split } from '../ui/kit.js';
import { barList, versus, lineChart, formStrip, table } from '../ui/charts.js';
import { link, go, ui } from '../app.js';
import { teamBar, matchTypes, personName, recordRows } from './common.js';
import { rivalTeamPath } from './rivals.js';

const show = (m, v) => f.byFormat[m.fmt](v);
const short = (m) => m.label.replace(' / partie', '').replace(' / minute', '/min');

/* ---------- Équipe ---------- */

function teamTab(games, ms) {
  const s = teamSummary(games);
  const curve = games.map((x, i) => {
    const w = games.slice(Math.max(0, i - 9), i + 1);
    return { v: w.filter((y) => y.g.win).length / w.length, label: f.tiny(x.m.at), sub: `contre ${x.m.opp?.name || '?'}` };
  }).slice(4);
  const sides = [{ label: 'Côté bleu', ...s.blue }, { label: 'Côté rouge', ...s.red }].filter((x) => x.n);
  const rate = (list) => h('div.rows', barList(list.map((x) => ({ label: x.label, sub: f.plural(x.n, 'partie'), v: x.v, text: f.pct(x.v) })), { max: 1 }));
  const opp = opponents(ms);
  return split([
    ['a', h('div.tiles.four', tile('Victoires', f.pct(s.wr), { sub: `${s.wins} V – ${s.losses} D` }), tile('Kills', f.dec(s.kills), { sub: `${f.dec(s.deaths)} encaissés` }),
      tile('Durée', f.duration(s.dur), { sub: 'en moyenne' }), isNum(s.goldDiff) && tile("Écart d'or", f.signed(s.goldDiff), { sub: 'en fin de partie', tone: s.goldDiff >= 0 ? 'good' : 'bad' }))],
    ['a', formStrip(games, 12)],
    ['a', curve.length > 2 && section('Taux de victoire', null, h('div.card', lineChart({ name: 'Taux de victoire', points: curve, fmt: f.pct, min: 0, max: 1, ref: { v: s.wr, label: 'Moyenne' } }), h('p.muted', { style: { marginTop: '10px' } }, 'Sur les 10 dernières parties à chaque point.')))],
    ['a', h('div.cols.stack-l',
      sides.length > 0 && section('Selon le côté', null, rate(sides)),
      s.lengths.length > 0 && section('Selon la durée', null, rate(s.lengths)))],
    ['a', s.firsts.length > 0 && section('Quand on prend l’avantage', null, h('div.card.flush', table([
      { label: 'Objectif', get: (x) => x.label },
      { label: 'Obtenu', num: true, get: (x) => f.pct(x.rate) },
      { label: 'Victoires ensuite', num: true, get: (x) => h('b', f.pct(x.wr.v)) },
    ], s.firsts)))],
    ['b', s.objectives.length > 0 && section('Objectifs par partie', null, h('div.card', versus(s.objectives.map((o) => ({ label: o.label, a: o.us.v, b: o.them.v, ta: f.dec(o.us.v), tb: f.dec(o.them.v) })), 'Nous', 'Adversaires')))],
    ['b', opp.length > 0 && section('Adversaires', h('a', { href: link('adversaires') }, 'Leurs joueurs'), h('div.card.flush', table([
      { label: 'Équipe', get: (x) => x.name },
      { label: 'Matchs', num: true, get: (x) => f.int(x.n) },
      { label: 'Bilan', num: true, get: (x) => h('b', `${x.win} V – ${x.loss} D${x.draw ? ` – ${x.draw} N` : ''}`) },
    ], opp.slice(0, 20), { onRow: (x) => go(rivalTeamPath(x.name)) })))],
  ]);
}

/* ---------- Joueurs ---------- */

function playersTab(games, st, refresh) {
  const list = metricsFor(state.settings);
  const cur = list.find((m) => m.k === st.metric) || list.find((m) => m.k === 'kda');
  const roster = players(state.team);
  const usable = list.filter((m) => leaderboard(games, roster, m.k, state.settings).length);
  const min = Math.max(1, Math.min(st.min, 20));
  const board = leaderboard(games, roster, cur.k, state.settings, min);
  const hidden = leaderboard(games, roster, cur.k, state.settings, 1).length - board.length;
  const rows = roster.map((p) => ({ p, rows: rowsOf(games, p.id) })).filter((x) => x.rows.length);
  const cols = usable.filter((m) => !['svp'].includes(m.k));
  const sorted = [...rows].map((x) => ({ ...x, v: cur.calc(x.rows).v })).sort((a, b) => (cur.low ? (a.v ?? 1e9) - (b.v ?? 1e9) : (b.v ?? -1e9) - (a.v ?? -1e9)));
  return [
    chips(usable.map((m) => ({ id: m.k, label: short(m) })), cur.k, (k) => { st.metric = k; refresh(); }, { label: 'Stat du classement' }),
    split([['b', section(cur.label, h('div', { style: { width: '150px' } }, select([1, 3, 5, 10].map((n) => ({ id: n, label: n === 1 ? 'Tous' : `${n} parties min.` })), min, (v) => { st.min = Number(v); refresh(); }, { 'aria-label': 'Nombre minimum de parties', style: { minHeight: '38px', padding: '6px 32px 6px 12px', fontSize: '14px' } })),
      board.length ? h('div.rows', barList(board.map((x, i) => ({
        lead: avatar(x.person, 40), label: x.person.name, sub: `${x.person.lane ? `${laneOf(x.person.lane).label} · ` : ''}${f.plural(x.games, 'partie')}`, v: x.v, text: show(cur, x.v), href: link(`fiche/${x.person.id}`), strong: i === 0,
      })), cur.fmt === 'pct' && cur.k !== 'gshare' && cur.k !== 'dshare' ? { max: 1 } : {})) : h('p.muted', 'Pas assez de parties.'),
      cur.low && h('p.muted', 'Ici, moins il y en a, mieux c’est.'),
      hidden > 0 && h('p.muted', `${f.plural(hidden, 'joueur')} sous le minimum de parties.`))],
    ['a', rows.length > 0 && section('Tableau complet', null, h('div.card.flush', table([
      { label: 'Joueur', get: (x) => x.p.name },
      { label: 'Parties', num: true, get: (x) => f.int(x.rows.length) },
      ...cols.map((m) => ({ label: short(m), title: m.label, num: true, on: m.k === cur.k, onclick: () => { st.metric = m.k; refresh(); }, get: (x) => show(m, m.calc(x.rows).v) })),
    ], sorted, { onRow: (x) => go(`fiche/${x.p.id}`) })), h('p.muted', 'Choisis un titre de colonne pour trier, un joueur pour ouvrir sa fiche.'))]], { flip: true }),
  ];
}

/* ---------- Champions ---------- */

function champsTab(games, st, refresh) {
  const enemy = st.side === 'them';
  const rows = enemy ? enemyRows(games) : allRows(games);
  const tableRows = championTable(rows);
  const bans = banTable(games, enemy ? 'bansThem' : 'bansUs');
  const shown = tableRows.slice(0, st.all ? 200 : 15);
  return [
    segment([{ id: 'us', label: 'Nos champions' }, { id: 'them', label: 'Ceux d’en face' }], st.side, (v) => { st.side = v; refresh(); }, 'Équipe'),
    split([['a', tableRows.length ? section(enemy ? 'Les plus rencontrés' : 'Les plus joués', null,
      h('div.rows', barList(shown.map((c) => ({
        lead: champIcon(c.id, 40), label: champName(c.id), sub: `${f.plural(c.games, 'partie')}${enemy ? '' : ` · KDA ${f.dec(c.kda, 1)}`}`, v: c.wr, text: f.pct(c.wr),
      })), { max: 1 })),
      h('p.muted', enemy ? 'Le pourcentage est leur taux de victoire contre nous.' : 'Le pourcentage est notre taux de victoire avec ce champion.'),
      tableRows.length > shown.length && btn(`Voir les ${tableRows.length}`, { block: true, onclick: () => { st.all = true; refresh(); } }))
      : empty('star', 'Aucun champion', 'Les champions apparaissent quand ils sont renseignés dans les matchs.')],
    ['b', bans.length > 0 && section(enemy ? 'Ce qu’on nous bannit' : 'Ce qu’on bannit', null, h('div.rows', barList(bans.slice(0, 12).map((b) => ({ lead: champIcon(b.id, 40), label: champName(b.id), sub: `${b.n} fois`, v: b.rate, text: f.pct(b.rate) })), { max: 1 })))]]),
  ];
}

/* ---------- Comparer ---------- */

function compareTab(games, st, refresh) {
  const roster = players().filter((p) => rowsOf(games, p.id).length);
  if (roster.length < 2) return empty('users', 'Pas encore possible', 'Il faut au moins deux joueurs avec des parties enregistrées.');
  if (!roster.some((p) => p.id === st.a)) st.a = (players(state.team).find((p) => roster.includes(p)) || roster[0]).id;
  if (!roster.some((p) => p.id === st.b) || st.a === st.b) st.b = (roster.find((p) => p.id !== st.a && p.lane === person(st.a).lane) || roster.find((p) => p.id !== st.a)).id;
  const opts = (not) => roster.filter((p) => p.id !== not).map((p) => ({ id: p.id, label: p.name }));
  const [ra, rb] = [st.a, st.b].map((id) => rowsOf(games, id));
  const rows = metricsFor(state.settings).map((m) => ({ m, a: m.calc(ra).v, b: m.calc(rb).v })).filter((r) => isNum(r.a) && isNum(r.b))
    .map((r) => ({ label: r.m.label, a: r.a, b: r.b, ta: show(r.m, r.a), tb: show(r.m, r.b), low: r.m.low }));
  return [
    h('div.fields', field('Joueur 1', select(opts(st.b), st.a, (v) => { st.a = v; refresh(); }), { half: true }), field('Joueur 2', select(opts(st.a), st.b, (v) => { st.b = v; refresh(); }), { half: true })),
    h('div.spread.muted', h('span', f.plural(ra.length, 'partie')), h('span', f.plural(rb.length, 'partie'))),
    h('div.card', versus(rows, personName(st.a), personName(st.b))),
    h('p.muted', 'Le meilleur chiffre de chaque ligne est en gras.'),
  ];
}

/* ---------- Records ---------- */

function recordsTab(games) {
  const recs = records(games, state.settings);
  const pairs = duos(games, 3);
  return split([
    ['a', recs.length ? section('Records du club', null, recordRows(recs, { who: true })) : empty('trophy', 'Aucun record', 'Ils apparaîtront avec les premiers matchs.')],
    ['b', pairs.length > 0 && section('Meilleurs duos', null, h('div.rows', barList(pairs.slice(0, 10).map((d, i) => ({ label: `${personName(d.a)} et ${personName(d.b)}`, sub: f.plural(d.games, 'partie'), v: d.wr, text: f.pct(d.wr), strong: i === 0 })), { max: 1 })), h('p.muted', 'Taux de victoire quand ils jouent ensemble, dès 3 parties.'))],
  ]);
}

const TABS = [{ id: 'team', label: 'Équipe' }, { id: 'players', label: 'Joueurs' }, { id: 'champs', label: 'Champions' }, { id: 'compare', label: 'Comparer' }, { id: 'records', label: 'Records' }];

export function Stats(_, { refresh }) {
  const st = ui('stats', { tab: 'team', days: 0, type: '', metric: 'kda', min: 1, side: 'us', all: false, a: '', b: '' });
  const ms = matches(state.team).filter((m) => (!st.type || m.type === st.type) && (!st.days || m.at >= Date.now() - st.days * 864e5));
  const games = gamesOf(ms);
  const any = gamesOf(matches()).length > 0;
  const types = matchTypes().filter((t) => matches().some((m) => m.type === t.id));
  if (st.type && !types.some((t) => t.id === st.type)) st.type = '';
  const tabs = { team: () => teamTab(games, ms), players: () => playersTab(games, st, refresh), champs: () => champsTab(games, st, refresh), compare: () => compareTab(games, st, refresh), records: () => recordsTab(games) };
  return {
    title: 'Stats', wide: st.tab !== 'compare',
    body: any ? [
      chips(TABS, st.tab, (v) => { st.tab = v; refresh(); }, { label: 'Rubrique' }),
      teamBar(),
      h('div.fields',
        field('Période', select([{ id: 0, label: 'Depuis le début' }, { id: 7, label: '7 jours' }, { id: 30, label: '30 jours' }, { id: 90, label: '3 mois' }], st.days, (v) => { st.days = Number(v); refresh(); }), { half: true }),
        field('Matchs', select([{ id: '', label: 'Tous les types' }, ...types], st.type, (v) => { st.type = v; refresh(); }), { half: true })),
      games.length ? tabs[st.tab]() : empty('filter', 'Aucune partie', 'Essaie une autre période, un autre type de match ou une autre équipe.'),
    ] : empty('stats', 'Pas encore de stats', 'Elles se calculent toutes seules dès le premier match enregistré.', btn('Voir les matchs', { onclick: () => go('matchs') })),
  };
}
