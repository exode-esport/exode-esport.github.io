// Aide de draft : qui prendre, qui bannir, ce que l'adversaire va sûrement prendre, quoi acheter. Les calculs sont dans core/draft.js et core/build.js.
import { h, mount } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, teams, team, players, matches, watched, can, myPerson } from '../core/store.js';
import { save } from '../core/backend.js';
import { LANES } from '../core/constants.js';
import { champ, champName, champions, searchChampions } from '../core/champions.js';
import { loadGame, loadPros, prosNow, allItems, item, itemName, gameVersion, gameDate } from '../core/game-data.js';
import { proGames, ownGames, versions, learn, advise, bestTeams, tiers, banList, record, itemsAgainst, rate, shape, taken } from '../core/draft.js';
import { advice } from '../core/build.js';
import { pref } from '../core/kv.js';
import { home } from '../core/web.js';
import * as f from '../core/format.js';
import { section, btn, iconBtn, field, input, select, sheet, toast, empty, tag, tile, split, champIcon, itemIcon, lane, shareText } from '../ui/kit.js';
import { versus, table } from '../ui/charts.js';
import { ui, go } from '../app.js';
import { favourites } from './common.js';

const AT = ['à la voie du Baron', 'en jungle', 'au milieu', 'à la voie du Dragon', 'en support'];
const five = () => Array(5).fill(null);
const blank = () => ({ us: five(), them: five(), ub: [], tb: [], gone: [] });
const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);
const names = (ids) => and(ids.map(champName));
const of = (name) => (/^[aeiouyàâéèêîôù]/i.test(name) ? `d’${name}` : `de ${name}`);
const ofAll = (ids) => and(ids.map((c) => of(champName(c))));
const share = (x) => (x >= 0.995 ? '99 %' : x >= 0.0095 ? f.pct(x) : 'moins de 1 %');

/* ---------- La draft dans une adresse ---------- */

// nous, eux, nos bans, leurs bans, déjà joués : champions séparés par des points, listes par des tildes
const write = (d) => [d.us, d.them, d.ub, d.tb, d.gone].map((l) => l.map((c) => c || '').join('.')).join('~');
function read(text) {
  const l = String(text || '').split('~').map((x) => x.split('.').map((c) => (/^[\p{L}\p{N}-]{1,30}$/u.test(c) ? c : null)));
  const seen = new Set();
  const once = (c) => (c && !seen.has(c) ? (seen.add(c), c) : null);
  const picks = (x) => five().map((_, v) => once(x?.[v]));
  const bans = (x, max) => (x || []).map(once).filter(Boolean).slice(0, max);
  return { us: picks(l[0]), them: picks(l[1]), ub: bans(l[2], 5), tb: bans(l[3], 5), gone: bans(l[4], 60) };
}

/* ---------- Les parties retenues ---------- */

const SOURCES = [{ id: 'all', label: 'Pros et nos matchs' }, { id: 'pro', label: 'Pros seulement' }, { id: 'own', label: 'Nos matchs seulement' }];
const DAYS = [{ id: '14', label: '2 dernières semaines' }, { id: '30', label: '30 derniers jours' }, { id: '90', label: '3 derniers mois' }];
const before = (n) => f.toDateInput(Date.now() - n * 864e5);
const dayText = (j) => { const d = new Date(`${j}T12:00:00`); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); };

let cache = { key: '' };
function study(st) {
  const own = [...matches(st.team || undefined), ...watched()];
  const key = [st.src, st.span, st.from, st.to, st.team, prosNow()?.parties.length, prosNow()?.vu, own.length, Math.max(0, ...own.map((m) => m.updatedAt || 0)), gameVersion(), champions().length].join('|');
  if (cache.key === key) return cache;
  const all = [...(st.src === 'own' ? [] : proGames(prosNow())), ...(st.src === 'pro' ? [] : ownGames(matches(st.team || undefined), watched()))];
  const V = versions(all, gameVersion() && { v: gameVersion(), j: gameDate() });
  const from = st.span === 'dates' ? st.from : DAYS.some((x) => x.id === st.span) ? before(st.span) : '';
  const games = all.filter((x) => (st.span[0] === 'v' ? V.of(x) === st.span.slice(1) : x.j >= from && (st.span !== 'dates' || !st.to || x.j <= st.to)));
  const M = learn(games, champions().map((c) => c.id), (id) => champ(id)?.is);
  const known = new Map();
  cache = {
    key, all, games, versions: V, M, tiers: [0, 1, 2, 3, 4].map((v) => tiers(M, v)),
    of(id, v) { const k = `${id} ${v}`; if (!known.has(k)) known.set(k, record(games, id, v)); return known.get(k); },
  };
  return cache;
}

/* ---------- Morceaux ---------- */

const badge = (t) => t && h('b.tier', { class: `t${t[0]}${t[1] ? 'p' : ''}`, title: 'De S+, le plus pris et banni, à C' }, t);
const tone = (t) => (!t || t.k < 5 ? 'few' : rate(t) >= 0.55 ? 'good' : rate(t) <= 0.45 ? 'bad' : '');
// « 62 % (13) » : victoires, et sur combien de parties
const won = (t) => h('span.won', { class: tone(t) }, t?.k ? [h('b', f.pct(rate(t))), h('small', `(${t.k})`)] : h('b', '–'));
const faces = (label, ids, get) => ids.length > 0 && h('div.dr-vs', h('small', label), h('div', ids.map((c) => h('span', { title: `${champName(c)} : ${get(c)?.k ? `${get(c).w} victoires sur ${get(c).k}` : 'jamais vu ensemble'}` }, champIcon(c, 26), won(get(c))))));

const KIND = {
  heal: (w) => `Réduit les soins ${ofAll(w)}`, shield: (w) => `Casse les boucliers ${ofAll(w)}`, thick: (w) => `Perce ${names(w)}, qui ${w.length > 1 ? 'encaissent' : 'encaisse'} beaucoup`,
  magic: (w) => `Contre les dégâts magiques ${ofAll(w)}`, blade: (w) => `Contre les dégâts physiques ${ofAll(w)}`, lock: (w) => `Contre les contrôles ${ofAll(w)}`, jump: (w) => `Te protège ${ofAll(w)}`,
};
const why = (l) => l.map(({ kind, who }) => KIND[kind](who.map((c) => c.i))).join('. ');

// Pourquoi ce champion ici, du plus important au moins important : [{ t: texte, v: poids, bad }]
function reasons(S, x, v, d, holder) {
  const r = S.of(x.id, v);
  const out = [];
  const say = (v_, t, bad) => out.push({ v: v_, t, bad });
  d.us.forEach((a, u) => { const t = a && r.mates.get(a); if (t?.n > 2 && x.why.along[u] > 0.15) say(x.why.along[u], `Plus pris que d’habitude avec ${champName(a)} : ${t.n} fois`); });
  d.them.forEach((a, u) => { const t = a && r.foes.get(a); if (t?.n > 2 && x.why.against[u] > 0.15) say(x.why.against[u] + (u === v ? x.why.duel : 0), `Plus pris que d’habitude contre ${champName(a)} : ${t.n} fois`); });
  const lineFoe = d.them[v] && r.duel.get(d.them[v]);
  if (lineFoe?.k > 3 && Math.abs(rate(lineFoe) - 0.5) > 0.1) say(0.3, `Face à ${champName(d.them[v])} sur la voie : ${f.plural(lineFoe.w, 'victoire')} sur ${lineFoe.k}`, rate(lineFoe) < 0.5);
  if (r.k > 5 && Math.abs(x.why.won) > 0.2) say(Math.abs(x.why.won), `${x.why.won > 0 ? 'Gagne plus que prévu' : 'Gagne moins que prévu'} : ${r.w} victoires sur ${r.k}`, x.why.won < 0);
  const here = d.us.filter((c, u) => c && u !== v).map((c) => champ(c)?.is).filter(Boolean);
  const mag = here.reduce((t, c) => t + c.mag, 0) / (here.length || 1);
  const is = champ(x.id)?.is;
  if (here.length > 1 && is && mag < 30 && is.mag > 60) say(0.4, 'Apporte les dégâts magiques qui manquent à l’équipe');
  if (here.length > 1 && is && mag > 65 && is.mag < 40) say(0.4, 'Apporte les dégâts physiques qui manquent à l’équipe');
  if (x.why.hold && here.length > 1) say(0.45, 'Encaisse : personne d’autre ne le fait dans l’équipe');
  if (holder?.pool.has(x.id)) say(0.35, `${holder.name} le joue`);
  const t = S.tiers[v].get(x.id);
  if (r.n) say(0.25, `${t ? `Pris ou banni dans ${f.pct(t.pros)} des parties où il est disponible` : `Pris ${r.n} fois`}`);
  else say(1, t ? `Presque toujours banni : ${r.bans} fois sur ${r.games}` : `Jamais pris ${AT[v]} dans ces parties`, !t);
  return out.sort((a, b) => b.v - a.v);
}

/* ---------- Fenêtres ---------- */

const pairsTable = (map, label, min) => {
  const list = [...map].filter(([, t]) => t.n >= min).sort((a, b) => b[1].n - a[1].n || (rate(b[1]) ?? 0) - (rate(a[1]) ?? 0)).slice(0, 12);
  return list.length ? h('div.card.flush', table([
    { label, get: ([c]) => h('span.dr-td', champIcon(c, 28), champName(c)) },
    { label: 'Parties', num: true, get: ([, t]) => f.int(t.n) },
    { label: 'Victoires', num: true, get: ([, t]) => h('span.won', { class: tone(t) }, h('b', t.k ? f.pct(rate(t)) : '–')) },
  ], list)) : h('p.muted', 'Pas encore de parties.');
};
// asIs : déjà trié
const itemsTable = (map, asIs) => h('div.card.flush', table([
  { label: 'Objet', get: ([o]) => h('span.dr-td', itemIcon(o, 28), itemName(o)) },
  { label: 'Parties', num: true, get: ([, t]) => f.int(t.n) },
  { label: 'Victoires', num: true, get: ([, t]) => h('span.won', { class: tone(t) }, h('b', t.k ? f.pct(rate(t)) : '–')) },
], asIs ? [...map] : [...map].filter(([o]) => item(o)?.k !== 'c').sort((a, b) => b[1].n - a[1].n).slice(0, 12)));
const NO_ITEMS = 'Les objets sont lus sur les captures ajoutées à partir de maintenant : leurs victoires arriveront avec vos prochains matchs.';
const FAMILY = { tank: 'Tank', com: 'Combattant', ass: 'Assassin', tir: 'Tireur', mage: 'Mage', sout: 'Support' };

// v : voie regardée, ou null pour celle où il est le plus joué
function champSheet(S, id, v, { d, x, holder, choose } = {}) {
  const all = S.of(id, null);
  const at = v ?? (all.n ? all.lanes.indexOf(all.lanes.reduce((a, b) => (b.n > a.n ? b : a))) : null);
  const r = at === null ? all : S.of(id, at);
  const is = champ(id)?.is;
  const mine = players().filter((p) => p.status !== 'inactive' && ((p.pool || []).some((c) => c.id === id) || favourites(p.id).includes(id)));
  const t = at !== null && S.tiers[at].get(id);
  const l = sheet({
    title: champName(id), cls: 'mid', tall: true,
    body: h('div.stack-l',
      h('div.who', champIcon(id, 64), h('div', h('div.inline', t && badge(t.tier), is && tag(FAMILY[is.f]), is && tag(is.mag >= 60 ? 'Dégâts magiques' : is.mag > 30 ? 'Dégâts mixtes' : 'Dégâts physiques'), champ(id)?.gone && tag('Plus dans le jeu', 'bad')),
        h('small', at === null ? 'Jamais pris dans ces parties' : `Chiffres ${AT[at]}`))),
      h('div.tiles.four', tile('Parties', f.int(r.n)), tile('Victoires', r.k ? f.pct(rate(r)) : '–', { sub: r.k ? `${r.w} sur ${r.k}` : '' }), tile('Banni', r.games ? f.pct(r.bans / r.games) : '–', { sub: 'des parties' }), tile('Dernière fois', r.last ? dayText(r.last) : '–')),
      all.lanes.filter((y) => y.n).length > 1 && h('div.inline', all.lanes.map((y, u) => y.n > 0 && h('span.inline.nowrap', { style: { gap: '5px' } }, lane(LANES[u].id, 18), h('small', f.plural(y.n, 'partie'))))),
      x && d && section('Dans ce draft', null, h('ul.dr-why', reasons(S, x, v, d, holder).map((y) => h('li', { class: y.bad && 'bad' }, y.t)))),
      mine.length > 0 && h('p.lead', `Chez nous : ${and(mine.map((p) => p.name))}.`),
      r.n > 0 && h('div.cols.stack-l', section('Avec lui', null, pairsTable(r.mates, 'Allié', 1)), section('Contre lui', null, pairsTable(r.foes, 'Adversaire', 1))),
      r.fast.k > 0 && r.slow.k > 0 && section('Selon la durée', null, h('div.tiles', [[`Moins de ${r.middle / 60} min`, r.fast], [`${r.middle / 60} min et plus`, r.slow]].map(([label, y]) => tile(label, f.pct(rate(y)), { sub: `${y.w} sur ${y.k}` })))),
      section('Objets', null, r.items.size ? itemsTable(r.items) : h('p.muted', NO_ITEMS)),
      h('p.muted', 'Moins de 5 parties : trop peu pour conclure, le pourcentage est en gris.')),
    foot: choose ? btn('Choisir', { kind: 'red', block: true, onclick: () => { l.close(); choose(); } }) : null,
  });
}

function compareSheet(S, a, b, v, d, choose) {
  const [ra, rb] = [a, b].map((x) => S.of(x.id, v));
  const [ta, tb] = [a, b].map((x) => S.tiers[v].get(x.id)?.pros || 0);
  const sum = (x, key) => x.why[key].reduce((t, y) => t + y, 0);
  const plus = (y) => Math.max(0, 5 + 3 * y); // 5 : comme d'habitude
  const mark = (y) => (y > 0.15 ? 'mieux' : y < -0.15 ? 'moins' : 'pareil');
  const row = (label, x, y, tx = f.pct(x), ty = f.pct(y)) => ({ label, a: x, b: y, ta: tx, tb: ty });
  const all = (x, r, list, key) => { const t = list.filter(Boolean).map((c) => r[key].get(c)).filter((y) => y?.k); return { w: t.reduce((s, y) => s + y.w, 0), k: t.reduce((s, y) => s + y.k, 0) }; };
  const [fa, fb] = [ra, rb].map((r) => all(null, r, d.them, 'foes'));
  const [ma, mb] = [ra, rb].map((r) => all(null, r, d.us, 'mates'));
  const pair = (p) => (p.k ? f.pct(p.w / p.k) : '–');
  const on = (x, y) => ` (${x.k} et ${f.plural(y.k, 'partie')})`;
  const l = sheet({
    title: `${champName(a.id)} ou ${champName(b.id)}`, cls: 'mid',
    body: h('div.stack-l',
      h('div.dr-duo', [a, b].map((x) => h('div', champIcon(x.id, 72), h('b', champName(x.id)), h('small', `${share(x.share)} des équipes`)))),
      versus([
        row('Équipes qui le prendraient ici', a.share, b.share, share(a.share), share(b.share)),
        row('Pris ou banni, quand il est disponible', ta, tb),
        row(`Victoires à cette voie${on(ra, rb)}`, rate(ra), rate(rb), pair(ra), pair(rb)),
        d.us.some((c, u) => c && u !== v) && row(`Victoires avec ces alliés${on(ma, mb)}`, ma.k ? ma.w / ma.k : null, mb.k ? mb.w / mb.k : null, pair(ma), pair(mb)),
        d.them.some(Boolean) && row(`Victoires contre ces adversaires${on(fa, fb)}`, fa.k ? fa.w / fa.k : null, fb.k ? fb.w / fb.k : null, pair(fa), pair(fb)),
        d.us.some((c, u) => c && u !== v) && row('Avec ces alliés, pris plus ou moins que d’habitude', plus(sum(a, 'along')), plus(sum(b, 'along')), mark(sum(a, 'along')), mark(sum(b, 'along'))),
        d.them.some(Boolean) && row('Contre ces adversaires, pris plus ou moins', plus(sum(a, 'against') + a.why.duel), plus(sum(b, 'against') + b.why.duel), mark(sum(a, 'against') + a.why.duel), mark(sum(b, 'against') + b.why.duel)),
      ].filter(Boolean), champName(a.id), champName(b.id))),
    foot: choose ? [a, b].map((x) => btn(champName(x.id), { kind: x === a ? 'red' : '', onclick: () => { l.close(); choose(x.id); } })) : null,
  });
}

/* ---------- La page ---------- */

export function Draft({ etat }, { refresh }) {
  const st = ui('draft', { d: null, v: null, at: null, q: '', only: null, mine: false, more: 0, plan: 0, buy: null, undo: [], team: null, ...pref.get('draftSet') });
  if (!st.src) Object.assign(st, { src: 'all', span: 'all', from: '', to: '' });
  if (etat) { // lien reçu : il remplace la draft en cours, qu'« Annuler » rend
    const old = pref.get('draft', '');
    st.d = read(etat); st.at = null; st.undo = old && old !== write(st.d) ? [old] : [];
    pref.set('draft', write(st.d)); setTimeout(() => go('draft', { replace: true }));
  }
  st.d ||= read(pref.get('draft', ''));
  if (allItems().length) { // un lien mal copié : seuls les vrais champions restent
    const real = (l) => l.filter((c) => champ(c));
    Object.assign(st.d, { us: st.d.us.map((c) => (champ(c) ? c : null)), them: st.d.them.map((c) => (champ(c) ? c : null)), ub: real(st.d.ub), tb: real(st.d.tb), gone: real(st.d.gone) });
  }
  const me = myPerson();
  if (st.team === null || (st.team && !team(st.team))) st.team = state.team || me?.teamIds?.find((t) => team(t)) || '';
  st.v ??= LANES.findIndex((l) => l.id === me?.lane); // −1 : toutes les voies (coach)
  const start = () => ({ side: 'us', kind: 'pick', i: Math.max(0, st.v) });
  st.at ||= start();
  const { d } = st;

  // « Tout le club » avec plusieurs équipes : pas de noms, ils seraient mélangés
  const holders = LANES.map((l) => { if (!st.team && teams().length > 1) return null; const p = players(st.team || undefined).find((x) => x.lane === l.id && x.status !== 'inactive'); return p ? { name: p.name, pool: new Set([...(p.pool || []).map((c) => c.id), ...favourites(p.id)]) } : null; });
  const keep = () => { pref.set('draft', write(d)); pref.set('draftSet', { src: st.src, span: st.span, from: st.from, to: st.to, v: st.v, team: st.team }); };
  const waiting = !prosNow() && st.src !== 'own';

  /* Changer la draft */
  const change = (fn) => { st.undo = [...st.undo, write(d)].slice(-30); fn(); st.q = ''; st.more = 0; st.plan = 0; st.wide = false; keep(); draw(); };
  const restore = (text) => { Object.assign(d, read(text)); keep(); draw(); };
  const freeLane = (side, from) => [1, 2, 3, 4, 5].map((k) => (from + k) % 5).find((v) => !d[side][v]);
  const bansOf = (side) => (side === 'us' ? d.ub : d.tb);

  let tapped = 0;
  function put(id) {
    const now = window.event?.timeStamp || performance.now(); // l'heure de l'appui lui-même : un appareil lent le traite en retard
    if (now - tapped < 300) return; // double appui : la liste a déjà changé sous le doigt
    tapped = now;
    const { side, kind, i } = st.at;
    if (kind === 'ban') {
      if (taken(d).has(id)) { toast(`${champName(id)} est déjà pris ou banni`); return; }
      if (bansOf(side).length >= 5) { toast('Les 5 bans sont déjà posés'); return; }
      change(() => { bansOf(side).push(id); if (bansOf(side).length === 5) { const other = side === 'us' ? 'them' : 'us'; st.at = bansOf(other).length < 5 ? { side: other, kind, i: 0 } : d.us[start().i] ? { ...start(), i: freeLane('us', start().i) ?? start().i } : start(); } });
      return;
    }
    const old = d[side].indexOf(id);
    if (old < 0 && taken(d).has(id)) { toast(`${champName(id)} est déjà pris ou banni`); return; }
    change(() => {
      if (old >= 0) d[side][old] = d[side][i]; // il change de voie
      d[side][i] = id;
      const other = side === 'us' ? 'them' : 'us';
      const next = freeLane(side, i);
      const turn = next === undefined ? freeLane(other, 4) : next;
      if (turn !== undefined) st.at = { side: next === undefined ? other : side, kind, i: turn };
    });
  }
  const clear = (side, kind, i) => change(() => { if (kind === 'ban') bansOf(side).splice(i, 1); else d[side][i] = null; st.at = { side, kind, i: kind === 'ban' ? 0 : i }; });
  const focus = (at) => { st.at = at; st.q = ''; st.more = 0; st.only = null; st.wide = false; draw(); };

  /* Zones redessinées à chaque choix */
  const zone = { us: h('section.dr-team.us'), them: h('section.dr-team.them'), pool: h('div.dr-list'), head: h('div.dr-head'), gone: h('div'), below: h('div.dr-below') };

  function drawTeam(side) {
    const list = d[side];
    const bans = bansOf(side);
    const here = (kind, i) => st.at.side === side && st.at.kind === kind && (kind === 'ban' || st.at.i === i);
    mount(zone[side],
      h('header', h('h2', side === 'us' ? 'Notre équipe' : 'Adversaires'), h('small', `${list.filter(Boolean).length}/5`), h('div.dr-bans', { role: 'group', 'aria-label': side === 'us' ? 'Nos bans' : 'Leurs bans' }, [0, 1, 2, 3, 4].map((i) => h('button', {
        class: [bans[i] && 'full', here('ban', i) && (bans[i] ? '' : i === bans.length) && 'on'], 'aria-label': bans[i] ? `${champName(bans[i])}, banni : enlever` : 'Ajouter un ban',
        onclick: () => (bans[i] ? clear(side, 'ban', i) : focus({ side, kind: 'ban', i: 0 })),
      }, bans[i] ? champIcon(bans[i], 34, { dim: true }) : icon('ban', 16))))),
      h('div.dr-picks', LANES.map((l, v) => h('div.dr-slot', { class: [here('pick', v) && 'on', list[v] && 'full'] },
        h('button.dr-seat', { 'aria-pressed': String(here('pick', v)), 'aria-label': `${l.label} : ${list[v] ? champName(list[v]) : 'à choisir'}`, onclick: () => focus({ side, kind: 'pick', i: v }) },
          champIcon(list[v], 46, { add: true }),
          h('span.dr-name', h('b', list[v] ? champName(list[v]) : l.label), h('small', lane(l.id, 14), h('span', side === 'us' ? (v === st.v && me ? 'Toi' : holders[v]?.name || l.label) : list[v] ? l.label : 'Inconnu')))),
        list[v] && h('button.dr-x', { 'aria-label': `Retirer ${champName(list[v])}`, onclick: () => clear(side, 'pick', v) }, icon('x', 14))))));
  }

  const S = () => study(st);
  const sideWord = () => (st.at.side === 'us' ? 'Notre équipe' : 'Adversaires');

  // Liste du moment : pour une voie, du plus au moins probable ; pour un ban, du plus au moins utile
  function candidates() {
    const s = S();
    if (st.at.kind === 'ban') return banList(s.M, d, { side: st.at.side });
    const fits = st.mine && st.at.side === 'us' && holders[st.at.i]?.pool.size ? (id) => holders[st.at.i].pool.has(id) : undefined;
    return advise(s.M, d, st.at.i, { side: st.at.side, fits });
  }

  function drawPool(list) {
    const s = S();
    const ban = st.at.kind === 'ban';
    const v = st.only ?? (ban ? null : st.at.i);
    const order = new Map(list.map((x, i) => [x.id, i]));
    const gone = taken(d);
    const found = st.q ? searchChampions(st.q) : champions().filter((c) => st.only === null || s.M.pick[st.only][s.M.at.get(c.id)] > 0 || c.lanes?.includes(LANES[st.only].id));
    const all = [...found].sort((a, b) => (gone.has(a.id) - gone.has(b.id)) || (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
    st.first = all.find((c) => !gone.has(c.id))?.id;
    zone.pool.classList.toggle('dr-all', !!(st.wide || st.q));
    more.hidden = !!(st.wide || st.q) || all.length <= 15;
    mount(zone.pool, all.length ? all.map((c) => h('button.champ-c', { class: gone.has(c.id) && 'taken', onclick: () => put(c.id), 'aria-label': `${ban ? 'Bannir' : 'Choisir'} ${c.name}` },
      h('span.dr-pic', champIcon(c.id, 48), badge(v === null ? s.best.get(c.id) : s.tiers[v].get(c.id)?.tier)), h('small', c.name))) : h('p.muted.grid-h', `Aucun champion ne correspond à « ${st.q} ».`));
  }

  function drawHead() {
    const ban = st.at.kind === 'ban';
    const p = !ban && st.at.side === 'us' ? holders[st.at.i] : null;
    mount(zone.head,
      h('p.dr-now', h('b', ban ? `${sideWord()} · Ban ${Math.min(5, bansOf(st.at.side).length + 1)}` : `${sideWord()} · ${LANES[st.at.i].label}`), h('small', `${[...d.us, ...d.them].filter(Boolean).length} champions sur 10`)),
      h('div.dr-tools',
        h('div.dr-lanes', { role: 'group', 'aria-label': 'Filtrer par voie' }, [null, 0, 1, 2, 3, 4].map((v) => h('button', { class: st.only === v && 'on', 'aria-pressed': String(st.only === v), 'aria-label': v === null ? 'Toutes les voies' : LANES[v].long, title: v === null ? 'Toutes les voies' : LANES[v].long, onclick: () => { st.only = v; drawHead(); drawPool(candidates()); } }, v === null ? 'Tous' : lane(LANES[v].id, 19)))),
        h('button.chip', { class: ban && 'on', 'aria-pressed': String(ban), onclick: () => focus(ban ? { side: st.at.side, kind: 'pick', i: freeLane(st.at.side, 4) ?? 0 } : { side: st.at.side, kind: 'ban', i: 0 }) }, icon('ban', 16), h('span', 'Bannir')),
        p?.pool.size > 0 && h('button.chip', { class: st.mine && 'on', 'aria-pressed': String(st.mine), onclick: () => { st.mine = !st.mine; draw(); } }, h('span', `Champions ${of(p.name)}`))));
  }

  const choose = (id) => () => put(id);
  // « Choisir », ou « Choisi » pour celui qui est déjà à cette place
  const pick = (id, main) => { const there = st.at.kind === 'pick' && d[st.at.side][st.at.i] === id; return btn(there ? 'Choisi' : st.at.kind === 'ban' ? 'Bannir' : 'Choisir', { small: true, kind: main && !there ? 'red' : '', disabled: there, onclick: choose(id) }); };

  // Les trois premiers en grand, les autres en liste
  function advicePart(list) {
    const s = S();
    const ban = st.at.kind === 'ban';
    const v = st.at.i;
    const us = st.at.side === 'us';
    const s_ = us ? d : { ...d, us: d.them, them: d.us }; // vu de leur côté
    const holder = us && !ban ? holders[v] : null;
    const title = ban ? (us ? 'Qui bannir' : 'Ce qu’ils vont sûrement bannir') : us ? `Qui prendre ${AT[v]}` : `Ce qu’ils vont sûrement prendre ${AT[v]}`;
    if (!list.length) return section(title, null, empty('draft', st.mine ? 'Aucun de ses champions n’est disponible' : 'Aucune partie à étudier', st.mine ? '' : 'Choisis une autre période ou une autre source.', st.mine && btn('Voir tous les champions', { onclick: () => { st.mine = false; draw(); } })));
    const mates = ban ? [] : s_.us.filter((c, u) => c && u !== v);
    const foes = ban ? [] : s_.them.filter(Boolean);
    const used = [mates.length && f.plural(mates.length, 'allié'), foes.length && f.plural(foes.length, 'adversaire')].filter(Boolean);
    const sheetOf = (x) => () => champSheet(s, x.id, ban ? null : v, { d: s_, x: ban ? null : x, holder, choose: choose(x.id) });
    const banText = (x) => [x.ban > 0.03 && `Banni dans ${f.pct(x.ban)} des parties`, x.take > 0.03 && `${us ? 'Ils le prendraient' : 'Vous le prendriez'} à ${share(x.take)}${[...d.us, ...d.them].some(Boolean) ? ` ${AT[x.v]}` : ''}`].filter(Boolean);
    const big = (x, i) => h('article.card.dr-card', { class: !i && 'dr-best' },
      h('button.dr-card-h', { onclick: sheetOf(x), 'aria-label': `${champName(x.id)} : tous les chiffres` }, champIcon(x.id, 60),
        h('span.dr-card-n', h('small.dr-rang', i ? `${i + 1}e choix` : ban || us ? 'Meilleur choix' : 'Le plus probable'), h('b', champName(x.id), badge(ban ? s.best.get(x.id) : s.tiers[v].get(x.id)?.tier)),
          !ban && h('span.dr-pc', h('strong', share(x.share)), h('small', ' des équipes')))),
      ban ? h('ul.dr-why', banText(x).map((t) => h('li', t))) : [
        faces('Contre', s_.them.filter(Boolean), (c) => (c === s_.them[v] ? s.of(x.id, v).duel : s.of(x.id, v).foes).get(c)),
        faces('Avec', mates, (c) => s.of(x.id, v).mates.get(c)),
        h('ul.dr-why', reasons(s, x, v, s_, holder).slice(0, 3).map((y) => h('li', { class: y.bad && 'bad' }, y.t)))],
      h('div.btns', pick(x.id, !i), !ban && btn('Comparer', { small: true, onclick: () => compareSheet(s, list[i ? 0 : 1] ? (i ? list[0] : x) : x, i ? x : list[1], v, s_, put) })));
    return section(title, null,
      h('p.muted', ban ? 'D’après les bans des parties retenues et ce que l’autre équipe a envie de prendre.' : `Part des équipes qui le prendraient dans cette situation${used.length ? `, avec ${used.join(' et ')} pris en compte` : ''}.`),
      h('div.dr-cards', list.slice(0, 3).map(big)));
  }

  // Les suivants, en liste
  function restPart(list) {
    const s = S();
    const ban = st.at.kind === 'ban';
    const v = st.at.i;
    const d_ = st.at.side === 'us' ? d : { ...d, us: d.them, them: d.us };
    const shown = 3 + 7 + st.more;
    const rest = list.slice(3, shown);
    const line = (x, i) => h('div.dr-row', h('button.dr-row-m', { onclick: () => champSheet(s, x.id, ban ? null : v, { d: d_, x: ban ? null : x, holder: st.at.side === 'us' && !ban ? holders[v] : null, choose: choose(x.id) }) }, h('small.dr-rank', String(i + 4)), champIcon(x.id, 38),
      h('span.bars-m', h('span.bars-l', h('b', champName(x.id)), badge(ban ? s.best.get(x.id) : s.tiers[v].get(x.id)?.tier), !ban && s.of(x.id, v).k > 0 && h('small.dr-rec', `${s.of(x.id, v).w} V – ${s.of(x.id, v).k - s.of(x.id, v).w} D`)), h('span.track', h('i', { style: { width: `${Math.max(1.5, (100 * (ban ? x.score : x.share)) / (ban ? Math.max(1, list[0].score) : list[0].share))}%` } }))),
      h('span.bars-v', ban ? f.pct(Math.min(1, x.score)) : share(x.share).replace('moins de ', '< '))),
    pick(x.id));
    return rest.length > 0 && section('Les suivants', null, h('div.rows', rest.map(line)),
      list.length > shown && btn(`Voir ${Math.min(20, list.length - shown)} champions de plus`, { small: true, kind: 'plain', onclick: () => { st.more += 20; draw(); } }));
  }

  function nextPart() {
    const s = S();
    const open = [0, 1, 2, 3, 4].filter((v) => !d.them[v]);
    if (!open.length || !s.games.length) return null;
    return section('Leurs prochains choix', null, h('div.rows', open.map((v) => h('button.dr-next', { onclick: () => focus({ side: 'them', kind: 'pick', i: v }), 'aria-label': `Leurs choix probables ${AT[v]}` },
      lane(LANES[v].id, 22), advise(s.M, d, v, { side: 'them' }).slice(0, 4).map((x) => h('span', champIcon(x.id, 36), h('small', share(x.share).replace('moins de ', '< '))))))));
  }

  function banPart() {
    const s = S();
    if (st.at.kind === 'ban' || d.ub.length >= 5 || !s.games.length) return null;
    const list = banList(s.M, d).slice(0, 5);
    return list.length > 0 && section('À bannir', null, h('div.rows', list.map((x) => h('div.dr-row', h('button.dr-row-m', { onclick: () => champSheet(s, x.id, null, {}) }, champIcon(x.id, 38),
      h('span.row-t', h('b', champName(x.id)), h('small', x.ban >= x.take * (1 - x.ban) ? `Banni dans ${f.pct(x.ban)} des parties` : `Ils le prendraient à ${share(x.take)}`))),
    btn('Bannir', { small: true, onclick: () => change(() => { d.ub.push(x.id); }) })))));
  }

  function planPart() {
    const s = S();
    if (!s.games.length || d.us.every(Boolean)) return null;
    const pools = st.mine ? (v, id) => !holders[v]?.pool.size || holders[v].pool.has(id) : undefined;
    const list = bestTeams(s.M, d, { fits: pools });
    if (!list.length || list[0].some((c) => !c)) return null;
    const plan = list[st.plan % list.length];
    const some = d.us.some(Boolean);
    const known = holders.some((p) => p?.pool.size);
    return section(some ? 'La meilleure suite pour nous' : 'La meilleure compo', null, h('div.card.stack',
      h('div.comp', plan.map((c, v) => h('span', h('button', { class: d.us[v] && 'dr-set', 'aria-label': champName(c), onclick: () => champSheet(s, c, v, {}) }, champIcon(c, 48)), h('small', champName(c))))),
      h('small', shapeWords(shape(plan.map((c) => champ(c)?.is)))),
      known && h('button.chip', { class: st.mine && 'on', 'aria-pressed': String(st.mine), style: { justifySelf: 'start' }, onclick: () => { st.mine = !st.mine; st.plan = 0; draw(); } }, h('span', 'Avec les champions de nos joueurs')),
      h('div.btns', btn('Utiliser', { small: true, kind: 'red', onclick: () => change(() => { d.us = [...plan]; }) }), list.length > 1 && btn('Une autre', { small: true, onclick: () => { st.plan += 1; draw(); } }),
        can('drafts', st.team) && btn('Enregistrer', { small: true, onclick: () => { save('drafts', { name: `${champName(plan[1])} et ${champName(plan[2])}`, teamId: st.team || null, picks: plan.map((c, v) => ({ lane: LANES[v].id, champ: c, alt: [] })), enemy: d.them.filter(Boolean), bans: [...d.ub], plan: '' }); toast('Rangée dans « Champions et drafts »', { kind: 'good' }); } }))));
  }

  function shapeWords(x) {
    if (!x) return '';
    const mix = x.mag > 0.68 ? 'surtout des dégâts magiques' : x.phys > 0.68 ? 'surtout des dégâts physiques' : 'dégâts physiques et magiques mélangés';
    return `${f.pct(x.phys)} physiques, ${f.pct(x.mag)} magiques : ${mix}.`;
  }

  function shapePart() {
    const [a, b] = [d.us, d.them].map((l) => shape(l.map((c) => champ(c)?.is)));
    if (!a && !b) return null;
    const row = (label, k) => ({ label, a: a?.[k] ?? null, b: b?.[k] ?? null, ta: a ? `${a[k]}/10` : '–', tb: b ? `${b[k]}/10` : '–' });
    const bar = (name, x) => x && h('div.dr-mix', h('small', name), h('span.dr-mix-b', { role: 'img', 'aria-label': `${f.pct(x.phys)} physiques, ${f.pct(x.mag)} magiques, ${f.pct(x.pure)} bruts` }, [['phys', x.phys], ['mag', x.mag], ['pure', x.pure]].map(([k, v]) => v > 0.005 && h('i', { class: k, style: { width: `${100 * v}%` } }))),
      h('small', `${f.pct(x.phys)} physiques · ${f.pct(x.mag)} magiques${x.pure > 0.02 ? ` · ${f.pct(x.pure)} bruts` : ''}`));
    const notes = []; // [texte, mauvais pour nous]
    if (a?.n > 2) {
      if (a.front < 4) notes.push(['Il vous manque quelqu’un qui encaisse.', true]);
      if (a.engage < 4) notes.push(['Personne ne peut vraiment lancer les combats.', true]);
      if (a.phys > 0.72) notes.push(['Presque tous vos dégâts sont physiques : ils n’auront qu’à acheter de l’armure.', true]);
      if (a.mag > 0.72) notes.push(['Presque tous vos dégâts sont magiques : ils n’auront qu’à acheter de la résistance magique.', true]);
    }
    if (b?.n > 2) {
      if (b.phys > 0.72) notes.push(['En face, presque tout est physique : l’armure suffit.']);
      if (b.mag > 0.72) notes.push(['En face, presque tout est magique : la résistance magique suffit.']);
      if (b.front < 4) notes.push(['En face, personne n’encaisse vraiment.']);
    }
    return section('Les deux compositions', null, h('div.card.stack-l',
      versus([row('Encaisse', 'front'), row('Lance les combats', 'engage'), row('Protège les alliés', 'guard'), row('Contrôle', 'lock')], 'Nous', 'Eux'),
      h('div.stack', bar('Nos dégâts', a), bar('Leurs dégâts', b)),
      notes.length > 0 && h('ul.dr-why', notes.map(([t, bad]) => h('li', { class: bad && 'bad' }, t)))));
  }

  function buyPart(list) {
    const s = S();
    const foes = d.them.map((c) => champ(c)?.is).filter(Boolean);
    const free = !d.us[st.v] && st.at.side === 'us' && st.at.kind === 'pick' && st.at.i === st.v ? list[0]?.id : null; // pas encore choisi : le premier conseillé
    const seats = d.us.map((c, v) => c || (v === st.v ? free : null));
    if (!foes.length || !seats.some(Boolean) || !allItems().length) return null;
    const v = seats[st.buy] ? st.buy : seats[st.v] ? st.v : seats.findIndex(Boolean);
    const id = seats[v];
    if (!champ(id)?.is) return null;
    const a = advice(champ(id).is, foes, allItems(), v === 4);
    const his = s.of(id, v).items;
    const theirs = itemsAgainst(s.games, d.them.filter(Boolean));
    // Ses victoires dans nos captures : sur ce champion, puis contre ceux d'en face
    const score = (o, name) => { const [t, u] = [his.get(o.i), theirs.get(o.i)]; return (t?.k > 2 || u?.k > 2) && h('small', name && `${o.n} : `, t?.k > 2 && [won(t), ` avec ${champName(id)}`], t?.k > 2 && u?.k > 2 && ', ', u?.k > 2 && [won(u), ' contre eux']); };
    const row = (os, text) => h('div.row', h('span.dr-items', os.map((o) => itemIcon(o.i, 42))), h('span.row-t.wrap', h('b', os.map((o) => o.n).join(' ou ')), h('small', text), os.map((o) => score(o, os.length > 1))));
    const proven = [...theirs].filter(([o, t]) => t.k > 4 && item(o)?.k !== 'c').sort((x, y) => rate(y[1]) - rate(x[1]) || y[1].k - x[1].k).slice(0, 6);
    return section(`Quoi acheter avec ${champName(id)}`, null,
      seats.filter(Boolean).length > 1 && h('div.dr-who', seats.map((c, u) => c && h('button', { class: u === v && 'on', 'aria-pressed': String(u === v), 'aria-label': champName(c), onclick: () => { st.buy = u; draw(); } }, champIcon(c, 36)))),
      free === id && !d.us[v] && h('p.muted', `Si tu prends ${champName(id)}, le premier conseillé.`),
      h('div.rows', a.boots && row([a.boots.o], a.boots.why.length ? why(a.boots.why) : 'Ses bottes habituelles : rien en face n’oblige à en changer'),
        a.list.slice(0, 5).map((x) => row(x.best, why(x.why)))),
      proven.length > 2 && [h('h3', 'Ce qui gagne le plus contre eux'), itemsTable(new Map(proven), true)],
      h('p.muted', his.size + theirs.size ? 'Les victoires viennent des captures de vos matchs, tous joueurs confondus.' : NO_ITEMS));
  }

  const goneList = () => d.gone.length > 0 && h('div.dr-gone', h('small', 'Déjà joués, plus disponibles :'), h('div.champs', d.gone.map((c) => h('button', { 'aria-label': `${champName(c)} : le remettre`, title: `Remettre ${champName(c)}`, onclick: () => change(() => { d.gone = d.gone.filter((x) => x !== c); }) }, champIcon(c, 28, { dim: true })))));

  // Le choix s'affiche tout de suite, les conseils juste après : ils demandent plus de calcul. now : tout d'un coup.
  let next = 0;
  function draw(now) {
    drawTeam('us');
    drawTeam('them');
    drawHead();
    if (search.value !== st.q) search.value = st.q;
    undo.disabled = !st.undo.length;
    cancelAnimationFrame(next);
    if (now === true) drawAdvice(); else next = requestAnimationFrame(() => setTimeout(drawAdvice));
  }
  function drawAdvice() {
    const s = S();
    s.best ||= tiersAll(s);
    const list = candidates();
    drawPool(list);
    mount(zone.gone, goneList());
    mount(zone.below, s.games.length ? [advicePart(list), split([
      ['b', nextPart()], ['b', banPart()], ['b', planPart()], ['a', buyPart(list)], ['a', shapePart()], ['a', restPart(list)],
    ])] : waiting ? h('p.muted', 'Lecture des parties pros…') : empty('calendar', 'Aucune partie sur cette période', last(s), btn('Prendre toutes les parties', { kind: 'red', onclick: () => { st.span = 'all'; keep(); refresh(); } })));
  }
  // Meilleure place d'un champion, toutes voies confondues
  const tiersAll = (s) => { const t = tiers(s.M); return new Map([...t].map(([id]) => [id, s.tiers.map((x) => x.get(id)).filter(Boolean).sort((a, b) => b.pros - a.pros)[0]?.tier]).filter(([, x]) => x)); };
  const last = (s) => { const j = s.all.map((x) => x.j).sort().pop(); return j ? `La dernière partie connue date du ${dayText(j)}.` : 'Ajoute un match, ou choisis les parties des pros.'; };

  const search = input({ type: 'search', placeholder: 'Nom du champion', 'aria-label': 'Chercher un champion', value: st.q, enterkeyhint: 'done',
    oninput: (e) => { st.q = e.target.value; drawPool(candidates()); }, onkeydown: (e) => { if (e.key === 'Enter' && st.q && st.first) { e.preventDefault(); put(st.first); } } });
  const more = btn('Tous les champions', { small: true, kind: 'plain', cls: 'dr-more', onclick: () => { st.wide = true; drawPool(candidates()); } });
  const undo = btn('Annuler', { small: true, icon: 'reply', onclick: () => { const t = st.undo.pop(); if (t !== undefined) restore(t); } });

  /* Réglages : d'où viennent les chiffres */
  const s = S();
  const pros = s.games.filter((x) => x.src === 'pro');
  const ours = s.games.length - pros.length;
  const end = pros.map((x) => x.j).sort().pop();
  const lastPro = pros.filter((x) => x.j === end).pop();
  const count = (n) => f.plural(n, 'partie');
  const spans = [{ id: 'all', label: 'Toutes les parties' }, ...DAYS, ...s.versions.list.filter((x) => x.n).map((x) => ({ id: `v${x.id}`, label: `Version ${x.id} (${count(x.n)})` })), { id: 'dates', label: 'Dates au choix' }];
  if (!spans.some((x) => x.id === st.span)) { st.span = 'all'; keep(); }
  const set = (key) => (v) => { st[key] = v; st.more = 0; st.plan = 0; keep(); refresh(); };
  const day = (key, label) => field(label, input({ type: 'date', value: st[key], onchange: (e) => set(key)(e.target.value) }), { half: true });
  const sources = h('div.card.stack.dr-src', { class: st.tune && 'open' }, h('div.dr-set-row',
    field('Chiffres', select(SOURCES, st.src, set('src'))),
    field('Période', select(spans, st.span, (v) => { if (v === 'dates' && !st.from) { st.from = s.all.map((x) => x.j).sort()[0] || before(90); st.to = f.toDateInput(Date.now()); } set('span')(v); })),
    teams().length > 1 && field('Notre équipe', select([{ id: '', label: 'Tout le club' }, ...teams().map((t) => ({ id: t.id, label: t.name }))], st.team, set('team'))),
    field('Ma voie', select([{ id: '-1', label: 'Toutes' }, ...LANES.map((l, v) => ({ id: String(v), label: l.label }))], String(st.v), (v) => { st.v = +v; st.buy = null; st.at = start(); set('v')(+v); }))),
  st.span === 'dates' && h('div.fields', day('from', 'Du'), day('to', 'Au')),
  h('div.spread', h('p.muted', waiting ? 'Lecture des parties pros…' : [
    st.span !== 'all' && spans.find((x) => x.id === st.span).label.replace(/ \(.*/, ''),
    [pros.length && `${count(pros.length)} pro${pros.length > 1 ? 's' : ''}`, ours && `${count(ours)} à nous`].filter(Boolean).join(' et ') || 'Aucune partie',
    end && `Dernière partie pro : ${dayText(end)}${lastPro?.p ? `, version ${lastPro.p}` : ''}.`,
  ].filter(Boolean).join('. ').replace(/\.\./g, '.')), h('button.link.dr-tune', { 'aria-expanded': String(!!st.tune), onclick: () => { st.tune = !st.tune; refresh(); } }, st.tune ? 'Fermer' : 'Changer')));

  const data = prosNow();
  const how = h('details.help.card', h('summary', 'Comment c’est calculé'), h('div.stack',
    h('p', 'Le pourcentage d’un champion est la part des équipes qui le prendraient à cette voie, avec ces alliés et contre ces adversaires. Il vient de ce que les équipes ont vraiment choisi dans les parties retenues : qui elles prennent quand il est libre, avec qui, contre qui, et si ça gagne. Une victoire contre une équipe plus forte compte plus, et une partie récente aussi.'),
    h('p', 'Vérifié sur la saison pro, en devinant chaque journée avec les seules journées d’avant : le vrai choix est dans les 3 premiers conseillés 2 fois sur 3, dans les 5 premiers 4 fois sur 5.'),
    h('p', 'Ce n’est pas une chance de gagner : sur ces parties, la draft seule ne dit pas qui va gagner, le niveau des équipes compte bien plus.'),
    h('p', 'Les lettres (S+ à C) disent à quel point on se l’arrache : S+ quand il est pris ou banni dans au moins la moitié des parties.'),
    h('p', 'Les objets sont choisis d’après leurs effets dans Wild Rift et ce que font les champions d’en face. Leurs victoires viennent de vos captures.'),
    data && h('p.muted', 'Parties pros : ', data.ligue, ', relevées par ', h('a.link', { href: data.lien, target: '_blank', rel: 'noopener' }, data.source), '. Champions et objets : bibliothèque officielle de Wild Rift. Pour l’Europe, les chiffres de la ligue sont sur ', h('a.link', { href: 'https://theriftlegends.com/stats', target: '_blank', rel: 'noopener' }, 'Rift Legends'), '.')));

  // Les fichiers arrivent après la première image
  const late = () => { if (zone.below.isConnected) refresh(); };
  loadPros(late).then((x) => { if (!x && st.src !== 'own' && zone.below.isConnected) toast('Les parties pros n’ont pas pu être lues. Vérifie ta connexion.', { kind: 'bad' }); });
  if (!allItems().length) loadGame().then(late);

  draw(true);
  const nextGame = btn('Partie suivante', { small: true, icon: 'swords', title: 'Mode fearless : les champions joués ne reviennent plus', onclick: () => {
    const played = [...d.us, ...d.them].filter(Boolean);
    if (!played.length) { toast('Choisis d’abord les champions de cette partie'); return; }
    change(() => { Object.assign(d, blank(), { gone: [...new Set([...d.gone, ...played])] }); st.at = start(); });
    toast(`${f.plural(played.length, 'champion joué', 'champions joués')} : plus proposés dans la suite de la série`, { kind: 'good' });
  } });
  return {
    title: 'Aide de draft', wide: true, live: false,
    actions: iconBtn('share', 'Envoyer ce draft', () => shareText('Draft EXODE', `${home()}#/draft/${write(d)}`)),
    body: [
      sources,
      h('div.dr-board', zone.us, zone.them, h('div.dr-pool', zone.head, h('div.searchbox', icon('search', 18), search), zone.pool, more)),
      h('div.dr-end', undo, nextGame, btn('Effacer', { small: true, icon: 'trash', onclick: () => change(() => { Object.assign(d, blank()); st.at = start(); }) })),
      zone.gone,
      zone.below,
      how,
    ],
  };
}
