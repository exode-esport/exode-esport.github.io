import { h, mount } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, matches, matchOf, team, person, can } from '../core/store.js';
import { save, remove } from '../core/backend.js';
import { score, result, isNum, ourKills, theirKills, ourGold, theirGold, matchSummary, gamesOf } from '../core/stats.js';
import { PLAYER_STATS, TEAM_STATS, TEAM_FLAGS, MULTI, laneOf, LANES } from '../core/constants.js';
import { visit } from '../core/showcase.js';
import { champName } from '../core/champions.js';
import * as f from '../core/format.js';
import { shareText, section, btn, iconBtn, chips, empty, tag, tile, champIcon, gear, pickChampion, lane, ask, toast, split, row } from '../ui/kit.js';
import { versus, table, formStrip } from '../ui/charts.js';
import { link, go, ui, back } from '../app.js';
import { teamBar, matchRow, matchTypes, typeLabel, personName, resultWord, sideNames, favourites } from './common.js';
import { newMatch } from './match-edit.js';
import { films, addVideo } from './videos.js';
import { videosOf } from '../core/videos.js';
import { rivalPath, rivalTeamPath, suggestFor } from './rivals.js';
import { identify, inGame } from './past.js';

/* ---------- Liste ---------- */

export function Matches(_, { refresh }) {
  const st = ui('matches', { type: '', show: 40 });
  const all = matches(state.team);
  const used = matchTypes().filter((t) => all.some((m) => m.type === t.id));
  if (st.type && !used.some((t) => t.id === st.type)) st.type = '';
  const shown = all.filter((m) => !st.type || m.type === st.type);
  const write = can('matches');
  const s = matchSummary(shown);
  const months = [];
  for (const m of shown.slice(0, st.show)) {
    const label = f.month(m.at);
    const last = months[months.length - 1];
    if (last?.label === label) last.list.push(m);
    else months.push({ label, list: [m] });
  }
  return {
    title: 'Matchs', wide: true,
    actions: iconBtn('eye', 'Adversaires', () => go('adversaires'), { kind: 'only-s' }),
    fab: write ? { label: 'Match', run: () => newMatch() } : null,
    body: [
      teamBar(),
      used.length > 1 && chips([{ id: '', label: 'Tous' }, ...used], st.type, (v) => { st.type = v; refresh(); }, { label: 'Type de match' }),
      split([
        ['b', s.n > 0 && h('div.tiles', tile('Gagnés', String(s.win), { tone: 'good' }), tile('Perdus', String(s.loss), { tone: 'bad' }), s.draw > 0 && tile('Nuls', String(s.draw)), tile('Réussite', f.pct(s.win / s.n)))],
        ['a', months.map((x) => section(x.label, null, h('div.rows', x.list.map((m) => matchRow(m, { showTeam: !state.team, comp: true })))))],
        ['a', shown.length > st.show && btn('Afficher plus', { block: true, onclick: () => { st.show += 40; refresh(); } })],
        ['b', s.n > 1 && h('section.sec.only-l', h('header.sec-h', h('h2', 'Dernières parties')), formStrip(gamesOf(shown), 12))],
        ['b', used.length > 1 && !st.type && h('section.sec.only-l', h('header.sec-h', h('h2', 'Par type')), h('div.rows', used.map((t) => {
          const x = matchSummary(all.filter((m) => m.type === t.id));
          return x.n > 0 && row({ title: t.label, sub: f.plural(x.n, 'match', 'matchs'), end: h('b.cond', { style: { color: 'var(--ink)', fontSize: '18px' } }, f.pct(x.win / x.n)), onclick: () => { st.type = t.id; refresh(); } });
        })))],
      ]),
      !shown.length && empty('swords', 'Aucun match', write ? 'Enregistre ton premier match : à la main ou avec une capture de fin de partie.' : 'Les matchs de ton équipe apparaîtront ici.',
        write && btn('Ajouter un match', { kind: 'red', icon: 'plus', onclick: () => newMatch() })),
    ],
  };
}

/* ---------- Un match ---------- */

const playerLabel = (p) => (p.pid ? personName(p.pid) : p.name || (p.champ ? champName(p.champ) : 'Joueur non indiqué'));
const kda = (p) => [p.k, p.d, p.a].map((v) => (isNum(v) ? v : '–')).join(' / ');
const laneAt = (p) => { const i = LANES.findIndex((l) => l.id === p.lane); return i < 0 ? LANES.length : i; };
const byLane = (a, b) => laneAt(a) - laneAt(b);

function badges(p) {
  return [TEAM_FLAGS.map((x) => p[x.k] === true && tag(x.short, 'silver')), p.mvp && tag(p.mvp, p.mvp === 'MVP' ? 'red' : ''), p.grade && tag(p.grade), p.mk >= 3 && tag(MULTI.find((m) => m.id === p.mk)?.label, 'silver')];
}

const outcome = (win) => (win === true ? 'Victoire' : win === false ? 'Défaite' : 'À compléter');

// Champion qu'une capture n'a pas donné : on le choisit ici, sans rouvrir tout le formulaire. key : 'p' pour nous, 'e' en face
async function giveChampion(id, at, key, i) {
  const line = () => matchOf(id)?.games[at]?.[key]?.[i];
  const g = matchOf(id).games[at];
  const p = line();
  const c = await pickChampion({ title: `Champion de ${playerLabel(p)}`, suggest: p.pid ? favourites(p.pid) : suggestFor(p.name), taken: [...(g.p || []), ...(g.e || [])].map((x) => x.champ).filter(Boolean) });
  const now = matchOf(id); // relu : quelqu'un d'autre a pu modifier le match pendant ce temps
  if (!c || !line() || line().champ || kda(line()) !== kda(p)) return;
  save('matches', { id, [now.watch ? 'seen' : 'games']: now.games.map((x, n) => (n === at ? { ...x, [key]: x[key].map((y, k) => (k === i ? { ...y, champ: c } : y)) } : x)) });
  toast(`${champName(c)} : c’est enregistré`, { kind: 'good' });
}

// who : demande qui est un joueur de chez nous que le site n'a pas reconnu ; fill : demande le champion qui manque
function board(list, { title, win, enemy, titleTo, who, fill }) {
  if (!list?.length) return null;
  return h('div.rows', h('div.board-h', titleTo ? h('a.link', { href: link(titleTo) }, title) : h('span', title), h('span', { class: win === true ? 'w' : win === false ? 'l' : 'muted' }, outcome(win))),
    [...list].sort(byLane).map((p) => {
      const to = enemy ? p.name && rivalPath(p.name) : p.pid && person(p.pid) && `fiche/${p.pid}`;
      const unknown = !enemy && !p.pid && who;
      const blank = !p.champ && !unknown && fill;
      const red = (x) => h('span', { style: { color: 'var(--red-2)' } }, x);
      const sub = [...(enemy && !p.name ? [laneOf(p.lane)?.label] : [inGame(person(p.pid)), p.champ ? champName(p.champ) : !blank && 'Champion non indiqué']),
        blank && red('Choisir le champion'), unknown && !p.guest && red('Qui est-ce ?')].filter(Boolean);
      const inner = [champIcon(p.champ, 42, { add: !!blank }),
        h('span.pl-n', h('b', p.lane && lane(p.lane, 15), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, playerLabel(p))), h('small', sub.flatMap((x, n) => (n ? [' · ', x] : [x]))), gear(p, 22)),
        h('span.pl-k', h('b', kda(p)), h('small', { style: { display: 'flex', gap: '4px', justifyContent: 'flex-end' } }, badges(p)))];
      return blank ? h('button.pl', { onclick: () => fill(list.indexOf(p)) }, inner) : to ? h('a.pl', { href: link(to) }, inner) : unknown ? h('button.pl', { onclick: () => who(p) }, inner) : h('div.pl', inner);
    }));
}

function statTable(list, title) {
  const off = state.settings.off || [];
  const cols = PLAYER_STATS.filter((s) => !off.includes(s.k) && !s.kind && list.some((p) => isNum(p[s.k])));
  const custom = (state.settings.custom || []).filter((c) => list.some((p) => isNum(p.x?.[c.id])));
  if (!cols.length && !custom.length) return null;
  return h('div.card.flush', table([
    { label: title, get: (p) => playerLabel(p) },
    ...cols.map((s) => ({ label: s.short.split('/').flatMap((t, i) => (i ? ['/', h('br.tel'), t] : [t])), title: s.label, num: true, get: (p) => f.compact(p[s.k]) })),
    ...custom.map((c) => ({ label: c.label, num: true, get: (p) => f.dec(p.x?.[c.id]) })),
  ], [...list].sort(byLane)));
}

const banRow = (label, ids) => (ids?.length ? h('div.spread', h('small', label), h('div.champs', ids.map((id) => champIcon(id, 34, { dim: true })))) : null);

function summaryText(m) {
  const { w, l } = score(m);
  const [us, them] = sideNames(m);
  const lines = [`${us} ${w}–${l} ${them}`, [typeLabel(m.type), m.comp, f.dayLong(m.at)].filter(Boolean).join(' · ')];
  (m.games || []).forEach((g, i) => {
    lines.push('', `Partie ${i + 1} : ${(m.watch ? (typeof g.win === 'boolean' ? `victoire de ${g.win ? us : them}` : 'à compléter') : outcome(g.win).toLowerCase())}${g.dur ? ` en ${f.duration(g.dur)}` : ''}`);
    [...(g.p || []), ...(m.watch ? g.e || [] : [])].sort(m.watch ? () => 0 : byLane).forEach((p) => lines.push(`${playerLabel(p)}${p.champ ? ` (${champName(p.champ)})` : ''} ${kda(p)}${p.mvp ? ` ${p.mvp}` : ''}`));
  });
  const films = videosOf(m);
  if (films.length) lines.push('', ...films.map((v) => `${v.name || (v.game !== null && m.games?.length > 1 ? `Vidéo, partie ${v.game + 1}` : 'Vidéo')} : ${v.url}`));
  return lines.join('\n');
}

// film : vidéo à lancer tout de suite, quand on vient de l'onglet Vidéos
export function Match({ id, film }, { refresh }) {
  const m = matchOf(id);
  if (!m) return { title: 'Match', body: empty('swords', 'Match introuvable', 'Il a peut-être été supprimé.', btn('Voir les matchs', { onclick: () => go('matchs', { replace: true }) })) };
  const st = ui(`match:${id}`, { game: 0 });
  const games = m.games || [];
  if (st.game >= games.length) st.game = 0;
  const { w, l } = score(m);
  const t = team(m.teamId);
  const edit = can('matches', m.teamId || '');
  const [us, them] = m.watch ? sideNames(m) : [t?.name || state.club?.name || 'Nous', m.opp?.name || 'Adversaire'];

  const del = async () => {
    if (!(await ask({ title: 'Supprimer ce match ?', text: m.watch ? 'Ses parties sortiront des stats des adversaires.' : 'Ses parties sortiront de toutes les stats, pour toute l’équipe.', ok: 'Supprimer', danger: true }))) return;
    remove('matches', id);
    toast('Match supprimé');
    back(m.watch ? 'adversaires' : 'matchs');
  };

  const filmed = videosOf(m);
  if (film && filmed.some((v) => v.id === film && v.game !== null && games[v.game]) && st.film !== film) st.game = filmed.find((v) => v.id === film).game;
  st.film = film;
  const view = {
    wide: true, title: m.watch ? 'Match observé' : `${resultWord(m)} contre ${them}`,
    actions: [iconBtn('share', 'Partager le résumé', () => shareText('Résultat du match', summaryText(m))),
      edit && iconBtn('edit', 'Modifier', () => go(`match/${id}/modifier`)), edit && iconBtn('trash', 'Supprimer', del)],
  };

  // Ce qui dépend de la partie choisie se redessine à part : une vidéo en route n'est pas coupée quand on passe à une autre partie
  const slot = () => h('div.stack-l.part');
  const [tabs, scores, versusBox, extras, tables] = [slot(), slot(), slot(), slot(), slot()];
  const player = filmed.length > 0 && films(m, { want: film, game: st.game, on: { play: () => { view.live = false; }, game: (i) => { if (games[i] && i !== st.game) { st.game = i; draw(); } }, change: refresh } });
  const again = () => refresh();

  function draw() {
    const g = games[st.game];
    mount(tabs, games.length > 1 && chips(games.map((x, i) => ({ id: i, label: `Partie ${i + 1}`, icon: h('i.dot', { style: { background: x.win === true ? 'var(--win)' : x.win === false ? 'var(--loss)' : 'var(--ink-3)' } }) })), st.game, (v) => {
      st.game = v;
      draw();
      if (player) player.game(v);
    }, { label: 'Partie' }));
    if (!g) {
      mount(scores, empty('swords', 'Aucune partie', edit ? 'Ajoute le résultat et les joueurs.' : 'Le détail n’a pas encore été rempli.', edit && btn('Compléter', { kind: 'red', onclick: () => go(`match/${id}/modifier`) })));
      return;
    }
    const totals = [
      { label: 'Éliminations', a: ourKills(g), b: theirKills(g) },
      { label: 'Or', a: ourGold(g), b: theirGold(g), c: true },
      ...TEAM_STATS.map((s) => ({ label: s.label, a: g.us?.[s.k], b: g.them?.[s.k] })),
    ].filter((r) => isNum(r.a) || isNum(r.b)).map((r) => ({ ...r, ta: (r.c ? f.compact : f.int)(r.a), tb: (r.c ? f.compact : f.int)(r.b) }));
    const firsts = TEAM_FLAGS.filter((x) => g.first?.[x.k]);
    const both = g.p?.length > 0 && g.e?.length > 0;
    mount(scores,
      (g.dur || g.side) && h('div.inline', g.side && tag(`${m.watch ? `${us} : ` : ''}${g.side === 'blue' ? 'côté bleu' : 'côté rouge'}`.replace(/^c/, 'C')), g.dur && tag([icon('clock', 14), f.duration(g.dur)])),
      !g.p?.length && !g.e?.length && empty('camera', 'Résultat seul', edit ? 'Ajoute une capture de fin de partie : les stats de chaque joueur se remplissent toutes seules.' : 'Le détail des joueurs n’a pas été ajouté.',
        edit && btn('Ajouter le détail', { kind: 'red', onclick: () => go(`match/${id}/modifier`) })),
      // Les deux équipes côte à côte, comme dans le jeu ; l'une sous l'autre à droite de la vidéo, quand il y en a une
      (g.p?.length > 0 || g.e?.length > 0) && h('div', { class: both && !player ? 'cols stack-l' : 'stack-l' },
        board(g.p, { title: us, win: g.win, enemy: !!m.watch, titleTo: m.watch && m.opp0?.name && rivalTeamPath(m.opp0.name), who: edit && ((p) => identify(m, st.game, p)), fill: edit && ((i) => giveChampion(id, st.game, 'p', i)) }),
        board(g.e, { title: them, win: typeof g.win === 'boolean' ? !g.win : null, enemy: true, titleTo: m.opp?.name && rivalTeamPath(m.opp.name), fill: edit && ((i) => giveChampion(id, st.game, 'e', i)) })));
    mount(versusBox, (totals.length > 0 || firsts.length > 0) && section('Face à face', null, h('div.card', totals.length > 0 && versus(totals, us, them),
      firsts.length > 0 && h('div.inline', { style: { marginTop: '14px', gap: '7px' } }, firsts.map((x) => tag(`${x.label} : ${m.watch ? (g.first[x.k] === 'us' ? us : them) : g.first[x.k] === 'us' ? 'nous' : 'eux'}`, g.first[x.k] === 'us' ? 'silver' : ''))))));
    mount(extras, (g.bansUs?.length > 0 || g.bansThem?.length > 0) && section('Bans', null, h('div.card.stack', banRow(m.watch ? us : 'Nos bans', g.bansUs), banRow(m.watch ? them : 'Leurs bans', g.bansThem))));
    const all = [statTable(g.p || [], us), statTable(g.e || [], them)].filter(Boolean);
    mount(tables, all.length > 0 && section('Stats détaillées', null, h('div', { class: all.length > 1 ? 'cols stack-l' : null }, all)));
  }
  draw();

  const notes = m.notes && section('Notes du match', null, h('div.card', h('p.prose', m.notes)));
  view.body = [
    h('div.hero',
      h('div.scoreline', h('span', us), h('strong', h('b', { class: w < l && 'lost' }, String(w)), h('span', { style: { color: 'var(--ink-3)', fontSize: '30px' } }, ' – '), h('b', { class: l < w && 'lost' }, String(l))), h('span', them)),
      h('div.inline', { style: { justifyContent: 'center', gap: '7px' } }, m.watch && tag([icon('eye', 14), 'Sans nous']), visit().on && !m.watch && m.hide && tag([icon('lock', 14), 'Caché aux visiteurs']), tag(typeLabel(m.type)), m.comp && tag(m.comp), h('small', { style: { color: 'var(--ink-2)' } }, f.dayTime(m.at)))),
    tabs,
    // Avec une vidéo : elle à gauche, les deux équipes à droite. Sans vidéo : les deux équipes sur toute la largeur.
    player ? split([['a', player.el], ['b', scores], ['a', versusBox], ['b', extras], ['b', notes]])
      : [scores, split([['a', versusBox], ['b', extras], ['b', notes]])],
    tables,
    games.length > 0 && addVideo(m, st.game, again),
    m.watch && h('p.muted', 'Match entre deux autres équipes : il remplit les fiches des adversaires et ne compte pas dans vos stats.'),
    result(m) === null && games.length > 0 && h('p.muted', 'Ce match ne compte pas dans les stats tant que le résultat est vide.'),
  ];
  return view;
}
