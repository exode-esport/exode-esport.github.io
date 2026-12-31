// Ce que le tableau de fin de partie montre sans l'écrire : médailles (S, A, MVP ou SVP), camp, voies, qui a pris la capture, et les symboles
// du premier sang et de la première tour.
import { sample, nameLeft } from './portraits.js';

// Modèle : clarté de 0 à 9 sur une petite grille carrée ; « half » est son demi-côté, en rayons de portrait
function model(half, digits) {
  const side = Math.sqrt(digits.length);
  const at = [...digits].map((_, i) => [i % side, Math.floor(i / side)].map((c) => (c / (side - 1) * 2 - 1) * half));
  return { n: digits.length, u: at.map((c) => c[0]), v: at.map((c) => c[1]), rgb: new Float32Array(digits.length * 3), want: level(Float32Array.from(digits, Number)) };
}

export function level(list) {
  const mean = list.reduce((t, v) => t + v, 0) / list.length;
  const size = Math.hypot(...list.map((v) => v - mean)) || 1;
  return list.map((v) => (v - mean) / size);
}

const S = model(0.27, '0011333210001257887211123874463111149743321112379863221122468984211222347962111353359621114876884100025665411010011111001');
const A = model(0.27, '0011321100111249721110122799421101238796221122685883211228637952112498889721127855589411386222696103431124441000111111002');
const VP = model(0.7, '0000001110000000001979100000001741681100002731236821002442753675100335344323540012122231112001110111011100020101010200000310011200000021111120000000103010000000004541000');

// Symboles sous les pseudos, tels qu'ils sont dans le jeu (outils/essais/symboles.py) : la goutte du premier sang, la tour de la première tour
const SIGNS = {
  fb: model(1, '0000100000000000001000000000001521000000000386100000000188840000000049997100000117888840000002578886000000243777610000014136740000000234540000000001110000000000000000000'),
  ft: model(1, '0000000000000000002200000000001661000000002365410000001798897200000158998510000003456430000000286682000000018998200000002888830000000144442000000014444200000000000000000'),
};

const clear = (rgb, k) => 0.3 * rgb[k * 3] + 0.59 * rgb[k * 3 + 1] + 0.11 * rgb[k * 3 + 2];

// Le modèle est-il là ? On le cherche un peu autour de l'endroit prévu, de plus en plus finement. wide : premier pas, en parts de r.
function seen(img, x, y, r, m, wide = 0.07) {
  const at = (dx, dy, z) => {
    const rgb = sample(img, x + dx * r, y + dy * r, r * z, m);
    const got = level(Float32Array.from({ length: m.n }, (_, k) => clear(rgb, k)));
    let s = 0;
    for (let k = 0; k < m.n; k += 1) s += got[k] * m.want[k];
    return s;
  };
  let best = { s: -1 };
  const test = (dx, dy, z) => { const s = at(dx, dy, z); if (s > best.s) best = { s, dx, dy, z }; };
  for (const z of [0.9, 1.06]) for (let i = -3; i <= 3; i += 1) for (let j = -3; j <= 3; j += 1) test(i * wide, j * wide, z);
  for (const step of [0.57 * wide, 0.29 * wide, 0.29 * wide]) {
    const { dx, dy, z } = best;
    for (const i of [-step, 0, step]) for (const j of [-step, 0, step]) for (const k of [-step, 0, step]) test(dx + i, dy + j, z + 1.5 * k);
  }
  return best.s;
}

const SURE = 0.82;
const letter = (img, x, y, r) => { const s = seen(img, x, y, r, S); const a = seen(img, x, y, r, A); return Math.max(s, a) < SURE ? null : s > a ? 'S' : 'A'; };

// La médaille donne la note, sauf pour le MVP et le SVP : la leur est la petite lettre sous le pseudo
function medal(img, { face, medal: at }) {
  if (!at) return {};
  if (seen(img, at.x, at.y, face.r, VP) >= SURE) return { best: true, grade: letter(img, face.x + 1.42 * face.r, face.y + 0.6 * face.r, face.r) };
  return { best: false, grade: letter(img, at.x, at.y, face.r) };
}

// Sous le portrait, la plaque du niveau a la couleur du camp sur la carte ; elle est dorée pour la personne qui a pris la capture
const PLATE = { u: [], v: [] };
for (let j = 0; j < 9; j += 1) for (let i = -7; i <= 7; i += 1) { PLATE.u.push(i * 0.06); PLATE.v.push(0.62 + j * 0.04); }
PLATE.n = PLATE.u.length;
PLATE.rgb = new Float32Array(PLATE.n * 3);
function plate(img, { x, y, r }) {
  const rgb = sample(img, x, y, r, PLATE);
  const warm = Array.from({ length: PLATE.n }, (_, k) => rgb[k * 3] - rgb[k * 3 + 2]).sort((a, b) => a - b)[PLATE.n >> 1];
  return warm > 42 ? 'me' : warm > 13 ? 'red' : warm < -12 ? 'blue' : null; // gris : joueur parti
}

// Icônes des voies entre les deux équipes : les lignes sont alors dans l'ordre Baron, Jungle, Mid, Dragon, Support
const BOX = { u: [], v: [] };
for (let j = -4; j <= 4; j += 1) for (let i = -4; i <= 4; i += 1) { BOX.u.push(i / 4); BOX.v.push(j / 4); }
BOX.n = BOX.u.length;
BOX.rgb = new Float32Array(BOX.n * 3);
function lanes(img, left, right) {
  if (left.length !== 5 || right.length !== 5 || [...left, ...right].some((r) => !r.face)) return false;
  const pitch = (right[4].face.y - right[0].face.y) / 4;
  const from = Math.max(...left.map((r) => (r.medal ? r.medal.x + 1.1 * r.face.r : 0)));
  for (let x = right[0].face.x - 0.5 * pitch; x > Math.max(from, right[0].face.x - 1.6 * pitch); x -= 0.04 * pitch) {
    const hits = right.filter(({ face }) => {
      const rgb = sample(img, x, face.y + 0.1 * face.r, 0.12 * pitch, BOX);
      const l = Array.from({ length: BOX.n }, (_, k) => clear(rgb, k)).sort((a, b) => a - b);
      return l[Math.floor(BOX.n * 0.94)] - l[BOX.n >> 1] > 25;
    });
    if (hits.length === 5) return true;
  }
  return false;
}

// Un seul joueur de la partie a chaque symbole. Il est à la même place dans la rangée que les autres : un tous les 0,21 pas, sous le pseudo.
function symbols(img, sides, grid) {
  const first = {};
  for (const [k, m] of Object.entries(SIGNS)) {
    const all = sides.flatMap((rows, i) => {
      const { pitch, cols } = grid[i];
      const from = nameLeft(rows, grid[i]);
      if (from === null) return [];
      const n = Math.floor((cols[0] - 0.5 * pitch - from) / (0.2095 * pitch));
      return rows.flatMap((r) => Array.from({ length: n }, (_, j) => ({ r, i, x: from + (0.062 + 0.2095 * j) * pitch, y: r.y + 0.37 * pitch })).filter((at) => contrast(img, at.x - 0.08 * pitch, at.x + 0.08 * pitch, at.y - 0.08 * pitch, at.y + 0.08 * pitch) > 6)
        .map((at) => ({ ...at, s: seen(img, at.x, at.y, 0.1 * pitch, m, 0.16) })));
    }).sort((a, b) => b.s - a.s);
    const [best, next] = all;
    if (!best || best.s < 0.9 || (next && next.r !== best.r && best.s - next.s < 0.03)) continue;
    best.r[k] = true;
    first[k] = best.i;
  }
  return first;
}

// Écran récent : la ligne de la personne qui a pris la capture a un trait doré sur tout son bord gauche
function gilded({ data, width }, r, pitch, from) {
  const y0 = Math.round(r.y - 0.2 * pitch);
  const y1 = Math.round(r.y + 0.5 * pitch);
  for (let x = Math.max(0, Math.round(from)); x < r.face.x - 1.6 * r.face.r; x += 1) {
    let n = 0;
    for (let y = y0; y < y1; y += 1) { const p = (y * width + x) * 4; if (data[p] > 170 && data[p + 1] > 125 && data[p] - data[p + 2] > 80) n += 1; }
    if (n > 0.8 * (y1 - y0)) return true;
  }
  return false;
}

// Écart entre clair et sombre dans un morceau de l'image : presque nul sur le fond, fort sur un badge
function contrast({ data, width }, x0, x1, y0, y1) {
  let n = 0;
  let sum = 0;
  let sq = 0;
  for (let y = Math.round(y0); y < y1; y += 1) for (let x = Math.round(x0); x < x1; x += 1) {
    const p = (y * width + x) * 4;
    const l = 0.3 * data[p] + 0.59 * data[p + 1] + 0.11 * data[p + 2];
    n += 1; sum += l; sq += l * l;
  }
  return n ? Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)) : 0;
}

// L'équipe de gauche a-t-elle gagné, quand le titre est mal lu ? Le jeu l'écrit en bleu pour une victoire, en rouge pour une défaite. Le fond
// peut être de n'importe quelle couleur : on le regarde juste à côté du titre. Les lettres reconnues et le mot MVP doivent dire la même chose.
export function verdict({ data, width, height }, { title, guess, sides }) {
  const has = (t) => sides.findIndex((s) => s.some((r) => r.mvp === t));
  const votes = [guess ?? null, has('MVP') >= 0 ? has('MVP') === 0 : has('SVP') >= 0 ? has('SVP') === 1 : null];
  const share = (from, to) => {
    let red = 0; let blue = 0; let n = 0;
    for (let y = Math.max(0, Math.round(title.y - 0.4 * title.h)); y < Math.min(height, title.y + 0.4 * title.h); y += 1) for (const s of [-1, 1]) for (let d = from * title.h; d < to * title.h; d += 1) {
      const p = (y * width + Math.round(width / 2 + s * d)) * 4;
      const [r, g, b] = [data[p], data[p + 1], data[p + 2]];
      n += 1; if (r > g + 40 && r > b + 10) red += 1; else if (b > r + 40) blue += 1;
    }
    return n ? [red / n, blue / n] : [0, 0];
  };
  if (title) {
    const [red, blue] = share(0, 2);
    const [red0, blue0] = share(2.3, 2.8);
    votes.push(red - red0 > 0.08 ? false : blue - blue0 > 0.08 || (red < 0.01 && blue > 0.1) ? true : null);
  }
  const sure = new Set(votes.filter((v) => v !== null));
  return sure.size === 1 ? [...sure][0] : null;
}

// Le meilleur de chaque équipe est MVP chez les vainqueurs, SVP chez les perdants
export function crown(sides, win) {
  sides.forEach((s, i) => { if (s.filter((r) => r.best).length === 1) for (const r of s) r.mvp = r.best && win !== null ? (win === (i === 0) ? 'MVP' : 'SVP') : null; });
}

// Une performance chiffrée (410, 652…) à la place des médailles, ou rien du tout selon le mode de jeu. Sous le badge MVP ou SVP, elle
// descend : c'est le meilleur de son équipe. Sans elle, le badge est la seule chose dessinée à droite de l'or.
function recent(img, sides, win, grid) {
  sides.forEach((s, i) => {
    const { pitch, gold, pts } = grid[i];
    if (!pts && gold) {
      const loud = s.map((r) => contrast(img, gold + 0.5 * pitch, gold + pitch, r.y - 0.25 * pitch, r.y + 0.33 * pitch));
      const top = Math.max(...loud);
      s.forEach((r, j) => { r.best = top > 25 && loud[j] === top && loud.filter((v) => v > 0.5 * top).length === 1; });
    }
    for (const r of s) r.me = !!r.face && gilded(img, r, grid[i].pitch, i ? r.face.x - 1.7 * grid[i].pitch : 0);
  });
  crown(sides, win);
  return { left: null, lanes: sides.length === 2 && lanes(img, sides[0], sides[1]), first: symbols(img, sides, grid) };
}

// Complète les lignes lues par ocr-parse.js (positions déjà ramenées à l'image)
export function readMarks(img, sides, win, grid, modern) {
  if (modern) return recent(img, sides, win, grid);
  const tones = sides.map((s) => s.map((r) => (r.face ? plate(img, r.face) : null)));
  sides.forEach((s, i) => s.forEach((r, j) => {
    const m = medal(img, r);
    r.grade = m.grade || r.grade;
    if (r.medal) r.best = m.best;
    r.me = tones[i][j] === 'me';
  }));
  crown(sides, win);
  const count = (i, c) => (tones[i] || []).filter((t) => t === c).length;
  const blue = count(0, 'blue') + count(1, 'red');
  const red = count(0, 'red') + count(1, 'blue');
  return { left: blue > 2 * red ? 'blue' : red > 2 * blue ? 'red' : null, lanes: sides.length === 2 && lanes(img, sides[0], sides[1]) };
}
