// Adversaires : chercher un joueur d'en face, voir ses chiffres contre nous, préparer les bans.
import { h, mount } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, list, matches, watched, can, isMe } from '../core/store.js';
import { save, remove } from '../core/backend.js';
import { rivalIndex, rivalKey, findRival, rivalChampions, searchRivals, lookalikes, clubMates } from '../core/rivals.js';
import { gamesOf, foeRows, measure, metricsFor, gradeSummary, championTable, banTable, matchSummary, teamSummary, opponents, result, isNum } from '../core/stats.js';
import { LANES, RANKS, laneOf } from '../core/constants.js';
import { champName } from '../core/champions.js';
import * as f from '../core/format.js';
import * as web from '../core/web.js';
import {
  section, btn, iconBtn, chips, segment, field, input, withHints, area, select, row, tile, tag, lane, avatar, empty, champIcon, pickChampion, pickFrom, sheet, menu, ask, toast, copyText, split,
} from '../ui/kit.js';
import { barList, formStrip, table } from '../ui/charts.js';
import { link, go, ui, back } from '../app.js';
import { teamBar, matchRow, watchedRow, sideNames, typeLabel } from './common.js';
import { RIOT_ID } from './person-edit.js';
import { wrstatsUrl } from './person.js';
import { newMatch } from './match-edit.js';
import { memberAction } from './past.js';

export const everyone = () => rivalIndex(matches(), list('rivals'), watched());
const matesAmong = (index) => clubMates(index, list('people')); // adversaires qui ont maintenant leur fiche chez nous

// Équipes adverses : notre bilan contre elles (n matchs), et les matchs observés où elles jouaient sans nous (seen)
function clubsOf(ours, seen) {
  const map = new Map(opponents(ours).map((t) => [t.key, { ...t, seen: 0 }]));
  for (const m of seen) {
    for (const name of [m.opp0?.name, m.opp?.name]) {
      const key = f.nameKey(name);
      if (!key) continue;
      const cur = map.get(key) || { key, name: name.trim(), win: 0, loss: 0, draw: 0, n: 0, last: 0, seen: 0 };
      cur.seen += 1;
      cur.last = Math.max(cur.last, m.at || 0);
      map.set(key, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.n - a.n || b.seen - a.seen || b.last - a.last);
}
export const rivalPath = (name) => `adversaire/${rivalKey(name)}`;
export const rivalTeamPath = (name) => `equipe-adverse/${f.nameKey(name)}`;
// Champions à proposer en premier quand on remplit la ligne d'un adversaire
export const suggestFor = (name) => rivalChampions(findRival(everyone(), name)).slice(0, 10);

const kdaText = (p) => [p.k, p.d, p.a].map((v) => (isNum(v) ? v : '–')).join(' / ');
const record = (w, l, d = 0) => `${w} V – ${l} D${d ? ` – ${d} N` : ''}`;
const bigger = { style: { color: 'var(--ink)', fontSize: '17px', minWidth: '36px', textAlign: 'right' } };

const inClub = (p) => (p.status === 'inactive' ? 'Ancien membre' : `Au club${isMe(p.id) ? ', c’est toi' : ''}`);

/* ---------- Lignes ---------- */

function rivalRow(r, mates, inTeam) {
  const kda = measure(r.rows, 'kda').v;
  const mate = mates.get(r.key);
  return row({
    lead: avatar(r, 40), title: r.name, href: link(`adversaire/${r.key}`),
    sub: [mate && inClub(mate), r.rows.length ? f.plural(r.rows.length, 'partie') : 'Pas encore de partie', !inTeam && r.team].filter(Boolean).join(' · '),
    end: [r.card?.note && !isMe(mate?.id) && icon('note', 18), rivalChampions(r).slice(0, 2).map((c) => champIcon(c, 28)), isNum(kda) && h('b.cond', bigger, f.dec(kda, 1)), icon('right', 18)],
  });
}

export function rivalTeamRow(name) {
  const key = f.nameKey(name);
  const t = clubsOf(matches(), watched()).find((x) => x.key === key);
  return t ? row({ lead: h('span', { style: { color: 'var(--red-2)' } }, icon('eye', 23)), title: `Ce qu’on sait de ${t.name}`, sub: t.n ? `Bilan : ${record(t.win, t.loss, t.draw)}` : f.plural(t.seen, 'match observé', 'matchs observés'), href: link(rivalTeamPath(name)), end: icon('right', 18) }) : null;
}

const teamRow = (t) => row({ lead: avatar(t, 40), title: t.name, sub: [t.n > 0 && f.plural(t.n, 'match', 'matchs'), t.seen > 0 && f.plural(t.seen, 'observé'), `dernier : ${f.day(t.last).toLowerCase()}`].filter(Boolean).join(' · '), href: link(rivalTeamPath(t.name)), end: [t.n > 0 && h('b.cond', bigger, record(t.win, t.loss, t.draw)), icon('right', 18)] });

/* ---------- Recherche ---------- */

const SORTS = [{ id: 'games', label: 'Les plus croisés' }, { id: 'last', label: 'Les plus récents' }, { id: 'kda', label: 'Meilleur KDA' }];

export function Rivals(_, { refresh }) {
  const st = ui('rivals', { tab: 'players', sort: 'games', q: '', show: 40 });
  const write = can('matches');
  const seen = watched();
  const here = rivalIndex(matches(state.team), list('rivals'), seen);
  const clubs = clubsOf(matches(state.team), seen);
  const mates = matesAmong(here);
  const watch = () => newMatch({ watch: true, at: Date.now() });
  const box = h('div.stack-l');

  function browse() {
    if (!here.length && !clubs.length && !seen.length) {
      return empty('eye', 'Aucun adversaire pour l’instant', 'Ajoute un match avec une capture : les cinq joueurs d’en face arrivent ici tout seuls. Ça marche aussi avec un match entre deux autres équipes.',
        write && h('div.btns', btn('Observer un match', { icon: 'eye', onclick: watch }), btn('Créer une fiche', { icon: 'plus', onclick: () => rivalSheet() })));
    }
    const by = {
      games: (a, b) => b.rows.length - a.rows.length || b.last - a.last,
      last: (a, b) => b.last - a.last,
      kda: (a, b) => (measure(b.rows, 'kda').v ?? -1) - (measure(a.rows, 'kda').v ?? -1),
    }[st.sort];
    const sorted = [...here].sort((a, b) => by(a, b) || a.name.localeCompare(b.name, 'fr'));
    return [
      segment([{ id: 'players', label: `Joueurs (${here.length})` }, { id: 'teams', label: `Équipes (${clubs.length})` }, { id: 'seen', label: `Observés (${seen.length})` }], st.tab, (v) => { st.tab = v; refresh(); }, 'Rubrique'),
      st.tab !== 'seen' && teamBar(),
      st.tab === 'seen' ? [
        seen.length > 0 && h('div.rows', seen.slice(0, st.show).map((m) => watchedRow(m))),
        h('p.muted', 'Un match entre deux autres équipes, sans vous. Ses joueurs vont dans les adversaires, avec leurs stats à eux.'),
        write && btn('Ajouter un match observé', { icon: 'plus', block: true, onclick: watch }),
      ] : st.tab === 'teams'
        ? (clubs.length ? h('div.rows', clubs.map(teamRow)) : h('p.muted', 'Aucune équipe adverse pour l’instant.'))
        : [
          chips(SORTS, st.sort, (v) => { st.sort = v; refresh(); }, { label: 'Trier' }),
          sorted.length ? h('div.rows', sorted.slice(0, st.show).map((r) => rivalRow(r, mates))) : h('p.muted', 'Aucun joueur adverse pour l’instant.'),
          sorted.length > st.show && btn('Voir plus', { block: true, onclick: () => { st.show += 40; refresh(); } }),
          sorted.length > 0 && h('p.muted', seen.length ? 'Le chiffre est leur KDA, matchs observés compris.' : 'Le chiffre est leur KDA contre nous.'),
        ],
    ];
  }

  // Une recherche porte sur tout le club, quelle que soit l'équipe affichée
  function results(q) {
    const all = everyone();
    const players = searchRivals(all, q);
    const joined = matesAmong(all);
    const teams = clubsOf(matches(), watched()).filter((t) => t.key.includes(f.nameKey(q)));
    const url = RIOT_ID.test(q) ? wrstatsUrl(q, state.settings.region) : '';
    return [
      players.length > 0 && section('Joueurs', null, h('div.rows', players.slice(0, 40).map((r) => rivalRow(r, joined)))),
      teams.length > 0 && section('Équipes', null, h('div.rows', teams.slice(0, 10).map(teamRow))),
      !players.length && !teams.length && empty('search', 'Personne à ce nom', 'Un joueur apparaît ici dès que son pseudo est dans un match enregistré.', write && btn('Créer sa fiche', { kind: 'red', icon: 'plus', onclick: () => rivalSheet(null, { name: q }) })),
      url && rankedLink(url, q),
      !url && h('p.muted', 'Pour ouvrir sa page WRstats, écris son Riot ID en entier : Pseudo#TAG.'),
    ];
  }

  const draw = () => mount(box, st.q.trim() ? results(st.q.trim()) : browse());
  draw();
  return {
    title: 'Adversaires',
    fab: write ? { label: 'Joueur', run: () => rivalSheet() } : null,
    body: [
      h('div.searchbox', icon('search', 18), input({ type: 'search', value: st.q, enterkeyhint: 'search', placeholder: 'Chercher un pseudo ou une équipe', 'aria-label': 'Chercher un adversaire', oninput: (e) => { st.q = e.target.value; draw(); } })),
      box,
    ],
  };
}

const rankedLink = (url, name) => h('button.row.card', { style: { padding: '10px 14px' }, onclick: () => web.openUrl(url) }, h('span', { style: { color: 'var(--red-2)' } }, icon('stats')),
  h('span.row-t', h('b', 'Ses stats classées sur WRstats'), h('small', name)), h('span.row-e', icon('external', 18)));

/* ---------- Fiche d'un joueur adverse ---------- */

// his : le résultat est écrit de son côté plutôt que du nôtre
export const gameRows = (rows, title, his) => h('div.rows', [...rows].reverse().slice(0, 40).map((x) => {
  const good = his ? x.g.win : !x.g.win;
  return h('a.m-row', {
    href: link(`match/${x.m.id}`), class: good ? 'win' : 'loss', style: { gridTemplateColumns: '5px auto 1fr auto' }, onclick: () => { ui(`match:${x.m.id}`, { game: 0 }).game = x.gi; },
  }, h('i'), champIcon(x.p.champ, 42),
  h('span.m-t', h('b', title(x)), h('small', `${typeLabel(x.m.type)} · ${f.day(x.m.at)}`)),
  h('span.m-s', h('strong', { style: { fontSize: '18px' } }, kdaText(x.p)), h('small', [good ? 'Victoire' : 'Défaite', x.p.mvp].filter(Boolean).join(' · '))));
}));

export function Rival({ id }) {
  const all = everyone();
  const r = all.find((x) => x.keys.has(id));
  if (!r) return { title: 'Adversaire', body: empty('eye', 'Adversaire introuvable', 'Le match où il apparaissait a peut-être été supprimé.', btn('Voir les adversaires', { onclick: () => go('adversaires', { replace: true }) })) };
  const { rows, card } = r;
  const write = can('matches');
  const v = (k) => measure(rows, k, state.settings).v;
  const versus = rows.filter((x) => x.vs);
  const others = rows.filter((x) => !x.vs);
  const lost = versus.filter((x) => x.g.win).length;
  const won = rows.filter((x) => x.g.win).length;
  const grades = gradeSummary(rows);
  const played = championTable(rows);
  const known = (card?.champs || []).filter((c) => !played.some((x) => x.id === c));
  const usable = metricsFor(state.settings).filter((m) => m.k !== 'wr' && isNum(m.calc(rows).v));
  const everybody = foeRows(matches(), watched());
  const alike = write ? lookalikes(all, r) : [];
  const url = wrstatsUrl(card?.riotId, state.settings.region);
  const mate = matesAmong(all).get(r.key);
  const self = !!mate && isMe(mate.id);

  const actions = write && iconBtn('more', 'Actions', () => menu(r.name, [
    { icon: 'edit', label: 'Modifier la fiche', run: () => rivalSheet(r) },
    all.length > 1 && { icon: 'link', label: 'Réunir avec un autre pseudo', run: () => pickTwin(r, all) },
    !mate && memberAction(r),
    ...(card?.also || []).filter((k) => k !== rivalKey(r.name)).map((k) => ({ icon: 'transfer', label: `Séparer « ${r.spellings.find((n) => rivalKey(n) === k) || k} »`, run: () => { save('rivals', { id: r.key, also: card.also.filter((x) => x !== k) }); toast(card.note ? `Pseudos séparés. La note reste sur ${r.name}.` : 'Pseudos séparés', { kind: 'good' }); } })),
    card && { icon: 'trash', label: 'Supprimer la fiche', danger: true, run: async () => {
      if (!(await ask({ title: `Supprimer la fiche de ${r.name} ?`, danger: true, ok: 'Supprimer', text: `Sa note, son Riot ID et ses champions connus seront effacés pour toute l’équipe.${rows.length ? ' Ses parties restent.' : ''}` }))) return;
      remove('rivals', r.key);
      toast('Fiche supprimée');
      if (!rows.length) back('adversaires');
    } },
  ]));

  return {
    title: r.name, wide: true,
    actions,
    body: split([
      ['b', h('div.hero',
        h('div.who', avatar(r, 72), h('div', h('h2', r.name),
          h('div.inline', { style: { gap: '7px' } }, r.lane && lane(r.lane, 18), h('span.lead', laneOf(r.lane)?.long || 'Voie inconnue')),
          h('div.inline', { style: { gap: '6px' } }, r.team && h('a', { href: link(rivalTeamPath(r.team)) }, tag(r.team)), r.teams.filter((t) => t !== r.team).slice(0, 2).map((t) => tag(`avant : ${t}`)), card?.rank && tag(card.rank, 'silver')))),
        card?.riotId && h('div.btns', btn(card.riotId, { small: true, icon: 'copy', title: 'Copier le Riot ID', onclick: () => copyText(card.riotId, 'Riot ID copié') })),
        r.spellings.length > 0 && h('small', { style: { color: 'var(--ink-2)' } }, `Vu aussi sous : ${r.spellings.slice(0, 4).join(', ')}`))],
      ['b', mate && h('div.rows', row({ lead: avatar(mate, 42), title: self ? 'C’est toi' : mate.status === 'inactive' ? 'Ancien membre du club' : 'Au club maintenant', sub: self ? 'Ta fiche de joueur' : `La fiche de ${mate.name}`, href: link(self ? 'moi' : `fiche/${mate.id}`), end: icon('right', 18) }))],
      ['b', url && rankedLink(url, card.riotId)],
      ['b', rows.length > 0 ? h('div.tiles',
        tile('Son KDA', f.dec(v('kda'), 2), { sub: `${f.dec(v('k'))} / ${f.dec(v('d'))} / ${f.dec(v('a'))}` }),
        others.length > 0 && tile('Ses victoires', f.pct(won / rows.length), { sub: `${record(won, rows.length - won)} en parties` }),
        versus.length > 0 && tile('Notre bilan', record(versus.length - lost, lost), { sub: 'en parties, face à ce joueur' }),
        isNum(v('kp')) && tile('Participation', f.pct(v('kp')), { sub: 'aux kills de son équipe' }),
        grades && tile('Note moyenne', grades.avg, { sub: f.plural(grades.n, 'note') }))
        : h('p.muted', 'Pas encore de partie avec ce joueur : ses chiffres arriveront avec le premier match enregistré.')],
      ['b', others.length > 0 && h('p.muted', versus.length ? `Ses chiffres portent sur ${f.plural(rows.length, 'partie')} : ${versus.length} contre vous et ${others.length} contre d’autres équipes.` : 'Vous ne l’avez jamais affronté : ses chiffres viennent de matchs contre d’autres équipes.')],
      ['b', self ? null : card?.note ? section('Note du staff', write && h('button', { onclick: () => rivalSheet(r) }, 'Modifier'), h('div.card', h('p.prose', card.note)), mate && write && h('p.muted', `${mate.name} fait partie du club : sur le site, cette note ne lui est pas montrée.`))
        : write && btn('Écrire une note sur ce joueur', { icon: 'note', block: true, onclick: () => rivalSheet(r) })],
      ['a', section('Ses champions', null,
        played.length > 0 && h('div.rows', barList(played.slice(0, 10).map((c) => ({ lead: champIcon(c.id, 40), label: champName(c.id), sub: `${f.plural(c.games, 'partie')} · KDA ${f.dec(c.kda, 1)}`, v: c.wr, text: f.pct(c.wr) })), { max: 1 })),
        played.length > 0 && h('p.muted', `Le pourcentage est son taux de victoire${others.length ? '' : ' contre nous'}. Pratique pour choisir les bans.`),
        known.length > 0 && h('div.card.stack', h('small', played.length ? 'Connus aussi du staff' : 'Connus du staff'), h('div.champs', known.map((c) => champIcon(c, 40)))),
        !played.length && !known.length && h('p.muted', 'Aucun champion noté pour l’instant. Complète le match, ou la fiche si tu connais déjà ses habitudes.'))],
      ['a', usable.length > 0 && section('Tous les chiffres', null, h('div.card.flush', table([
        { label: 'Stat', get: (m) => m.label },
        { label: r.name, num: true, get: (m) => h('b', f.byFormat[m.fmt](m.calc(rows).v)) },
        { label: 'Moyenne', num: true, title: 'Moyenne de tous nos adversaires', get: (m) => (m.total ? f.DASH : f.byFormat[m.fmt](m.calc(everybody).v)) },
      ], usable)), h('p.muted', 'Moyenne : tous les adversaires croisés.'))],
      ['a', versus.length > 0 && section('Ses parties contre nous', null, gameRows(versus, (x) => x.m.opp?.name || 'Équipe inconnue', false), h('p.muted', 'Victoire et défaite sont celles de notre équipe.'))],
      ['a', others.length > 0 && section('Ses autres parties', null, gameRows(others, (x) => sideNames(x.m).join(' – '), true), h('p.muted', 'Ici, victoire et défaite sont les siennes.'))],
      ['b', alike.length > 0 && section('Le même joueur ?', null, h('p.muted', 'Pseudos presque identiques : une lettre a pu être mal lue sur une capture.'),
        h('div.rows', alike.map((x) => row({ lead: avatar(x, 40), title: x.name, sub: [x.team, f.plural(x.rows.length, 'partie')].filter(Boolean).join(' · '), end: btn('Réunir', { small: true, onclick: () => join(r, x) }) }))))],
    ], { flip: true }),
  };
}

/* ---------- Une équipe adverse ---------- */

export function RivalTeam({ id }) {
  const ms = matches().filter((m) => m.opp?.name && f.nameKey(m.opp.name) === id);
  const seen = watched().filter((m) => [m.opp0?.name, m.opp?.name].some((n) => n && f.nameKey(n) === id));
  // Dans un match observé, il y a aussi l'autre équipe : on ne garde que ses joueurs à elle
  const squad = rivalIndex(ms, list('rivals'), seen).map((r) => ({ ...r, rows: r.rows.filter((x) => f.nameKey(x.team) === id) })).filter((r) => r.rows.length || f.nameKey(r.card?.team) === id);
  if (!ms.length && !seen.length && !squad.length) return { title: 'Équipe adverse', body: empty('eye', 'Équipe introuvable', 'Le match contre elle a peut-être été supprimé.', btn('Voir les adversaires', { onclick: () => go('adversaires', { replace: true }) })) };
  const name = ms[0]?.opp.name.trim() || seen.flatMap((m) => [m.opp0?.name, m.opp?.name]).find((n) => n && f.nameKey(n) === id)?.trim() || squad[0].card.team;
  const games = gamesOf(ms);
  const s = teamSummary(games);
  const sum = matchSummary(ms);
  const champs = championTable(foeRows(ms, seen).filter((x) => f.nameKey(x.team) === id)).slice(0, 10);
  const sideOf = (m) => (f.nameKey(m.opp0?.name) === id ? 0 : 1);
  const good = seen.filter((m) => result(m) === (sideOf(m) ? 'loss' : 'win')).length;
  const bad = seen.filter((m) => result(m) === (sideOf(m) ? 'win' : 'loss')).length;
  const bans = banTable(games, 'bansThem').slice(0, 8);
  const at = (r) => { const i = LANES.findIndex((l) => l.id === r.lane); return i < 0 ? 9 : i; };
  const mates = matesAmong(squad);
  squad.sort((a, b) => at(a) - at(b) || b.rows.length - a.rows.length);
  return {
    title: name, wide: true,
    body: split([
      ['a', h('div.hero', h('div.who', avatar({ name }, 72), h('div', h('h2', name), h('div.inline', { style: { gap: '6px' } }, sum.n > 0 && tag(`${f.plural(sum.n, 'match', 'matchs')} : ${record(sum.win, sum.loss, sum.draw)}`, 'silver'), seen.length > 0 && tag([icon('eye', 14), f.plural(seen.length, 'observé')])))),
        games.length > 0 && formStrip(games, 12))],
      ['a', games.length > 0 && h('div.tiles', tile('Nos victoires', f.pct(s.wr), { sub: `${record(s.wins, s.losses)} en parties` }), tile('Durée', f.duration(s.dur), { sub: 'en moyenne' }),
        isNum(s.goldDiff) && tile("Écart d'or", f.signed(s.goldDiff), { sub: 'pour nous', tone: s.goldDiff >= 0 ? 'good' : 'bad' }))],
      ['a', squad.length > 0 && section('Leurs joueurs', null, h('div.rows', squad.map((r) => rivalRow(r, mates, true))), h('p.muted', seen.length ? 'KDA avec cette équipe, matchs observés compris.' : 'KDA contre nous, avec cette équipe.'))],
      ['b', champs.length > 0 && section('Leurs champions', null, h('div.rows', barList(champs.map((c) => ({ lead: champIcon(c.id, 40), label: champName(c.id), sub: f.plural(c.games, 'partie'), v: c.wr, text: f.pct(c.wr) })), { max: 1 })), h('p.muted', `Le pourcentage est leur taux de victoire${seen.length ? '' : ' contre nous'}.`))],
      ['b', bans.length > 0 && section('Ce qu’ils bannissent', null, h('div.rows', barList(bans.map((b) => ({ lead: champIcon(b.id, 40), label: champName(b.id), sub: `${b.n} fois`, v: b.rate, text: f.pct(b.rate) })), { max: 1 })))],
      ['a', ms.length > 0 && section('Nos matchs contre eux', null, h('div.rows', ms.slice(0, 30).map((m) => matchRow(m, { showTeam: true, comp: true }))))],
      ['a', seen.length > 0 && section('Leurs matchs sans nous', null, h('div.rows', seen.slice(0, 30).map((m) => watchedRow(m, sideOf(m)))), h('p.muted', `Leur bilan : ${record(good, bad)}. Il ne compte pas dans le vôtre.`))],
    ]),
  };
}

/* ---------- Écriture ---------- */

function join(r, other) {
  const a = r.card || {};
  const b = other.card || {};
  save('rivals', {
    id: r.key, name: r.name, riotId: a.riotId || b.riotId || '', team: a.team || b.team || '', lane: a.lane || b.lane || '', rank: a.rank || b.rank || '',
    champs: [...new Set([...(a.champs || []), ...(b.champs || [])])], note: [a.note, b.note].filter(Boolean).join('\n\n'),
    also: [...new Set([...(a.also || []), other.key, ...(b.also || [])])].filter((k) => k !== r.key),
  });
  if (other.card) remove('rivals', other.key);
  toast(`${other.name} est réuni à ${r.name}`, { kind: 'good' });
}

async function pickTwin(r, all) {
  const id = await pickFrom({
    title: `${r.name} joue aussi sous…`, search: true,
    items: all.filter((x) => x !== r).sort((a, b) => b.last - a.last).map((x) => ({ id: x.key, label: x.name, sub: [x.team, f.plural(x.rows.length, 'partie')].filter(Boolean).join(' · '), lead: avatar(x, 36) })),
  });
  const other = all.find((x) => x.key === id);
  if (other && await ask({ title: `Réunir ${other.name} et ${r.name} ?`, text: 'Leurs parties seront comptées ensemble. Tu pourras les séparer depuis le même menu.', ok: 'Réunir' })) join(r, other);
}

function rivalSheet(r = null, start = {}) {
  const c = r?.card || {};
  const auto = r?.teams[0] || '';
  const typed = start.name || ''; // peut être un Riot ID entier, venu de la recherche
  const d = { name: r?.name || typed.split('#')[0], riotId: c.riotId || (RIOT_ID.test(typed) ? typed : ''), team: r?.team || start.team || '', lane: r?.lane || '', rank: c.rank || '', champs: [...(c.champs || [])], note: c.note || '' };
  const champs = h('div');
  const drawChamps = () => mount(champs, h('button.champs', {
    'aria-label': 'Champions connus : modifier',
    onclick: async () => { const pick = await pickChampion({ title: 'Champions connus', multi: true, value: d.champs, max: 10, suggest: rivalChampions(r) }); if (pick) { d.champs = pick; drawChamps(); } },
  }, d.champs.length ? d.champs.map((x) => champIcon(x, 40)) : champIcon(null, 40, { add: true })));
  drawChamps();
  const teams = [...new Set([...clubsOf(matches(), watched()).map((t) => t.name), ...list('rivals').map((x) => x.team).filter(Boolean)])];
  const l = sheet({
    title: r?.card ? 'Modifier la fiche' : r ? `Fiche de ${r.name}` : 'Nouvel adversaire', tall: true, modal: true,
    body: h('div.fields',
      field('Pseudo', input({ value: d.name, maxlength: 30, autocapitalize: 'off', oninput: (e) => { d.name = e.target.value; } })),
      field('Note du staff', area({ value: d.note, rows: 5, maxlength: 4000, placeholder: 'Style de jeu, habitudes, quoi bannir…', oninput: (e) => { d.note = e.target.value; } })),
      h('div.field', h('label', 'Champions connus'), champs),
      field('Équipe', withHints(input({ value: d.team, maxlength: 40, oninput: (e) => { d.team = e.target.value; } }), teams)),
      field('Voie', select([{ id: '', label: 'Inconnue' }, ...LANES.map((x) => ({ id: x.id, label: x.label }))], d.lane, (v) => { d.lane = v; }), { half: true }),
      field('Rang', select([{ id: '', label: 'Inconnu' }, ...RANKS.map((x) => ({ id: x, label: x }))], d.rank, (v) => { d.rank = v; }), { half: true }),
      field('Riot ID', input({ value: d.riotId, maxlength: 30, placeholder: 'Pseudo#TAG', autocapitalize: 'off', oninput: (e) => { d.riotId = e.target.value; } }), { hint: 'Facultatif. Il ouvre sa page WRstats.' })),
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', { kind: 'red', onclick: submit })],
  });

  function submit() {
    // Un Riot ID entier écrit à la place du pseudo : on range chaque morceau
    if (d.name.includes('#') && !d.riotId.trim()) d.riotId = d.name;
    const name = d.name.split('#')[0].trim();
    const riotId = d.riotId.trim();
    if (!name) { toast('Écris son pseudo', { kind: 'bad' }); return; }
    if (riotId && !RIOT_ID.test(riotId)) { toast('Le Riot ID s’écrit Pseudo#TAG', { kind: 'bad' }); return; }
    const all = everyone();
    const twin = findRival(all, name);
    // Nouvelle fiche : si on a déjà croisé ce pseudo, elle s'ajoute à ses parties
    const to = r || twin;
    if (!r && twin?.card) { l.close(); toast(`${twin.name} a déjà une fiche`); go(`adversaire/${twin.key}`); return; }
    const key = to?.key || rivalKey(name);
    const also = [...(to?.card?.also || [])];
    const team = d.team.trim();
    const card = { riotId, team: team === auto ? '' : team, lane: d.lane, rank: d.rank, champs: d.champs, note: d.note.trim(), also };
    l.close();
    if (r && twin && twin.key !== key) { join({ key, name, card }, twin); return; } // pseudo changé pour celui d'un autre joueur connu
    if (rivalKey(name) !== key && !also.includes(rivalKey(name))) also.push(rivalKey(name)); // le nouveau pseudo mène aussi à cette fiche
    save('rivals', { id: key, name, ...card });
    toast('Fiche enregistrée', { kind: 'good' });
    if (!r) go(`adversaire/${key}`);
  }
}
