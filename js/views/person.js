import { h } from '../core/dom.js';
import { state, person, team, matches, players, list, can, canEditPerson, isAdmin, isMe, get, playsIn, coachesIn, followedIn } from '../core/store.js';
import { save, remove } from '../core/backend.js';
import {
  gamesOf, rowsOf, measure, metricsFor, rolling, gradeSummary, championTable, allRows, metric, isNum, groupRows, faceToFace, matesOf, records, LENGTHS, lengthOf,
} from '../core/stats.js';
import { LANES, laneOf, PLAYER_STATUS, POOL_LEVELS } from '../core/constants.js';
import { champName } from '../core/champions.js';
import * as f from '../core/format.js';
import * as web from '../core/web.js';
import { section, btn, iconBtn, avatar, empty, tile, tag, lane, menu, ask, toast, toggle, segment, chips, champIcon, copyText, split } from '../ui/kit.js';
import { lineChart, formStrip, table, barList, versus } from '../ui/charts.js';
import { link, go, ui, back } from '../app.js';
import { personSheet, poolSheet, linkSheet, accountOf, accountActions, dropAccount } from './person-edit.js';
import { matchTypes, typeLabel, recordRows } from './common.js';
import { rivalTeamPath } from './rivals.js';
import { noteCard, noteSheet } from './notes.js';
import { soloCard } from './solo.js';
import { pastSection, pastAction } from './past.js';

const show = (m, v) => f.byFormat[m.fmt](v);

// Page publique WRstats du joueur, construite à partir de son Riot ID
export const wrstatsUrl = (riotId, region = 'eu') => {
  const [name, t] = String(riotId || '').split('#');
  return name && t ? `https://wrstats.app/fr/players/${region}/${encodeURIComponent(name.trim())}-${encodeURIComponent(t.trim())}?mode=ranked` : '';
};

const SIDES = [{ id: 'blue', label: 'Côté bleu' }, { id: 'red', label: 'Côté rouge' }];
const DUEL = ['kda', 'd', 'kp', 'dpm', 'gpm', 'cspm', 'tdmg', 'vis'];

// Selon le côté, la durée, les coéquipiers… Une rubrique n'apparaît que si elle a de quoi comparer
function details(p, rows, games, mine) {
  const named = (keyOf, names) => {
    const found = groupRows(rows, keyOf);
    const out = names.map((n) => ({ ...found.find((x) => x.id === n.id), label: n.label })).filter((x) => x.games);
    return out.length > 1 ? out : [];
  };
  const bars = (title, items) => items.length > 0 && section(title, null, h('div.rows', barList(items.map((x) => ({
    lead: x.lead, label: x.label, sub: `${f.plural(x.games, 'partie')}${isNum(x.kda) ? ` · KDA ${f.dec(x.kda, 1)}` : ''}`, v: x.wr, text: f.pct(x.wr), href: x.href,
  })), { max: 1 })));
  const duel = faceToFace(rows, state.settings).filter((x) => DUEL.includes(x.m.k));
  const clubs = groupRows(rows, (r) => f.nameKey(r.m.opp?.name)).map((x) => ({ ...x, name: x.rows[x.rows.length - 1].m.opp.name })).sort((a, b) => b.games - a.games);
  const mates = matesOf(rows).map((x) => ({ ...x, who: person(x.id) })).filter((x) => x.who).slice(0, 6);
  const mixed = new Set(mates.map((x) => `${x.wins}/${x.games}`)).size > 1; // toujours les mêmes cinq : rien à comparer
  const best = records(games, state.settings, p.id);
  const grades = gradeSummary(rows);
  return {
    duel: duel.length > 1 && section(`Face à ${mine ? 'ton' : 'son'} adversaire direct`, null,
      h('div.card', versus(duel.map((x) => ({ label: x.m.label, a: x.a, b: x.b, ta: show(x.m, x.a), tb: show(x.m, x.b), low: x.m.low })), mine ? 'Toi' : p.name, 'En face')),
      h('p.muted', `Le joueur d’en face à la même voie, sur ${f.plural(Math.max(...duel.map((x) => x.n)), 'partie')}. Le meilleur est en gras.`)),
    rest: [
      grades && section('Notes du jeu', null, h('div.inline', { style: { gap: '7px' } }, grades.tally.filter((x) => x.n).map((x) => tag(`${x.g} : ${x.n} fois`, x.g.startsWith('S') ? 'good' : '')))),
      h('div.cols.stack-l',
        bars('Selon le côté', named((r) => r.g.side, SIDES)),
        bars('Selon la durée', named((r) => lengthOf(r.g), LENGTHS)),
        bars('Selon la voie', named((r) => r.p.lane, LANES)),
        bars('Selon le type de match', named((r) => r.m.type, matchTypes()))),
      mixed && bars('Avec qui ça gagne', mates.map((x) => ({ ...x, lead: avatar(x.who, 38), label: x.who.name, href: link(`fiche/${x.id}`) }))),
      clubs.length > 0 && section('Contre chaque équipe', null, h('div.card.flush', table([
        { label: 'Équipe', get: (x) => x.name },
        { label: 'Parties', num: true, get: (x) => f.int(x.games) },
        { label: 'Bilan', num: true, get: (x) => h('b', `${x.wins} V – ${x.games - x.wins} D`) },
        { label: 'KDA', num: true, get: (x) => f.dec(x.kda, 1) },
      ], clubs.slice(0, 12), { onRow: (x) => go(rivalTeamPath(x.name)) }))),
      best.length > 0 && section(mine ? 'Tes records' : 'Ses records', null, recordRows(best)),
    ],
  };
}

// mine : c'est l'onglet « Moi », on s'adresse à la personne
export function statsTab(p, st, refresh, mine) {
  const pool = matches().filter((m) => (!st.type || m.type === st.type) && (!st.days || m.at >= Date.now() - st.days * 864e5));
  const games = gamesOf(pool);
  const rows = rowsOf(games, p.id);
  const filters = [
    chips([{ id: 0, label: 'Tout' }, { id: 30, label: '30 jours' }, { id: 90, label: '3 mois' }], st.days, (v) => { st.days = v; refresh(); }, { label: 'Période' }),
    matchTypes().length > 1 && chips([{ id: '', label: 'Tous les matchs' }, ...matchTypes()], st.type, (v) => { st.type = v; refresh(); }, { label: 'Type de match' }),
  ];
  const past = pastSection(p, mine);
  if (past && !rowsOf(gamesOf(matches()), p.id).length) return [past, h('p.muted', `Pas encore de partie avec le club : ${mine ? 'tes' : 'ses'} stats avec nous arriveront ici.`)];
  if (!rows.length) return [filters, empty('stats', 'Pas encore de stats', st.type || st.days ? 'Aucune partie avec ces filtres.' : `Elles apparaîtront dès qu'un match ${mine ? 'où tu as joué' : 'avec ce joueur'} sera enregistré.`), past];

  const m = metricsFor(state.settings);
  const value = (k) => measure(rows, k, state.settings).v;
  const usable = m.filter((x) => isNum(x.calc(rows).v));
  if (!usable.some((x) => x.k === st.metric)) st.metric = 'kda';
  const cur = metric(st.metric, state.settings);
  // Les toutes premières moyennes portent sur 1 à 4 parties : trompeuses, on les saute dès qu'il y a assez de recul
  const series = rolling(rows, st.metric, 5, state.settings).slice(rows.length > 8 ? 4 : 0);
  const peers = allRows(games).filter((r) => r.p.lane && r.p.lane === p.lane);
  const wins = rows.filter((r) => r.g.win).length;
  const grades = gradeSummary(rows);
  const avg = (x) => (x.k === 'wr' || x.total ? null : x.calc(peers).v);
  const more = details(p, rows, games, mine);
  return [
    filters,
    h('div.tiles',
      tile('KDA', f.dec(value('kda'), 2), { sub: `${f.dec(value('k'))} / ${f.dec(value('d'))} / ${f.dec(value('a'))}` }),
      tile('Victoires', f.pct(value('wr')), { sub: `${wins} V – ${rows.length - wins} D` }),
      tile('Participation', f.pct(value('kp')), { sub: 'aux kills' }),
      grades && tile('Note moyenne', grades.avg, { sub: f.plural(grades.n, 'note') })),
    formStrip(rows, 12),
    section('Évolution', null,
      chips(usable.filter((x) => !x.total).map((x) => ({ id: x.k, label: x.label.replace(' / partie', '') })), st.metric, (k) => { st.metric = k; refresh(); }, { label: 'Stat affichée' }),
      h('div.card', lineChart({
        name: `${cur.label} de ${p.name}`, fmt: (v) => show(cur, v), min: cur.fmt === 'pct' ? 0 : undefined, max: cur.fmt === 'pct' ? 1 : undefined,
        points: series.map((x) => ({ v: x.v, label: f.tiny(x.row.m.at), sub: `contre ${x.row.m.opp?.name || '?'}` })),
        ref: isNum(value(st.metric)) ? { v: value(st.metric), label: 'Moyenne' } : null,
      }), h('p.muted', { style: { marginTop: '10px' } }, 'Chaque point est calculé sur les 5 dernières parties.'))),
    more.duel,
    section('Tous les chiffres', null, h('div.card.flush', table([
      { label: 'Stat', get: (x) => x.label },
      { label: mine ? 'Toi' : p.name, num: true, get: (x) => h('b', show(x, x.calc(rows).v)) },
      p.lane && { label: `Moy. ${laneOf(p.lane)?.label}`, num: true, title: 'Moyenne du club à la même voie', get: (x) => show(x, avg(x)) },
    ].filter(Boolean), usable))),
    more.rest,
    past,
  ];
}

export function champsTab(p) {
  const rows = rowsOf(gamesOf(matches()), p.id);
  const played = championTable(rows);
  const edit = canEditPerson(p);
  const pool = p.pool || [];
  return [
    section('Champions joués', edit && h('button', { onclick: () => poolSheet(p) }, pool.length ? 'Modifier' : 'Remplir'),
      pool.length ? h('div.card.pool', POOL_LEVELS.map((lv) => {
        const here = pool.filter((c) => c.lv === lv.id);
        return here.length ? h('div', h('h4', lv.label, h('small', lv.hint)), h('div.champs', here.map((c) => champIcon(c.id, 44)))) : null;
      })) : empty('star', 'Liste vide', edit ? 'Indique tes champions et ton niveau sur chacun : le coach s’en sert pour préparer les drafts.' : "Ce joueur n'a pas encore rempli sa liste.",
        edit && btn('Remplir la liste', { kind: 'red', onclick: () => poolSheet(p) }))),
    played.length > 0 && section('En match', null, h('div.rows', barList(played.map((c) => ({
      lead: champIcon(c.id, 40), label: champName(c.id), sub: `${f.plural(c.games, 'partie')} · KDA ${f.dec(c.kda, 1)}`, v: c.wr, text: f.pct(c.wr),
    })), { max: 1 }), h('p.muted', { style: { padding: '10px 14px' } }, 'La barre montre le taux de victoire.'))),
  ];
}

export function gamesTab(p, mine) {
  const rows = rowsOf(gamesOf(matches()), p.id).reverse();
  if (!rows.length) return empty('swords', 'Aucune partie', mine ? 'Tes parties apparaîtront ici dès qu’un match où tu as joué sera enregistré.' : "Ce joueur n'apparaît dans aucun match enregistré.");
  return h('div.rows', rows.slice(0, 60).map((r) => h('a.m-row', { href: link(`match/${r.m.id}`), class: r.g.win ? 'win' : 'loss', style: { gridTemplateColumns: '5px auto 1fr auto' } },
    h('i'), champIcon(r.p.champ, 42),
    h('span.m-t', h('b', r.m.opp?.name || 'Adversaire inconnu'), h('small', `${typeLabel(r.m.type)} · ${f.day(r.m.at)}`)),
    h('span.m-s', h('strong', { style: { fontSize: '18px' } }, [r.p.k, r.p.d, r.p.a].map((v) => (isNum(v) ? v : '–')).join(' / ')), h('small', [r.g.win ? 'Victoire' : 'Défaite', r.p.mvp].filter(Boolean).join(' · '))))));
}

function followTab(p) {
  const notes = list('notes', (n) => n.personId === p.id).sort((a, b) => b.createdAt - a.createdAt);
  const canWrite = can('notes', followedIn(p));
  const goals = notes.filter((n) => n.kind === 'goal');
  const rest = notes.filter((n) => n.kind !== 'goal');
  return [
    canWrite && h('div.btns', btn('Ajouter un retour', { icon: 'note', onclick: () => noteSheet(null, { kind: 'note', personId: p.id }) }), btn('Fixer un objectif', { icon: 'target', onclick: () => noteSheet(null, { kind: 'goal', personId: p.id }) })),
    goals.length > 0 && section('Objectifs', null, goals.map((n) => noteCard(n, { inPerson: true }))),
    rest.length > 0 && section('Retours', null, rest.map((n) => noteCard(n, { inPerson: true }))),
    !notes.length && empty('target', 'Rien pour le moment', isMe(p.id) ? 'Les retours de ton coach et tes objectifs apparaîtront ici.' : 'Aucun retour ni objectif que tu puisses voir.'),
  ];
}

// Haut de la fiche : qui c'est, son équipe, ses contacts
export function identity(p) {
  const isPlayer = p.kind === 'player';
  return h('div.hero',
    h('div.who', avatar(p, 72), h('div', h('h2', p.name),
      h('div.inline', { style: { gap: '7px' } }, isPlayer ? [p.lane && lane(p.lane, 18), h('span.lead', laneOf(p.lane)?.long || 'Voie à définir')] : h('span.lead', p.job || 'Staff')),
      h('div.inline', { style: { gap: '6px' } }, (p.teamIds || []).map((t) => team(t) && tag(`${team(t).name}${isPlayer && coachesIn(p, t) ? (playsIn(p, t) ? ' · joueur et coach' : ' · coach') : ''}`)), p.status && p.status !== 'main' && tag(PLAYER_STATUS.find((x) => x.id === p.status)?.label), p.rank && tag(p.rank, 'silver')))),
    h('div.btns',
      p.wrLink && btn('Voir dans Wild Rift', { kind: 'red', small: true, icon: 'external', onclick: () => web.openUrl(p.wrLink) }),
      !p.wrLink && isMe(p.id) && can('self') && btn('Lier mon compte Wild Rift', { kind: 'red', small: true, icon: 'link', onclick: () => linkSheet(p) }),
      p.riotId && btn(p.riotId, { small: true, icon: 'copy', title: 'Copier le Riot ID', onclick: () => copyText(p.riotId, 'Riot ID copié') }),
      p.discord && btn(p.discord, { small: true, icon: 'copy', title: 'Copier le Discord', onclick: () => copyText(p.discord, 'Discord copié') })),
    p.bio && h('p.prose', p.bio));
}

export function Person({ id }, { refresh }) {
  const p = person(id);
  if (!p) return { title: 'Fiche', body: empty('user', 'Fiche introuvable', 'Elle a peut-être été supprimée.', btn('Voir les équipes', { onclick: () => go('equipes', { replace: true }) })) };
  const st = ui(`person:${id}`, { tab: 'stats', days: 0, type: '', metric: 'kda' });
  const edit = canEditPerson(p);
  const manage = can('people', p.teamIds?.length ? p.teamIds : '');
  const isPlayer = p.kind === 'player';
  const tabs = isPlayer ? [{ id: 'stats', label: 'Stats' }, { id: 'champs', label: 'Champions' }, { id: 'games', label: 'Matchs' }, { id: 'follow', label: 'Suivi' }] : [];
  const url = wrstatsUrl(p.riotId, state.settings.region);

  const actions = edit && iconBtn('more', 'Actions', () => menu(p.name, [
    { icon: 'edit', label: isMe(p.id) ? 'Modifier ma fiche' : 'Modifier la fiche', run: () => personSheet(p) },
    { icon: 'link', label: p.wrLink ? 'Changer le lien Wild Rift' : 'Lier le compte Wild Rift', run: () => linkSheet(p) },
    pastAction(p),
    manage && p.status === 'inactive' && { icon: 'check', label: 'Remettre actif', run: () => { save('people', { id, status: 'main' }); toast(`${p.name} est de nouveau ${isPlayer ? 'titulaire' : 'dans le staff'}`, { kind: 'good' }); } },
    manage && p.status !== 'inactive' && { icon: 'offline', label: 'Passer en inactif', run: () => { save('people', { id, status: 'inactive' }); toast(`${p.name} est inactif`); } },
    ...accountActions(accountOf(p)),
    manage && { icon: 'trash', label: 'Supprimer la fiche', danger: true, run: async () => {
      const n = rowsOf(gamesOf(matches()), id).length;
      const account = accountOf(p);
      let cut = true;
      const what = n ? `Ses ${f.plural(n, 'partie')} resteront dans les stats de l'équipe, sous le nom « Ancien membre ». Pour garder ses stats, passe-le plutôt en inactif.` : 'Sa fiche disparaîtra pour toute l’équipe.';
      const text = account ? h('div.stack', h('p.lead', what), toggle('Déconnecter aussi son compte', cut, (v) => { cut = v; }, { hint: 'Sinon, il ouvre encore le site du club.' }))
        : p.uid && !isMe(id) && !isAdmin() ? `${what} Son compte, lui, ouvre encore le site : un admin peut le déconnecter.` : what;
      if (!(await ask({ title: `Supprimer ${p.name} ?`, danger: true, ok: 'Supprimer', text }))) return;
      if (account && cut) dropAccount(account);
      remove('people', id);
      toast('Fiche supprimée');
      back('equipes');
    } },
  ]));

  return {
    title: p.name, wide: true,
    actions,
    body: split([
      ['b', identity(p)],
      ['b', isPlayer && soloCard(p, get('solo', id), url)],
      ['a', tabs.length > 0 && segment(tabs, st.tab, (v) => { st.tab = v; refresh(); }, 'Partie de la fiche')],
      ['a', isPlayer && (st.tab === 'champs' ? champsTab(p) : st.tab === 'games' ? gamesTab(p) : st.tab === 'follow' ? followTab(p) : statsTab(p, st, refresh))],
      ['a', !isPlayer && [followTab(p), pastSection(p)]],
    ], { flip: true }),
  };
}
