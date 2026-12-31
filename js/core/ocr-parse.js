// Transforme les mots lus sur une capture de Wild Rift en lignes de joueurs. Tout est ensuite relu par la personne.
// Entrée : { width, height, words: [{ t, x, y, w, h }], again: deuxième lecture à une autre taille }. Rien n'est à une place fixe : téléphone et tablette n'ont pas
// les mêmes proportions. On part des colonnes de nombres et de l'écart entre deux lignes (« pas »).
import { LINES, num, median, groups, join, DOTS, header, likeness, agreed } from './ocr-words.js';
import { readPage, pageOf } from './ocr-pages.js';

export { likeness };

const GOLD = /^\d{1,2}[ .,]?\d{3}\D?$/;
// Petit nombre (0 à 99). Un 0 ou un 1 seul est parfois lu comme une lettre.
const small = (t) => (/^\d{1,2}$/.test(t) ? Number(t) : /^[Oo]$/.test(t) ? 0 : /^[Il|]$/.test(t) ? 1 : null);

// Hauteur des lignes de joueurs, d'après les nombres alignés
function lines(list) {
  const h = median(list.map((w) => w.h));
  const rows = groups(list, 'cy', h).map((g) => g.at);
  const pitch = Math.min(...rows.slice(1).map((y, i) => y - rows[i]).filter((d) => d > 2 * h));
  if (!Number.isFinite(pitch)) return { rows, pitch: 5 * h };
  // Une ligne où rien n'a été lu laisse un trou
  const full = rows.slice(0, 1);
  for (const y of rows.slice(1)) {
    while (y - full[full.length - 1] > 1.5 * pitch) full.push(full[full.length - 1] + pitch);
    full.push(y);
  }
  return { rows: full.slice(0, LINES), pitch };
}

/* ---------- Tableau de fin de partie ---------- */

// Kills, morts et assists sont trois colonnes à écart égal. Une barre de « 7 / 1 / 11 » lue comme un 1 ou un 7 tombe entre deux
// colonnes : elle reste de côté.
function trio(list, pitch, line) {
  const n = list.map((g) => new Set(g.items.map(line)).size);
  let best = null;
  for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) for (let k = j + 1; k < list.length; k += 1) {
    const a = list[j].at - list[i].at;
    const b = list[k].at - list[j].at;
    if (Math.min(a, b) < 0.25 * pitch || Math.max(a, b) > 0.55 * pitch || Math.abs(a - b) > 0.14 * pitch) continue;
    const s = n[i] + n[j] + n[k] - 4 * Math.abs(a - b) / pitch;
    if (!best || s > best.s) best = { s, cols: [list[i], list[j], list[k]] };
  }
  return best?.cols || null;
}

// Les nombres d'un côté : colonnes kills, morts, assists, et points du jeu à droite de l'or (écran récent)
function numbers(words, rows, pitch, from, to, gold) {
  const line = (w) => rows.findIndex((y) => Math.abs(w.cy - y) < 0.2 * pitch);
  const right = gold ? gold.at - 0.3 * pitch : to;
  const cols = trio(groups(words.filter((w) => w.cx > from && w.cx < right && small(w.t) !== null && line(w) >= 0), 'cx', 0.12 * pitch), pitch, line);
  const pts = gold && groups(words.filter((w) => /^\d{2,4}$/.test(w.t) && w.cx > gold.at + 0.45 * pitch && w.cx < gold.at + 1.4 * pitch
    && rows.some((y) => w.cy - y > 0.05 * pitch && w.cy - y < 0.6 * pitch)), 'cx', 0.15 * pitch).filter((g) => g.items.length >= Math.min(3, rows.length)).sort((a, b) => b.items.length - a.items.length)[0];
  return { cols, pts: pts || null };
}

// Un côté de l'écran, ligne par ligne
function side(words, rows, pitch, from, to, gold, { cols, pts }) {
  const line = (w) => rows.findIndex((y) => Math.abs(w.cy - y) < 0.2 * pitch);
  const inside = words.filter((w) => w.cx > from && w.cx < to);
  if (!cols) return null;
  const first = cols[0].at;
  // Les pseudos sont alignés, à peu près à la même distance des kills sur tous les écrans. Ce qui est lu à leur gauche (icône d'une voie, une ou deux lettres) n'en fait pas partie.
  const step = (cols[2].at - first) / 2;
  const letters = (g) => g.items.reduce((t, w) => t + w.t.length, 0);
  const left = groups(inside.filter((w) => line(w) >= 0), 'x', 0.1 * pitch).filter((g) => new Set(g.items.map(line)).size >= 3 && Math.abs((first - g.at) / step - 5) < 0.75)
    .sort((a, b) => letters(b) - letters(a))[0]?.at ?? first - (from ? 4.78 : 4.65) * step;
  // Sur les anciens écrans, le niveau, sous le portrait, donne la place du portrait. Un chiffre tout seul est une icône mal lue.
  const levels = groups(inside.filter((w) => w.cx < first - 0.8 * pitch && rows.some((y) => w.cy - y > 0.2 * pitch && w.cy - y < 0.6 * pitch) && small(w.t) !== null && small(w.t) <= 20), 'cx', 0.16 * pitch)
    .filter((g) => g.at < left - 0.2 * pitch && new Set(g.items.map((w) => rows.filter((y) => y < w.cy).length)).size >= Math.min(3, rows.length - 1)).sort((a, b) => b.items.length - a.items.length)[0];
  const lx = levels?.at ?? null;
  const low = levels ? median(levels.items.map((w) => { const y = rows.filter((v) => v < w.cy).pop(); return w.cy - y; })) : 0;
  const near = inside.filter((w) => line(w) >= 0 && w.cx < first - 0.2 * pitch && w.x > left - 0.2 * pitch && !(w.t.length <= 2 && w.cx > first - 0.55 * pitch)); // sorts d'invocateur pris pour des lettres
  const radius = lx !== null ? (left - lx) / 1.2 : null;
  // Sous l'or d'une ligne ordinaire, les points sont au milieu ; sous le badge MVP ou SVP, ils descendent
  const low2 = pts ? median(pts.items.map((w) => w.cy - rows.filter((y) => y < w.cy).pop())) : 0;

  const out = rows.map((y, i) => {
    const pick = (g) => g?.items.filter((w) => line(w) === i).sort((p, q) => Math.abs(p.cx - g.at) - Math.abs(q.cx - g.at))[0];
    const [k, d, a] = cols.map((g) => { const w = pick(g); return w ? small(w.t) : null; });
    let name = near.filter((w) => line(w) === i).sort((p, q) => p.x - q.x);
    if (name.length > 1 && name[0].t.length === 1 && name[1].x - name[0].x > 0.2 * pitch) name = name.slice(1); // blason du club devant le pseudo
    const g = pick(gold);
    const label = join(name);
    const points = pts?.items.find((w) => w.cy > y && w.cy - y < 0.6 * pitch);
    const letter = !pts && inside.find((w) => /^[SA]$/.test(w.t) && Math.abs(w.x - left) < 0.25 * pitch && w.cy - y > 0.2 * pitch && w.cy - y < 0.5 * pitch);
    const mark = words.find((w) => /^[MS]VP$/i.test(w.t) && Math.abs(w.cy - y) < 0.4 * pitch && w.cx > (gold ? gold.at + 0.35 * pitch : first) && w.cx < (gold ? gold.at + 1.4 * pitch : to));
    return {
      y, name: label.replace(DOTS, ''), short: DOTS.test(label), k, d, a, gold: g ? num(g.t) : null, pts: points ? num(points.t) : null, py: points ? points.cy : null, grade: letter?.t || null, mvp: mark ? mark.t.toUpperCase() : null,
      best: points ? points.cy - y > low2 + 0.15 * pitch : undefined,
      face: radius ? { x: lx, y: y + low - 0.79 * radius, r: radius } : null,
      medal: radius && gold ? { x: gold.at + (g ? g.w / 2 : 0.27 * pitch) + radius, y: y + low - 0.75 * radius } : null,
    };
  });
  // Où sont les nombres et les pseudos, pour les relire sur l'image
  return { rows: out, grid: { pitch, left, cols: cols.map((g) => g.at), gold: gold?.at ?? null, pts: pts?.at ?? null } };
}

function score(words, res) {
  const golds = words.filter((w) => GOLD.test(w.t) && num(w.t) >= 1000 && num(w.t) <= 60000);
  if (golds.length < 3) return;
  const { rows, pitch } = lines(golds);
  const cols = groups(golds, 'cx', 0.3 * pitch).filter((g) => g.items.length >= 2).sort((a, b) => b.items.length - a.items.length).slice(0, 2).sort((a, b) => a.at - b.at);
  if (!cols.length) return;
  const end = cols[0].at + 0.5 * pitch;
  const zones = [[0, end, cols[0]], [end, cols[1] ? cols[1].at + 0.5 * pitch : Infinity, cols[1] || null]];
  const found = zones.map((z) => numbers(words, rows, pitch, ...z));
  // Colonnes illisibles d'un côté : elles sont à la même distance de l'or que de l'autre
  found.forEach((f, i) => {
    const o = found[1 - i];
    if (f.cols || !o.cols || !zones[i][2] || !zones[1 - i][2]) return;
    f.cols = o.cols.map((g) => { const at = zones[i][2].at + g.at - zones[1 - i][2].at; return { at, items: words.filter((w) => small(w.t) !== null && Math.abs(w.cx - at) < 0.12 * pitch) }; });
  });
  const both = zones.map((z, i) => side(words, rows, pitch, ...z, found[i])).filter(Boolean);
  const kept = (r) => r.k !== null || r.d !== null || r.gold !== null;
  res.sides = both.map((s) => s.rows.filter(kept));
  res.grid = both.map((s) => s.grid);

  // Total des kills de chaque équipe, en gros de part et d'autre du résultat : il complète un kill non lu et vérifie les autres
  const digits = median(words.filter((w) => small(w.t) !== null).map((w) => w.h));
  const { win, guess, title, dur, above } = header(words, rows[0] - 0.4 * pitch, res.height, digits);
  Object.assign(res, { win, guess, title, dur });
  const totals = above.filter((w) => /^\d{1,3}$/.test(w.t) && w.h > 1.35 * digits).sort((a, b) => a.x - b.x);
  if (totals.length === 2 && res.sides.length === 2) res.totals = totals.map((w) => num(w.t));
}

const sum = (s, k) => s.reduce((t, r) => t + (r[k] ?? 0), 0);

// Les totaux affichés en haut contrôlent la lecture. Les kills d'une équipe font son total ; ses morts font les kills de l'autre,
// ou un peu plus (une exécution compte une mort sans kill). Ce qui tombe juste n'est plus à vérifier, ce qui est impossible le devient.
// made : nombre pas lu, mais déduit du total
export function settle(res) {
  res.checked = false;
  if (res.kind !== 'score' || !res.totals) return res;
  const known = (s, k) => s.length === LINES && s.every((r) => r[k] !== null);
  const doubt = (r, k, on = true) => { r.doubt = [...(r.doubt || []).filter((x) => x !== k), ...(on ? [k] : [])]; };
  res.sides.forEach((s, i) => {
    if (s.length < LINES) return;
    for (const [k, total] of [['k', res.totals[i]], ['d', res.totals[1 - i]]]) {
      const missing = s.filter((r) => r[k] === null);
      const left = total - sum(s, k);
      if (missing.length === 1 && left >= 0 && left < 60) {
        const [r] = missing;
        r[k] = left;
        (r.made ||= []).push(k);
        doubt(r, k, k === 'd' || s.some((x) => x !== r && x.doubt?.includes(k)));
      }
      if (!known(s, k) || s.some((r) => r.made?.includes(k))) continue; // déduit du total : il ne peut plus servir de contrôle
      const off = sum(s, k) - total;
      if (off === 0) s.forEach((r) => doubt(r, k, false));
      else if ((k === 'k' || off < 0 || off > 3) && !s.some((r) => r.doubt?.includes(k))) s.forEach((r) => doubt(r, k));
    }
    for (const r of s) if (r.a !== null && r.k !== null && r.a > res.totals[i] - r.k) doubt(r, 'a'); // on n'assiste pas ses propres kills
  });
  res.checked = res.sides.length === 2 && res.sides.every((s, i) => known(s, 'k') && sum(s, 'k') === res.totals[i]);
  return res;
}

// Deux lectures de la même image : l'une comble les trous de l'autre, un désaccord est signalé
function merge(a, b) {
  const keys = keysOf(a);
  const filled = (r) => r.sides.flat().reduce((t, x) => t + keys.filter((k) => typeof x[k] === 'number').length + 1, 0);
  const [res, other] = filled(b) > filled(a) ? [b, a] : [a, b];
  for (const k of ['win', 'guess', 'title', 'dur', 'totals']) res[k] ??= other[k];
  if (res.sides.length !== other.sides.length) return res;
  res.grid = res.grid.map((g, i) => (g && other.grid[i] ? { ...g, left: g.left ?? other.grid[i].left, gold: g.gold ?? other.grid[i].gold, pts: g.pts ?? other.grid[i].pts } : g || other.grid[i]));
  res.sides.forEach((s, i) => {
    const near = s.length > 1 ? 0.3 * Math.abs(s[1].y - s[0].y) : 20;
    for (const r of s) {
      const x = other.sides[i].find((o) => Math.abs(o.y - r.y) < near);
      if (!x) continue;
      for (const k of keys) {
        if (typeof x[k] === 'number') r.seen[k] = [...new Set([...(r.seen[k] || []), x[k]])];
        if (r[k] === null) r[k] = x[k] ?? null;
        else if (typeof x[k] === 'number' && x[k] !== r[k]) {
          // Pour les kills, le total de l'équipe départage
          if (k === 'k' && res.totals && s.length === LINES && sum(s, 'k') - r.k + x.k === res.totals[i]) r.k = x.k;
          else if (!(k === 'k' && res.totals && sum(s, 'k') === res.totals[i])) (r.doubt ||= []).push(k);
        }
      }
      for (const k of ['name', 'grade', 'mvp', 'face', 'medal']) r[k] ||= x[k];
      r.best ??= x.best;
      r.spelt = [r.name, x.name];
      if (x.name && x.name !== r.name) { r.alt = x.name; r.name = agreed(r.spelt); }
      if (r.short && x.name.length > r.name.length && x.name.startsWith(r.name)) r.name = x.name;
    }
  });
  return res;
}

// Ce que chaque écran donne, dans l'ordre où on le vérifie
export const keysOf = (res) => (res.kind === 'stats' ? pageOf(res.page)?.keys?.filter(Boolean) || [] : ['k', 'd', 'a', 'gold', 'pts']);

function parse(list, height) {
  const words = list.map((w) => ({ ...w, cx: w.x + w.w / 2, cy: w.y + w.h / 2 }));
  const res = { kind: 'score', page: null, win: null, dur: null, sides: [], grid: [], mine: 0, found: 0, totals: null, checked: false, height };
  score(words, res);
  if (!res.sides.length) readPage(words, res);
  delete res.above;
  delete res.height;
  // seen : tout ce qu'Android a lu dans chaque case, d'une lecture à l'autre
  for (const r of res.sides.flat()) r.seen = Object.fromEntries(keysOf(res).filter((k) => typeof r[k] === 'number').map((k) => [k, [r[k]]]));
  return res;
}

export function parseCapture(data, people = []) {
  let res = parse(data.words, data.height);
  const two = data.again && parse(data.again, data.height);
  if (two) res = two.kind === res.kind && two.page === res.page ? merge(res, two) : two.sides.length > res.sides.length || (two.sure || 0) > (res.sure || 0) ? two : res;
  settle(res);
  res.found = res.sides.reduce((t, s) => t + s.length, 0);
  // Notre équipe est à gauche, sauf si nos joueurs sont en face (capture envoyée par un adversaire)
  res.mine = clubSide(res.sides, people) || 0;
  return res;
}

/* ---------- Pseudos ---------- */

// names : pseudos en jeu déjà vus ; alt : pseudo vu par la deuxième lecture
const alike = (r, p) => Math.max(...[p.name, String(p.riotId || '').split('#')[0], ...(p.names || [])].map((n) => Math.max(likeness(r.name, n), likeness(r.alt, n))));

// De quel côté est le club ? 0 à gauche, 1 à droite, null si aucun de ses joueurs n'est là. Un seul pseudo seulement ressemblant
// ne suffit pas : ce peut être quelqu'un d'autre.
export function clubSide(sides, people) {
  const by = new Map(people.map((p) => [p.id, p]));
  const score = sides.map((s) => Object.entries(matchPlayers(s, people)).reduce((t, [i, id]) => t + (alike(s[i], by.get(id)) >= 0.85 ? 1 : 0.4), 0));
  if (Math.max(0, ...score) < 0.8) return null;
  return score[1] > score[0] ? 1 : 0;
}

export function matchPlayers(rows, people) {
  const pairs = [];
  rows.forEach((r, i) => people.forEach((p) => {
    const s = alike(r, p);
    if (s >= 0.7) pairs.push({ i, id: p.id, s });
  }));
  const out = {};
  for (const x of pairs.sort((a, b) => b.s - a.s)) if (!(x.i in out) && !Object.values(out).includes(x.id)) out[x.i] = x.id;
  return out;
}
