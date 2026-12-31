// L'onglet Stats du jeu, « Comparaison des stats » : un tableau par équipe, cinq joueurs, trois ou cinq colonnes de nombres sous les
// pseudos. Seule sa première page, « Général », est gardée ; les autres sont reconnues pour pouvoir le dire.
// La forme des colonnes dit de quelle page il s'agit : ça marche dans toutes les langues du jeu.
import { fold } from './format.js';
import { LINES, num, median, groups, join, DOTS, header, likeness, agreed } from './ocr-words.js';

// is : forme de chaque colonne. n nombre, s nombre suivi de sa part en %, p pourcentage seul, d nombre à virgule.
// keys : stat où va la colonne ; null pour la participation, qui se calcule avec le K/D/A. Sans keys, la page n'est pas gardée.
const PAGES = [
  { id: 'general', is: 'snsps', keys: ['dmg', 'taken', 'heal', null, 'gold'], title: /general|allgemein|obshee/ },
  { id: 'old', is: 'snps', keys: ['dmg', 'taken', null, 'gold'] }, // l'écran d'avant, à quatre colonnes
  { id: 'team', is: 'psnnn', title: /equipe|team|equipo|squadra|druzyna/ },
  { id: 'dealt', is: 'sdnnn', title: /inflig|dealt|verursacht|inflitt|causad/ },
  { id: 'taken', is: 'ssndn', title: /subi|taken|erlitten|recibid|sofrid/ },
  { id: 'gold', is: 'snnnn', title: /^p\.?o\.?$|gold|^or$|^oro$|^ouro$/ },
  { id: 'vision', is: 'nnn', title: /vision|sicht|visao|visione/ },
  { id: 'xp', is: 'nnnnn', title: /^xp$|^ep$|^exp/ },
];
export const pageOf = (id) => PAGES.find((p) => p.id === id) || null;

const NUMBER = /^\d{1,3}(?:[ .,]?\d{3})*$|^\d{4}$/;
const RATIO = /^\d[.,]\d$/;

// Les cinq lignes de nombres, à écart égal
function comb(lines, h) {
  let best = null;
  lines.forEach((a, i) => lines.slice(i + 1).forEach((b) => {
    for (let m = 1; m < LINES; m += 1) {
      const pitch = (b.at - a.at) / m;
      if (pitch < 4 * h) continue;
      for (let from = 0; from + m < LINES; from += 1) {
        const hit = Array.from({ length: LINES }, (_, n) => lines.find((l) => Math.abs(l.at - a.at - (n - from) * pitch) < 0.09 * pitch));
        const s = hit.reduce((t, l) => t + (l?.items.length || 0), 0);
        if (hit.filter(Boolean).length >= 4 && (!best || s > best.s)) best = { s, seen: hit.map(Boolean), rows: hit.map((l, n) => l?.at ?? a.at + (n - from) * pitch) };
      }
    }
  }));
  if (!best) return null;
  // Droite passant au mieux par les lignes vues : plus précise que chacune
  const seen = best.rows.map((y, n) => [n, y]).filter(([n]) => best.seen[n]);
  const mn = seen.reduce((t, [n]) => t + n, 0) / seen.length;
  const my = seen.reduce((t, [, y]) => t + y, 0) / seen.length;
  const pitch = seen.reduce((t, [n, y]) => t + (n - mn) * (y - my), 0) / seen.reduce((t, [n]) => t + (n - mn) ** 2, 0);
  return { pitch, rows: best.rows.map((_, n) => my + (n - mn) * pitch) };
}

// Une ligne de mots -> nombres entiers (« 247 812 » en deux morceaux), avec leur part en % s'il y en a une
function cells(words, pitch) {
  const out = [];
  for (const w of [...words].sort((a, b) => a.x - b.x)) {
    const last = out[out.length - 1];
    const gap = last ? w.x - last.x - last.w : Infinity;
    if (/%$/.test(w.t)) {
      if (last && last.is !== 'p' && gap < 0.3 * pitch) last.is = 's'; else out.push({ x: w.x, w: w.w, is: 'p' });
    } else if (RATIO.test(w.t)) out.push({ x: w.x, w: w.w, is: 'd' });
    else if (NUMBER.test(w.t)) {
      if (last?.is === 'n' && gap < 0.12 * pitch && /^\d{3}$/.test(w.t) && num(last.t) > 0) { last.t += w.t; last.w = w.x + w.w - last.x; } else out.push({ x: w.x, w: w.w, is: 'n', t: w.t });
    }
  }
  return out;
}

// Écart entre deux colonnes : le plus grand qui explique le début de presque tous les nombres
function spacing(offsets, pitch) {
  let best = { n: 0 };
  for (let s = 2.8 * pitch; s >= 1.05 * pitch; s -= 0.01 * pitch) {
    const fit = offsets.map((o) => [o - Math.round(o / s) * s, Math.round(o / s)]).filter(([e, n]) => Math.abs(e) < 0.1 * pitch && n >= 1 && n <= (s > 1.8 * pitch ? 2 : 4));
    const err = fit.reduce((t, [e]) => t + Math.abs(e), 0) / (fit.length || 1);
    if (fit.length > best.n || (fit.length === best.n && s > 0.8 * best.s && err < best.err)) best = { n: fit.length, s, err };
  }
  return best.n >= 3 ? best.s : null;
}

// Remplit res : kind, page, sides, grid. Renvoie faux si ce n'est pas une page de stats.
export function readPage(words, res) {
  const nums = words.filter((w) => /%$/.test(w.t) || RATIO.test(w.t) || NUMBER.test(w.t));
  if (nums.length < 10) return false;
  const h = median(nums.map((w) => w.h));
  const found = comb(groups(nums, 'cy', 0.6 * h), h);
  if (!found) return false;
  const { rows, pitch } = found;

  // Les pseudos sont au-dessus des nombres, alignés à gauche de chaque tableau
  const names = rows.map((y) => words.filter((w) => y - w.cy > 0.1 * pitch && y - w.cy < 0.45 * pitch));
  const edges = groups(names.flatMap((l, row) => l.map((w) => ({ x: w.x, row }))), 'x', 0.1 * pitch).filter((g) => new Set(g.items.map((w) => w.row)).size >= 3);
  if (!edges.length) return false;
  const lefts = [edges[0].at];
  const other = [...edges].reverse().find((g) => g.at - lefts[0] > 4 * pitch);
  if (other) lefts.push(other.at);

  const tables = lefts.map((left, i) => rows.map((y) => cells(nums.filter((w) => Math.abs(w.cy - y) < 0.12 * pitch && w.x > left - 0.15 * pitch && w.x < (lefts[i + 1] ?? Infinity) - 0.3 * pitch), pitch)));
  const step = spacing(tables.flatMap((t, i) => t.flat().map((c) => c.x - lefts[i])).filter((o) => o > 0.5 * pitch), pitch);
  if (!step) return false;
  const count = step > 1.8 * pitch ? 3 : 5;
  const col = (c, i) => Math.round((c.x - lefts[i]) / step);

  // Quelle page ? Chaque colonne vote pour sa forme, le titre en haut à droite départage
  const shape = Array.from({ length: count }, (_, n) => {
    const seen = tables.flatMap((t, i) => t.flat().filter((c) => col(c, i) === n).map((c) => c.is));
    return Object.fromEntries(['n', 's', 'p', 'd'].map((k) => [k, seen.length ? seen.filter((x) => x === k).length / seen.length : 0]));
  });
  const top = words.filter((w) => w.cy < rows[0] - 0.7 * pitch && w.x > lefts[lefts.length - 1] + 2.5 * pitch).map((w) => fold(w.t));
  const page = PAGES.filter((p) => p.is.length === count || (p.id === 'old' && count === 5 && !tables.flatMap((t, i) => t.flat().filter((c) => col(c, i) === 4)).length))
    .map((p) => ({ p, s: [...p.is].reduce((t, k, n) => t + (shape[n]?.[k] ?? 0), 0) / p.is.length + (p.title && top.some((t) => p.title.test(t)) ? 0.4 : 0) }))
    .sort((a, b) => b.s - a.s)[0];
  if (!page || page.s < 0.6) return false;

  Object.assign(res, header(words, rows[0] - 0.7 * pitch, res.height), { kind: 'stats', page: page.p.id, sure: page.s });
  const totals = res.above.filter((w) => /^\d{1,3}$/.test(w.t) && w.h > 1.5 * h && w.cy < rows[0] - pitch && (w.c ?? 1) > 0.8).sort((a, b) => a.x - b.x); // sans la flèche ni les icônes des colonnes, parfois lues comme des chiffres
  if (totals.length === 2) res.totals = totals.map((w) => num(w.t));
  res.sides = tables.map((t, i) => rows.map((y, r) => {
    const label = join(names[r].filter((w) => w.x > lefts[i] - 0.15 * pitch && w.x < lefts[i] + 0.75 * count * step - 0.3 * pitch));
    const row = { y, name: label.replace(DOTS, ''), short: DOTS.test(label) };
    page.p.keys?.forEach((k, n) => {
      if (!k) return;
      const c = t[r].find((x) => col(x, i) === n && x.is !== 'p' && x.is !== 'd');
      row[k] = c ? num(c.t) : null;
    });
    return row;
  }));
  res.grid = lefts.map((left) => ({ pitch, left, step }));
  return true;
}

/* ---------- Ranger une page dans sa partie ---------- */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// L'or monte encore un peu entre la fin de la partie et l'onglet Stats : à quelques points près, c'est le même
const close = (a, b) => isNum(a) && isNum(b) && Math.abs(a - b) <= 20;

// Qui est qui, d'après les pseudos, ou l'or quand un pseudo est illisible. Ceux qui restent sont appariés par leur place : les deux
// écrans ont le même ordre (ordered : l'autre équipe l'a confirmé).
function pair(list, rows, spell, ordered) {
  const alike = (x, r) => Math.max(close(x.gold, r.gold) ? (x.gold === r.gold ? 0.9 : 0.85) : 0, ...spell(r).filter(Boolean).map((n) => likeness(x.name, n)));
  const all = list.flatMap((x, i) => rows.map((r, j) => ({ i, j, s: alike(x, r) })));
  const out = [];
  for (const p of all.sort((a, b) => b.s - a.s)) if (p.s >= 0.7 && !out.some((o) => o.i === p.i || o.j === p.j)) out.push(p);
  const left = list.map((_, i) => i).filter((i) => !out.some((o) => o.i === i));
  const free = rows.map((_, j) => j).filter((j) => !out.some((o) => o.j === j));
  if (left.length === free.length && (left.length === 1 || ((ordered || out.length >= 2) && out.every((o) => o.i === o.j)))) left.forEach((i, n) => out.push({ i, j: free[n], s: 0 }));
  return out.map((o) => ({ x: list[o.i], r: rows[o.j], s: o.s, same: o.i === o.j }));
}

// Paires [joueur de la page, ligne de la partie] si c'est bien la même partie, sinon null. sides : les deux équipes de la partie ;
// spell(r) : les pseudos connus d'une ligne. Ils ne suffisent pas : d'une partie à l'autre d'un match, ce sont les mêmes.
// Il faut aussi le même or, ou à peu près le même avec le même score, ou à défaut le même score final.
export function pairUp(page, sides, spell = (r) => [r.name, r.alt]) {
  const keys = pageOf(page.page)?.keys?.filter(Boolean) || [];
  let best = null;
  for (const turn of [[0, 1], [1, 0]]) {
    const tables = page.sides.map((list, i) => (sides[turn[i]] ? pair(list, sides[turn[i]], spell) : []));
    const all = tables.flatMap((l, i) => { const o = tables[1 - i] || []; return !l.length && o.length >= 3 && o.every((p) => p.same) && sides[turn[i]] ? pair(page.sides[i], sides[turn[i]], spell, true) : l; });
    const named = all.filter((p) => p.s >= 0.8).length;
    if (named < 3 || (best && named <= best.named)) continue;
    const both = all.flatMap(({ x, r }) => keys.filter((k) => isNum(x[k]) && isNum(r[k]) && !x.doubt?.includes(k)).map((k) => [k, x[k], r[k]]));
    const agree = (part) => both.filter(([k, a, b]) => (k === 'gold' ? close(a, b) || Math.abs(a - b) <= part * b : a === b)).length >= 0.6 * both.length;
    const kills = turn.map((t) => (sides[t]?.length && sides[t].every((r) => isNum(r.k)) ? sides[t].reduce((s, r) => s + r.k, 0) : null));
    const off = page.totals && kills.every(isNum) ? Math.max(...page.totals.map((v, i) => Math.abs(v - kills[i]))) : null; // écart entre les deux scores
    const same = both.length >= 3 ? agree(0) || (off !== null && off <= 1 && agree(0.03)) : off === null ? named >= 6 : off === 0;
    if (same) best = { named, all };
  }
  return best?.all || null;
}

// Copie les nombres de la page. L'or était déjà là : retrouvé sur les deux écrans, il est sûr.
// Un nombre hésitant est laissé à vérifier (relu : écran « Capture lue »), sinon laissé vide. Renvoie ce qui a été laissé vide.
export function fill(page, pairs, { review = false } = {}) {
  let skipped = 0;
  // L'or a pu monter entre les deux écrans, d'à peu près autant pour tous : celui du tableau reste, et il est confirmé
  const drift = median(pairs.filter(({ x, r }) => isNum(x.gold) && isNum(r.gold)).map(({ x, r }) => x.gold - r.gold)) || 0;
  const agrees = (x, r, k) => (k === 'gold' ? Math.abs(x.gold - r.gold - drift) <= Math.abs(drift) : x[k] === r[k]);
  for (const { x, r } of pairs) {
    for (const k of pageOf(page.page).keys) {
      if (!k || !isNum(x[k])) continue;
      const shaky = !!x.doubt?.includes(k);
      const mark = (on) => { if (review) r.doubt = [...(r.doubt || []).filter((v) => v !== k), ...(on ? [k] : [])]; };
      if (isNum(r[k]) && agrees(x, r, k)) mark(false);
      else if (!isNum(r[k]) || (review && r.doubt?.includes(k) && !shaky)) {
        if (shaky && !review) { skipped += 1; continue; }
        r[k] = x[k];
        mark(shaky);
        if (review && x.pics?.[k]) (r.pics ||= {})[k] = x.pics[k];
      } else if (review && k !== 'gold' && !shaky) { r[k] = x[k]; mark(false); }
    }
    if (review && x.name && !x.short && !r.exact) { r.spelt = [...(r.spelt || [r.name]), x.name]; r.name = agreed(r.spelt); }
  }
  return skipped;
}
