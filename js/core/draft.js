// Aide de draft : tous les calculs, sans rien afficher. Mêmes parties en entrée, mêmes chiffres en sortie.
// Une partie : { j: 'AAAA-MM-JJ', p: version du jeu ou '', src: 'pro' | 'club' | 'seen', k: série, n: rang dans la série, g: 'a' | 'b' | null (gagnant),
//   a, b: cinq champions, du Baron au Support (null : inconnu), ab, bb: leurs bans, ae, be: les équipes, bleu: 'a' | 'b', d: secondes, ia, ib: objets de chacun }
// Une draft : { us: [5], them: [5], ub: [bans], tb: [bans], gone: [déjà joués dans la série] }
import { LANES } from './constants.js';

export const ORDER = LANES.map((l) => l.id);
const FIVE = [0, 1, 2, 3, 4];
const DAY = 864e5;
const dayOf = (j) => Date.parse(`${j}T12:00:00Z`) / DAY;
const dateOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const SIDES = [['a', 'b'], ['b', 'a']];

/* ---------- Les parties ---------- */

export const proGames = (d) => (d?.parties || []).map((x) => ({ ...x, src: 'pro', k: `${x.s} ${x.m}` }));

// Nos scrims et nos matchs, et ceux qu'on a regardés (deux autres équipes). Il faut au moins trois champions de chaque côté.
export function ownGames(matches, watched = []) {
  const seat = (rows) => { const out = Array(5).fill(null); for (const p of rows || []) { const v = ORDER.indexOf(p.lane); if (v >= 0 && p.champ && !out[v]) out[v] = p; } return out; };
  const some = (l) => l.filter(Boolean).length > 2;
  const out = [];
  for (const m of [...matches, ...watched]) {
    (m.games || []).forEach((g, i) => {
      const a = seat(g.p);
      const b = seat(g.e);
      if (!(g.at || m.at) || !some(a) || !some(b)) return;
      const side = { blue: 'a', red: 'b' }[g.side];
      out.push({
        j: dateOf(g.at || m.at), p: '', src: m.watch ? 'seen' : 'club', k: m.id, n: i + 1, g: g.win === true ? 'a' : g.win === false ? 'b' : null,
        a: a.map((p) => p?.champ || null), b: b.map((p) => p?.champ || null), ab: [...(g.bansUs || [])], bb: [...(g.bansThem || [])],
        ae: m.watch ? `o ${m.opp0?.name || `${m.id} 1`}` : `n ${m.teamId || ''}`, be: `o ${m.opp?.name || `${m.id} 2`}`,
        ...(side && { bleu: side }), ...(g.dur > 0 && { d: g.dur }), ia: a.map((p) => p?.items || null), ib: b.map((p) => p?.items || null),
      });
    });
  }
  return out;
}

// Versions du jeu (7.3, 7.3a et 7.3b vont ensemble). now : { v, j }, celle d'aujourd'hui. Une partie à nous n'en porte pas : c'est celle du jour où elle a été jouée.
const major = (p) => /^\d+\.\d+/.exec(p || '')?.[0] || '';
export function versions(games, now) {
  const from = new Map();
  for (const x of games) { const v = major(x.p); if (v && (!from.has(v) || x.j < from.get(v))) from.set(v, x.j); }
  if (now?.v && now.j && !from.has(major(now.v))) from.set(major(now.v), now.j);
  const list = [...from].map(([id, j]) => ({ id, j })).sort((a, b) => (a.j < b.j ? -1 : 1));
  const of = (x) => major(x.p) || list.filter((v) => v.j <= x.j).pop()?.id || '';
  return { list: list.map((v) => ({ ...v, n: games.filter((x) => of(x) === v.id).length })).reverse(), of };
}

/* ---------- Ce que les parties apprennent ---------- */

const HALF = 14; // une partie vieille de 14 jours de plus compte moitié moins
const PAIR = 5; // parties imaginaires qui ramènent une habitude vue deux fois vers la moyenne
const DUEL = 6;
const WINS = 3; // poids des résultats, corrigés de la force des équipes
const MIX = 1.7; // équilibre entre dégâts physiques et magiques
const WALL = 0.6; // quelqu'un qui encaisse
const FEAR = 0.15; // un champion presque toujours banni est rarement libre : ses bans disent aussi qu'on le prendrait
// Ces nombres sont ceux qui devinent le mieux, sur la saison pro, ce que les équipes ont pris ensuite (outils/essais/draft.py)

// Force de chaque équipe, d'après qui elle a battu, ramenée vers la moyenne : battre une équipe faible n'apprend pas grand-chose
function strengths(games) {
  const r = new Map();
  for (const x of games) for (const e of [x.ae, x.be]) r.set(e, 0);
  const known = games.filter((x) => x.g);
  for (let t = 0; t < 60; t += 1) {
    const g = new Map([...r].map(([e, v]) => [e, -1.5 * 0.35 * v]));
    for (const x of known) {
      const d = (x.g === 'a' ? 1 : 0) - 1 / (1 + Math.exp(r.get(x.be) - r.get(x.ae)));
      g.set(x.ae, g.get(x.ae) + d);
      g.set(x.be, g.get(x.be) - d);
    }
    for (const [e, v] of g) r.set(e, r.get(e) + 0.05 * v);
  }
  return r;
}

// Champions déjà joués plus tôt dans la série. Aucun n'y revient : elle est en « fearless », personne ne pouvait les reprendre.
function usedBefore(games) {
  const series = new Map();
  for (const x of games) { if (!series.has(x.k)) series.set(x.k, []); series.get(x.k).push(x); }
  const out = new Map();
  for (const list of series.values()) {
    list.sort((x, y) => x.n - y.n);
    const all = list.flatMap((x) => [...x.a, ...x.b]).filter(Boolean);
    const fearless = new Set(all).size === all.length;
    const seen = new Set();
    for (const x of list) { out.set(x, fearless ? new Set(seen) : new Set()); for (const c of [...x.a, ...x.b]) if (c) seen.add(c); }
  }
  return out;
}

// known : tous les champions du jeu. traits(id) : { mag: % de dégâts magiques, res: 1 à 3, l: ses voies } ou null.
export function learn(games, known = [], traits = () => null) {
  const ids = [...new Set([...known, ...games.flatMap((x) => [...x.a, ...x.b, ...x.ab, ...x.bb])])].filter(Boolean);
  const at = new Map(ids.map((c, i) => [c, i]));
  const N = ids.length;
  const line = () => new Float64Array(N);
  const five = (make) => FIVE.map(make);
  const M = {
    ids, at, N, games, n: 0, pick: five(line), eq: line(), ban: line(), free: line(), there: line(), res: five(line), nres: five(line),
    mate: five(() => new Float64Array(N * N)), foe: five(() => new Float64Array(N * N)), duel: five(() => new Float64Array(N * N)),
    mag: Float64Array.from(ids, (c) => (traits(c)?.mag ?? 50) / 100), wall: Uint8Array.from(ids, (c) => (traits(c)?.res === 3 ? 1 : 0)),
    home: ids.map((c) => (traits(c)?.l || []).map((l) => ORDER.indexOf(l))), // ses voies d'après le jeu, pour qui n'est jamais pris parce que toujours banni
  };
  if (!games.length) return M;
  // Chaque source est datée à partir de sa dernière partie : entre deux saisons, nos matchs d'hier n'effacent pas ceux des pros
  const from = (x) => (x.src === 'pro' ? 'pro' : 'own');
  const last = { pro: 0, own: 0 };
  for (const x of games) last[from(x)] = Math.max(last[from(x)], dayOf(x.j));
  const force = strengths(games);
  const used = usedBefore(games);
  for (const x of games) {
    const w = 0.5 ** ((last[from(x)] - dayOf(x.j)) / HALF);
    const gone = new Set([...used.get(x)].map((c) => at.get(c)));
    const bans = new Set([...x.ab, ...x.bb].map((c) => at.get(c)));
    for (const [us, them] of SIDES) {
      M.n += w;
      for (let i = 0; i < N; i += 1) if (!gone.has(i)) { M.there[i] += w; if (bans.has(i)) M.ban[i] += w; else M.free[i] += w; }
      const extra = x.g ? (x.g === us ? 1 : 0) - 1 / (1 + Math.exp(force.get(x[`${them}e`]) - force.get(x[`${us}e`]))) : null;
      for (const v of FIVE) {
        if (!x[us][v]) continue;
        const c = at.get(x[us][v]);
        M.pick[v][c] += w;
        M.eq[c] += w;
        if (extra !== null) { M.res[v][c] += w * extra; M.nres[v][c] += w; }
        for (const u of FIVE) {
          if (u !== v && x[us][u]) M.mate[v][c * N + at.get(x[us][u])] += w;
          if (x[them][u]) M.foe[v][c * N + at.get(x[them][u])] += w;
        }
        if (x[them][v]) M.duel[v][c * N + at.get(x[them][v])] += w;
      }
    }
  }
  return M;
}

/* ---------- Qui prendre ---------- */

// Combien de fois plus souvent qu'à l'ordinaire c est pris à la voie v quand a est là. 1 : pareil que d'habitude.
const lift = (M, T, v, c, a, k, share) => (T[v][c * M.N + a] + k) / ((M.pick[v][c] * share[a]) / M.n + k);

// Part de ses parties que c joue à la voie v
const partOf = (M, v, c) => (M.eq[c] > 1 ? M.pick[v][c] / M.eq[c] : M.home[c].includes(v) ? 1 / M.home[c].length : 0);

// Ce qui compte pour c à la voie v, sans ses équipiers : sa place chez les pros, les adversaires, ses résultats
function alone(M, v, c, foes) {
  const feared = FEAR * M.ban[c];
  const base = Math.log((M.pick[v][c] + 0.35 * feared * partOf(M, v, c) + 0.05) / (M.free[c] + feared + 2));
  const against = foes.map((a) => (a === null ? 0 : Math.log(lift(M, M.foe, v, c, a, PAIR, M.eq))));
  const duel = foes[v] === null ? 0 : Math.log(lift(M, M.duel, v, c, foes[v], DUEL, M.pick[v]));
  const won = (WINS * M.res[v][c]) / (M.nres[v][c] + 8);
  return { base, against, duel, won, z: base + duel + won + against.reduce((s, x) => s + x, 0) };
}

const seats = (M, five) => FIVE.map((v) => M.at.get(five?.[v]) ?? null);
export const taken = (d) => new Set([...(d.us || []), ...(d.them || []), ...(d.ub || []), ...(d.tb || []), ...(d.gone || [])].filter(Boolean));
const flip = (d) => ({ ...d, us: d.them, them: d.us });

// Ce que les pros prendraient à la voie v, vu les deux équipes : [{ id, share, z, why }], du plus probable au moins probable.
// share : part des équipes pros qui le choisiraient ici. side : 'us' ou 'them'. fits(id) : écarte ceux qu'on ne veut pas.
export function advise(M, d, v, { side = 'us', fits } = {}) {
  if (!M.n) return [];
  const s = side === 'us' ? d : flip(d);
  const mates = seats(M, s.us).map((c, u) => (u === v ? null : c));
  const foes = seats(M, s.them);
  const out = taken(d);
  out.delete(s.us?.[v]); // celui déjà posé sur cette voie est comparé aux autres
  const here = mates.filter((c) => c !== null);
  const mag = here.length ? here.reduce((t, c) => t + M.mag[c], 0) / here.length : 0.5;
  const wall = here.some((c) => M.wall[c]);
  const list = [];
  for (let c = 0; c < M.N; c += 1) {
    const id = M.ids[c];
    if (out.has(id) || (fits && !fits(id))) continue;
    const one = alone(M, v, c, foes);
    const along = mates.map((a) => (a === null ? 0 : Math.log(lift(M, M.mate, v, c, a, PAIR, M.eq))));
    const mix = here.length ? MIX * M.mag[c] * (0.5 - mag) : 0;
    const hold = here.length && !wall && M.wall[c] ? WALL : 0;
    list.push({ id, z: one.z + along.reduce((t, x) => t + x, 0) + mix + hold, why: { ...one, along, mix, hold } });
  }
  const top = Math.max(...list.map((x) => x.z));
  const sum = list.reduce((t, x) => t + Math.exp(x.z - top), 0);
  for (const x of list) x.share = Math.exp(x.z - top) / sum;
  return list.sort((x, y) => y.z - x.z);
}

// Les meilleures équipes complètes autour de ce qui est déjà choisi : [[5 champions]…], différentes d'au moins deux champions.
// fits(v, id) : champions que l'on joue à cette voie.
export function bestTeams(M, d, { fits = () => true, many = 4, width = 160, deep = 26 } = {}) {
  if (!M.n) return [];
  const foes = seats(M, d.them);
  const out = taken(d);
  const held = seats(M, d.us);
  const pair = (v, c, u, a) => 0.5 * (Math.log(lift(M, M.mate, v, c, a, PAIR, M.eq)) + Math.log(lift(M, M.mate, u, a, c, PAIR, M.eq)));
  let beam = [{ team: held, s: 0, mag: held.reduce((t, c) => t + (c === null ? 0 : M.mag[c]), 0), wall: held.some((c) => c !== null && M.wall[c]) }];
  for (const v of FIVE) {
    if (held[v] !== null) continue;
    const near = [];
    for (let c = 0; c < M.N; c += 1) if (!out.has(M.ids[c]) && fits(v, M.ids[c])) near.push([c, alone(M, v, c, foes).z]);
    near.sort((x, y) => y[1] - x[1]);
    const next = [];
    for (const b of beam) {
      for (const [c, z] of near.slice(0, deep)) {
        if (b.team.includes(c)) continue;
        let s = b.s + z + MIX * M.mag[c] * (0.5 - 0.25 * b.mag) + (!b.wall && M.wall[c] ? WALL : 0);
        for (const u of FIVE) if (b.team[u] !== null) s += pair(v, c, u, b.team[u]);
        next.push({ team: b.team.map((x, u) => (u === v ? c : x)), s, mag: b.mag + M.mag[c], wall: b.wall || !!M.wall[c] });
      }
    }
    if (next.length) beam = next.sort((x, y) => y.s - x.s).slice(0, width);
  }
  const picked = [];
  for (const b of beam) {
    if (picked.every((p) => p.team.filter((c, u) => c !== b.team[u]).length > 1)) picked.push(b);
    if (picked.length === many) break;
  }
  return picked.map((b) => b.team.map((c) => (c === null ? null : M.ids[c])));
}

/* ---------- Qui bannir, qui est fort ---------- */

const presenceAt = (M, v, c) => (M.ban[c] * partOf(M, v, c) + 2 * M.pick[v][c]) / M.there[c];
const TIERS = [[0.5, 'S+'], [0.3, 'S'], [0.15, 'A'], [0.05, 'B'], [0, 'C']];

// Place de chaque champion à cette voie (null : toutes). pros : part des parties où il y est pris, ou banni, quand il est disponible. Aucun niveau à qui n'y joue jamais.
export function tiers(M, v = null) {
  const out = new Map();
  for (let c = 0; c < M.N; c += 1) {
    if (!M.there[c]) continue;
    const pros = v === null ? (M.ban[c] + 2 * M.eq[c]) / M.there[c] : presenceAt(M, v, c);
    if (v === null || M.pick[v][c] ? !pros : pros < 0.05) continue;
    out.set(M.ids[c], { pros: Math.min(1, pros), tier: TIERS.find(([from]) => pros >= from)[1] });
  }
  return out;
}

// Bans à faire : ce que les pros bannissent, et ce que l'adversaire prendrait contre cette équipe. [{ id, score, ban, take, v }]
export function banList(M, d, { side = 'us' } = {}) {
  if (!M.n) return [];
  const other = side === 'us' ? 'them' : 'us';
  const open = FIVE.filter((v) => !d[other]?.[v]);
  const take = new Map();
  for (const v of open) for (const { id, share } of advise(M, d, v, { side: other })) { const t = take.get(id) || { sum: 0, best: 0, v }; t.sum += share; if (share > t.best) { t.best = share; t.v = v; } take.set(id, t); }
  const out = taken(d);
  return M.ids.map((id, c) => {
    const t = take.get(id);
    if (out.has(id) || !t) return null; // toutes ses voies sont prises : il ne peut plus venir
    const ban = M.there[c] ? M.ban[c] / M.there[c] : 0;
    const will = Math.min(0.95, t.sum);
    const fits = open.some((v) => partOf(M, v, c) > 0);
    return { id, ban, take: will, v: t.v, score: (fits ? ban : 0) + (1 - ban) * will };
  }).filter((x) => x?.score > 0).sort((x, y) => y.score - x.score);
}

/* ---------- Bilans ---------- */

const tally = () => ({ n: 0, w: 0, k: 0 }); // parties, gagnées, dont on connaît le résultat
const add = (t, won) => { t.n += 1; if (won !== null) { t.k += 1; if (won) t.w += 1; } return t; };
const into = (map, key, won) => { if (!map.has(key)) map.set(key, tally()); add(map.get(key), won); };
export const rate = (t) => (t?.k ? t.w / t.k : null);

// Tout ce qu'on sait d'un champion dans ces parties, à une voie ou à toutes. mates, foes, duel, items : Map -> { n, w, k }
export function record(games, id, v = null) {
  const r = { ...tally(), bans: 0, games: games.length, lanes: FIVE.map(tally), mates: new Map(), foes: new Map(), duel: new Map(), items: new Map(), fast: tally(), slow: tally(), last: '' };
  const times = games.map((x) => x.d).filter(Boolean).sort((a, b) => a - b);
  r.middle = times.length ? Math.round(times[times.length >> 1] / 60) * 60 : null; // durée qui sépare les parties courtes des longues, à la minute
  for (const x of games) {
    if (x.ab.includes(id) || x.bb.includes(id)) r.bans += 1;
    for (const [us, them] of SIDES) {
      const u = x[us].indexOf(id);
      if (u < 0) continue;
      const won = x.g ? x.g === us : null;
      add(r.lanes[u], won);
      if (v !== null && u !== v) continue;
      add(r, won);
      if (x.j > r.last) r.last = x.j;
      for (const q of FIVE) { if (q !== u && x[us][q]) into(r.mates, x[us][q], won); if (x[them][q]) into(r.foes, x[them][q], won); }
      if (x[them][u]) into(r.duel, x[them][u], won);
      for (const o of new Set(x[`i${us}`]?.[u] || [])) if (o) into(r.items, o, won);
      if (x.d && r.middle) add(x.d < r.middle ? r.fast : r.slow, won);
    }
  }
  return r;
}

// Objets achetés contre ces champions, par tous ceux qui les ont affrontés : Map -> { n, w, k }
export function itemsAgainst(games, foes) {
  const out = new Map();
  for (const x of games) {
    for (const [us, them] of SIDES) {
      if (!x[`i${us}`] || !foes.some((c) => x[them].includes(c))) continue;
      const won = x.g ? x.g === us : null;
      for (const bag of x[`i${us}`]) for (const o of new Set(bag || [])) if (o) into(out, o, won);
    }
  }
  return out;
}

/* ---------- La composition ---------- */

// list : champions { mag, vrai, deg, res, ini, pro, ctl }, sans les inconnus. Chaque note va de 0 à 10.
export function shape(list) {
  const has = list.filter(Boolean);
  if (!has.length) return null;
  const sum = (key) => has.reduce((t, c) => t + (c[key] || 0), 0);
  const two = (key, goal) => Math.min(10, Math.round((10 * sum(key)) / goal)); // goal : ce qui suffit à une équipe de cinq
  const hit = has.reduce((t, c) => t + c.deg, 0);
  const part = (f) => has.reduce((t, c) => t + c.deg * f(c), 0) / hit;
  const pure = part((c) => (c.vrai || 0) / 100);
  const mag = part((c) => ((100 - (c.vrai || 0)) / 100) * (c.mag / 100));
  return { n: has.length, front: Math.min(10, Math.round((10 * has.reduce((t, c) => t + Math.max(0, c.res - 1), 0)) / 5)), engage: two('ini', 7), guard: two('pro', 6), lock: two('ctl', 10), mag, pure, phys: 1 - mag - pure };
}
