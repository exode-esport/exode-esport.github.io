// Tous les calculs de stats. Fonctions pures : mêmes matchs en entrée, mêmes chiffres en sortie.
// Une valeur absente reste absente (null) : elle n'est jamais comptée comme un zéro.
import { TEAM_STATS, TEAM_FLAGS, GRADES } from './constants.js';
import { nameKey } from './format.js';

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const val = (v) => (isNum(v) ? v : null);
const NONE = Object.freeze({ v: null, n: 0 });

/* ---------- Matchs ---------- */

export function score(m) {
  let w = 0;
  let l = 0;
  for (const g of m.games || []) {
    if (g.win === true) w += 1;
    else if (g.win === false) l += 1;
  }
  return { w, l };
}

export function result(m) {
  const { w, l } = score(m);
  if (!w && !l) return null;
  return w > l ? 'win' : w < l ? 'loss' : 'draw';
}

// Une ligne par partie jouée, de la plus ancienne à la plus récente
export function gamesOf(matches) {
  const out = [];
  for (const m of matches) {
    (m.games || []).forEach((g, gi) => {
      if (g.win === true || g.win === false) out.push({ m, g, gi, at: (m.at || 0) + gi });
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function sideTotal(list, key) {
  let t = 0;
  let seen = false;
  for (const p of list || []) {
    if (isNum(p[key])) { t += p[key]; seen = true; }
  }
  return seen ? t : null;
}
export const ourKills = (g) => val(g.us?.k) ?? sideTotal(g.p, 'k');
export const theirKills = (g) => val(g.them?.k) ?? sideTotal(g.e, 'k');
export const ourGold = (g) => val(g.us?.g) ?? sideTotal(g.p, 'gold');
export const theirGold = (g) => val(g.them?.g) ?? sideTotal(g.e, 'gold');

/* ---------- Joueurs ---------- */

export function rowsOf(games, pid) {
  const rows = [];
  for (const x of games) {
    const p = (x.g.p || []).find((q) => q.pid === pid);
    if (p) rows.push({ ...x, p });
  }
  return rows;
}

const count = (rows, test) => (rows.length ? { v: rows.filter(test).length, n: rows.length } : NONE);

const mean = (rows, f) => {
  let t = 0;
  let n = 0;
  for (const r of rows) {
    const x = f(r);
    if (isNum(x)) { t += x; n += 1; }
  }
  return n ? { v: t / n, n } : NONE;
};

// Rapport de deux totaux, sur les seules parties où les deux valeurs existent
const ratio = (rows, num, den) => {
  let a = 0;
  let b = 0;
  let n = 0;
  for (const r of rows) {
    const x = num(r);
    const y = den(r);
    if (isNum(x) && isNum(y)) { a += x; b += y; n += 1; }
  }
  return n && b > 0 ? { v: a / b, n } : NONE;
};

const minutes = (r) => (isNum(r.g.dur) && r.g.dur > 0 ? r.g.dur / 60 : null);
const part = (r) => (isNum(r.p.k) && isNum(r.p.a) ? r.p.k + r.p.a : null);
const hasKda = (r) => isNum(r.p.k) && isNum(r.p.d) && isNum(r.p.a);

function kda(rows) {
  const all = rows.filter(hasKda);
  if (!all.length) return NONE;
  let k = 0;
  let d = 0;
  let a = 0;
  for (const { p } of all) { k += p.k; d += p.d; a += p.a; }
  return { v: (k + a) / Math.max(1, d), n: all.length };
}

// total : un nombre de fois, qui ne se compare pas à une moyenne
const METRICS = [
  { k: 'wr', label: 'Victoires', group: 'Résultats', fmt: 'pct', calc: (r) => (r.length ? { v: r.filter((x) => x.g.win).length / r.length, n: r.length } : NONE) },
  { k: 'mvp', label: 'Fois MVP', group: 'Résultats', fmt: 'int', total: true, stat: 'mvp', calc: (r) => count(r, (x) => x.p.mvp === 'MVP') },
  { k: 'svp', label: 'Fois SVP', group: 'Résultats', fmt: 'int', total: true, stat: 'mvp', calc: (r) => count(r, (x) => x.p.mvp === 'SVP') },
  { k: 'pts', label: 'Performance / partie', group: 'Résultats', fmt: 'int', stat: 'pts', calc: (r) => mean(r, (x) => x.p.pts) },
  { k: 'kda', label: 'KDA', group: 'Combat', fmt: 'dec2', calc: kda },
  { k: 'k', label: 'Éliminations / partie', group: 'Combat', fmt: 'dec1', calc: (r) => mean(r, (x) => x.p.k) },
  { k: 'd', label: 'Morts / partie', group: 'Combat', fmt: 'dec1', low: true, calc: (r) => mean(r, (x) => x.p.d) },
  { k: 'a', label: 'Assistances / partie', group: 'Combat', fmt: 'dec1', calc: (r) => mean(r, (x) => x.p.a) },
  { k: 'kp', label: 'Participation aux kills', group: 'Combat', fmt: 'pct', calc: (r) => ratio(r, part, (x) => ourKills(x.g)) },
  { k: 'dpm', label: 'Dégâts / minute', group: 'Combat', fmt: 'int', stat: 'dmg', calc: (r) => ratio(r, (x) => x.p.dmg, minutes) },
  { k: 'dmg', label: 'Dégâts / partie', group: 'Combat', fmt: 'compact', stat: 'dmg', calc: (r) => mean(r, (x) => x.p.dmg) },
  { k: 'dshare', label: "Part des dégâts de l'équipe", group: 'Combat', fmt: 'pct', stat: 'dmg', calc: (r) => ratio(r, (x) => x.p.dmg, (x) => sideTotal(x.g.p, 'dmg')) },
  { k: 'taken', label: 'Dégâts subis / partie', group: 'Combat', fmt: 'compact', stat: 'taken', calc: (r) => mean(r, (x) => x.p.taken) },
  { k: 'heal', label: 'Soins et shield / partie', group: 'Combat', fmt: 'compact', stat: 'heal', calc: (r) => mean(r, (x) => x.p.heal) },
  { k: 'cc', label: 'Contrôles (s) / partie', group: 'Combat', fmt: 'dec1', stat: 'cc', calc: (r) => mean(r, (x) => x.p.cc) },
  { k: 'mk', label: 'Triplés ou mieux', group: 'Combat', fmt: 'int', total: true, stat: 'mk', calc: (r) => count(r, (x) => x.p.mk >= 3) },
  { k: 'fb', label: 'Premiers sangs', group: 'Combat', fmt: 'int', total: true, calc: (r) => count(r.filter((x) => x.g.first?.fb), (x) => x.p.fb === true) },
  { k: 'ft', label: 'Premières tours', group: 'Carte', fmt: 'int', total: true, calc: (r) => count(r.filter((x) => x.g.first?.ft), (x) => x.p.ft === true) },
  { k: 'gpm', label: 'Or / minute', group: 'Économie', fmt: 'int', stat: 'gold', calc: (r) => ratio(r, (x) => x.p.gold, minutes) },
  { k: 'gold', label: 'Or / partie', group: 'Économie', fmt: 'compact', stat: 'gold', calc: (r) => mean(r, (x) => x.p.gold) },
  { k: 'gshare', label: "Part de l'or de l'équipe", group: 'Économie', fmt: 'pct', stat: 'gold', calc: (r) => ratio(r, (x) => x.p.gold, (x) => sideTotal(x.g.p, 'gold')) },
  { k: 'cspm', label: 'Sbires / minute', group: 'Économie', fmt: 'dec1', stat: 'cs', calc: (r) => ratio(r, (x) => x.p.cs, minutes) },
  { k: 'cs', label: 'Sbires / partie', group: 'Économie', fmt: 'int', stat: 'cs', calc: (r) => mean(r, (x) => x.p.cs) },
  { k: 'tdmg', label: 'Dégâts aux tours / partie', group: 'Carte', fmt: 'compact', stat: 'tdmg', calc: (r) => mean(r, (x) => x.p.tdmg) },
  { k: 'vis', label: 'Balises / partie', group: 'Carte', fmt: 'dec1', stat: 'vis', calc: (r) => mean(r, (x) => x.p.vis) },
];

// Stats créées par l'admin, rangées dans p.x[id]
const customMetrics = (custom) => (custom || []).map((c) => ({
  k: `x:${c.id}`, label: `${c.label}${c.agg === 'sum' ? ' (total)' : ' / partie'}`, group: 'Perso', fmt: c.agg === 'sum' ? 'int' : 'dec1', low: !!c.low,
  calc: (r) => {
    const m = mean(r, (x) => x.p.x?.[c.id]);
    return c.agg === 'sum' && m.n ? { v: m.v * m.n, n: m.n } : m;
  },
}));

// Liste des métriques utilisables, une fois retirées celles que l'admin a masquées
export function metricsFor(settings) {
  const off = new Set(settings?.off || []);
  return [...METRICS.filter((m) => !m.stat || !off.has(m.stat)), ...customMetrics(settings?.custom)];
}
export const metric = (key, settings) => [...METRICS, ...customMetrics(settings?.custom)].find((m) => m.k === key) || null;

export function measure(rows, key, settings) {
  const m = metric(key, settings);
  return m ? m.calc(rows) : NONE;
}

export function gradeSummary(rows) {
  const tally = GRADES.map((g) => ({ g, n: rows.filter((r) => r.p.grade === g).length }));
  const n = tally.reduce((t, x) => t + x.n, 0);
  if (!n) return null;
  const idx = tally.reduce((t, x, i) => t + i * x.n, 0) / n;
  return { tally, n, avg: GRADES[Math.round(idx)] };
}

// Moyenne glissante : point i = métrique calculée sur les `win` dernières parties jusqu'à i
export function rolling(rows, key, win, settings) {
  const m = metric(key, settings);
  if (!m) return [];
  return rows.map((r, i) => ({ row: r, ...m.calc(rows.slice(Math.max(0, i - win + 1), i + 1)) })).filter((p) => isNum(p.v));
}

export function leaderboard(games, people, key, settings, minGames = 1) {
  const m = metric(key, settings);
  if (!m) return [];
  return people.map((person) => {
    const rows = rowsOf(games, person.id);
    return { person, games: rows.length, ...m.calc(rows) };
  }).filter((x) => isNum(x.v) && x.games >= minGames)
    .sort((a, b) => (m.low ? a.v - b.v : b.v - a.v) || b.games - a.games);
}

/* ---------- Un joueur dans le détail ---------- */

// Ses parties rangées par côté, durée, adversaire… ; une clé vide = on ne sait pas, la partie est ignorée
export function groupRows(rows, keyOf) {
  const map = new Map();
  for (const r of rows) {
    const id = keyOf(r);
    if (id === null || id === undefined || id === '') continue;
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(r);
  }
  return [...map.entries()].map(([id, l]) => {
    const wins = l.filter((x) => x.g.win).length;
    return { id, rows: l, games: l.length, wins, wr: wins / l.length, kda: kda(l).v };
  });
}

export const LENGTHS = [{ id: 0, label: 'Moins de 15 min' }, { id: 1, label: '15 à 20 min' }, { id: 2, label: 'Plus de 20 min' }];
export const lengthOf = (g) => (!isNum(g.dur) || g.dur <= 0 ? null : g.dur < 900 ? 0 : g.dur < 1200 ? 1 : 2);

// Ses coéquipiers, avec le taux de victoire quand ils jouent ensemble
export function matesOf(rows, minGames = 3) {
  const map = new Map();
  for (const r of rows) {
    for (const q of r.g.p || []) {
      if (!q.pid || q.pid === r.p.pid) continue;
      const cur = map.get(q.pid) || { id: q.pid, games: 0, wins: 0 };
      cur.games += 1;
      if (r.g.win) cur.wins += 1;
      map.set(q.pid, cur);
    }
  }
  return [...map.values()].filter((x) => x.games >= minGames).map((x) => ({ ...x, wr: x.wins / x.games })).sort((a, b) => b.wr - a.wr || b.games - a.games);
}

// L'adversaire direct : celui d'en face à la même voie, dans la même partie
function facing(r) {
  const same = r.p.lane ? (r.g.e || []).filter((e) => e.lane === r.p.lane) : [];
  return same.length === 1 ? { ...r, g: { ...r.g, win: !r.g.win, p: r.g.e, us: r.g.them }, p: same[0] } : null;
}

// Lui contre son adversaire direct, stat par stat, sur les seules parties où les deux ont le chiffre.
// gain : avance en proportion, positive quand il fait mieux, y compris pour les stats où moins vaut mieux
export function faceToFace(rows, settings) {
  const pairs = rows.map((r) => [r, facing(r)]).filter((x) => x[1]);
  return metricsFor(settings).filter((m) => m.k !== 'wr' && !m.total).map((m) => {
    const both = pairs.filter(([a, b]) => isNum(m.calc([a]).v) && isNum(m.calc([b]).v));
    const a = m.calc(both.map((x) => x[0])).v;
    const b = m.calc(both.map((x) => x[1])).v;
    return { m, n: both.length, a, b, gain: isNum(a) && isNum(b) && b > 0 ? ((a - b) / b) * (m.low ? -1 : 1) : null };
  }).filter((x) => isNum(x.a) && isNum(x.b));
}

// Ce qu'il fait nettement mieux ou moins bien que son adversaire direct. Rien sous 5 parties : ce serait du hasard.
const TELLING = ['kda', 'd', 'kp', 'dpm', 'gpm', 'cspm', 'tdmg', 'vis'];
export function strengths(rows, settings, { min = 5, gap = 0.05, max = 3 } = {}) {
  const all = faceToFace(rows, settings).filter((x) => TELLING.includes(x.m.k) && x.n >= min && isNum(x.gain));
  return {
    n: Math.max(0, ...all.map((x) => x.n)),
    good: all.filter((x) => x.gain >= gap).sort((a, b) => b.gain - a.gain).slice(0, max),
    bad: all.filter((x) => x.gain <= -gap).sort((a, b) => a.gain - b.gain).slice(0, max),
  };
}

// Ses réponses aux rendez-vous passés, depuis que sa fiche existe
export function presence(events, p, now = Date.now()) {
  const mine = events.filter((e) => (e.end || e.at) < now && e.at >= (p.createdAt || 0) && (!e.teamId || (p.teamIds || []).includes(e.teamId)));
  const by = (s) => mine.filter((e) => (e.rsvp?.[p.id]?.s || 'none') === s).length;
  return { n: mine.length, yes: by('yes'), maybe: by('maybe'), no: by('no'), none: by('none') };
}

/* ---------- Équipe ---------- */

function streak(games) {
  if (!games.length) return { win: null, n: 0 };
  const last = games[games.length - 1].g.win;
  let n = 0;
  for (let i = games.length - 1; i >= 0 && games[i].g.win === last; i -= 1) n += 1;
  return { win: last, n };
}

const winrate = (list) => ({ n: list.length, w: list.filter((x) => x.g.win).length, v: list.length ? list.filter((x) => x.g.win).length / list.length : null });

export function teamSummary(games) {
  const wins = games.filter((x) => x.g.win);
  const losses = games.filter((x) => !x.g.win);
  const diff = (a, b) => (isNum(a) && isNum(b) ? a - b : null);
  return {
    games: games.length,
    wins: wins.length,
    losses: losses.length,
    wr: games.length ? wins.length / games.length : null,
    streak: streak(games),
    blue: winrate(games.filter((x) => x.g.side === 'blue')),
    red: winrate(games.filter((x) => x.g.side === 'red')),
    dur: mean(games, (x) => val(x.g.dur)).v,
    durWin: mean(wins, (x) => val(x.g.dur)).v,
    durLoss: mean(losses, (x) => val(x.g.dur)).v,
    kills: mean(games, (x) => ourKills(x.g)).v,
    deaths: mean(games, (x) => theirKills(x.g) ?? sideTotal(x.g.p, 'd')).v,
    goldDiff: mean(games, (x) => diff(ourGold(x.g), theirGold(x.g))).v,
    objectives: TEAM_STATS.map((t) => ({ ...t, us: mean(games, (x) => val(x.g.us?.[t.k])), them: mean(games, (x) => val(x.g.them?.[t.k])) }))
      .filter((o) => o.us.n || o.them.n),
    firsts: TEAM_FLAGS.map((f) => {
      const known = games.filter((x) => x.g.first?.[f.k]);
      const mine = known.filter((x) => x.g.first[f.k] === 'us');
      return { ...f, n: known.length, rate: known.length ? mine.length / known.length : null, wr: winrate(mine) };
    }).filter((f) => f.n),
    lengths: LENGTHS.map((l) => ({ label: l.label, ...winrate(games.filter((x) => lengthOf(x.g) === l.id)) })).filter((b) => b.n),
  };
}

export function matchSummary(matches) {
  const done = matches.filter((m) => result(m));
  const by = (r) => done.filter((m) => result(m) === r).length;
  return { n: done.length, win: by('win'), loss: by('loss'), draw: by('draw') };
}

/* ---------- Champions ---------- */

export function championTable(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!r.p.champ) continue;
    if (!map.has(r.p.champ)) map.set(r.p.champ, []);
    map.get(r.p.champ).push(r);
  }
  return [...map.entries()].map(([id, list]) => ({
    id, rows: list, games: list.length, wins: list.filter((x) => x.g.win).length,
    wr: list.filter((x) => x.g.win).length / list.length, kda: kda(list).v,
    players: new Set(list.map((x) => x.p.pid).filter(Boolean)),
  })).sort((a, b) => b.games - a.games || b.wr - a.wr);
}

export const allRows = (games) => games.flatMap((x) => (x.g.p || []).map((p) => ({ ...x, p })));
export const enemyRows = (games) => games.flatMap((x) => (x.g.e || []).map((p) => ({ ...x, g: { ...x.g, win: !x.g.win, p: x.g.e, us: x.g.them }, p })));

// Adversaires, chacun vu de son côté (« win » = il a gagné) : ceux d'en face dans nos matchs (vs), et les deux équipes des matchs
// entre d'autres qu'on a observés. team : l'équipe pour laquelle il jouait.
export const foeRows = (ours, seen = []) => [
  ...enemyRows(gamesOf(ours)).map((r) => ({ ...r, vs: true, team: r.m.opp?.name?.trim() || '' })),
  ...gamesOf(seen).flatMap((x) => [...allRows([x]).map((r) => ({ ...r, team: r.m.opp0?.name?.trim() || '' })), ...enemyRows([x]).map((r) => ({ ...r, team: r.m.opp?.name?.trim() || '' }))]),
].sort((a, b) => a.at - b.at);

export function banTable(games, key) {
  const map = new Map();
  for (const x of games) for (const id of x.g[key] || []) if (id) map.set(id, (map.get(id) || 0) + 1);
  return [...map.entries()].map(([id, n]) => ({ id, n, rate: n / games.length })).sort((a, b) => b.n - a.n);
}

/* ---------- Duos, adversaires, records ---------- */

export function duos(games, minGames = 3) {
  const map = new Map();
  for (const x of games) {
    const ids = (x.g.p || []).map((p) => p.pid).filter(Boolean).sort();
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const key = `${ids[i]}|${ids[j]}`;
        const cur = map.get(key) || { a: ids[i], b: ids[j], games: 0, wins: 0 };
        cur.games += 1;
        if (x.g.win) cur.wins += 1;
        map.set(key, cur);
      }
    }
  }
  return [...map.values()].filter((d) => d.games >= minGames).map((d) => ({ ...d, wr: d.wins / d.games }))
    .sort((a, b) => b.wr - a.wr || b.games - a.games);
}

export function opponents(matches) {
  const map = new Map();
  for (const m of matches) {
    const r = result(m);
    const name = m.opp?.name?.trim();
    if (!r || !name) continue;
    const key = nameKey(name);
    const cur = map.get(key) || { key, name, win: 0, loss: 0, draw: 0, n: 0, last: 0 };
    cur[r] += 1;
    cur.n += 1;
    cur.last = Math.max(cur.last, m.at || 0);
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.n - a.n || b.last - a.last);
}

const RECORDS = [
  { label: "Le plus d'éliminations", fmt: 'int', get: (r) => r.p.k },
  { label: "Le plus d'assistances", fmt: 'int', get: (r) => r.p.a },
  { label: 'Meilleur KDA', fmt: 'dec1', get: (r) => (hasKda(r) && r.p.k + r.p.a >= 5 ? (r.p.k + r.p.a) / Math.max(1, r.p.d) : null) },
  { label: 'Le plus de dégâts', fmt: 'compact', stat: 'dmg', get: (r) => r.p.dmg },
  { label: "Le plus d'or", fmt: 'compact', stat: 'gold', get: (r) => r.p.gold },
  { label: 'Le plus de dégâts subis', fmt: 'compact', stat: 'taken', get: (r) => r.p.taken },
  { label: 'Le plus de dégâts aux tours', fmt: 'compact', stat: 'tdmg', get: (r) => r.p.tdmg },
  { label: 'Le plus de sbires', fmt: 'int', stat: 'cs', get: (r) => r.p.cs },
  { label: 'Meilleure performance', fmt: 'int', stat: 'pts', get: (r) => r.p.pts },
];

// Records du club, ou d'un seul joueur avec « pid »
export function records(all, settings, pid) {
  const off = new Set(settings?.off || []);
  const games = pid ? rowsOf(all, pid) : all;
  const rows = pid ? games : allRows(games).filter((r) => r.p.pid);
  const out = [];
  for (const rec of RECORDS) {
    if (rec.stat && off.has(rec.stat)) continue;
    let best = null;
    for (const r of rows) {
      const v = rec.get(r);
      if (isNum(v) && v > 0 && (!best || v > best.v)) best = { v, row: r };
    }
    if (best) out.push({ label: rec.label, fmt: rec.fmt, ...best });
  }
  const timed = games.filter((x) => isNum(x.g.dur) && x.g.dur > 0);
  const fast = timed.filter((x) => x.g.win).sort((a, b) => a.g.dur - b.g.dur)[0];
  const long = [...timed].sort((a, b) => b.g.dur - a.g.dur)[0];
  if (fast) out.push({ label: 'Victoire la plus rapide', fmt: 'dur', v: fast.g.dur, row: fast });
  if (long) out.push({ label: 'Partie la plus longue', fmt: 'dur', v: long.g.dur, row: long });
  return out;
}

/* ---------- Objectifs automatiques ---------- */

export function goalProgress(goal, games, settings) {
  if (!goal.metric || !goal.personId || !isNum(goal.target)) return null;
  const m = metric(goal.metric, settings);
  if (!m) return null;
  const since = rowsOf(games, goal.personId).filter((r) => r.at >= (goal.from || 0));
  const rows = goal.last ? since.slice(-goal.last) : since;
  const { v, n } = m.calc(rows);
  if (!isNum(v)) return { v: null, n: 0, ok: false, ratio: 0, metric: m };
  const good = m.low ? v <= goal.target : v >= goal.target;
  const r = m.low ? (v <= 0 ? 1 : goal.target / v) : (goal.target > 0 ? v / goal.target : 1);
  return { v, n, ok: good, ratio: Math.max(0, Math.min(1, r)), metric: m };
}
