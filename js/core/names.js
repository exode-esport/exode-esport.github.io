// Pseudos écrits dans une autre écriture, avec des accents, ou décorés d'un signe rare (〆SAMER〆, VΛLΛR). Le lecteur les relit agrandis,
// avec un lecteur par écriture (Names.java). Ici, les signes lus sont recalés sur l'encre de l'image, puis les douteux sont vérifiés un par un.
import { nameLeft } from './portraits.js';
import { ASIA, shape, ranked, wide, aside, likeWord, table, plain, marked, crossed, bare } from './glyphs.js';

// Signes dont les joueurs décorent leur pseudo : les lecteurs y voient un X, un 2, ou rien
const DECOR = [...'乄乂メ〆〤ツシッジヅ亗彡么々ノ丿丨丶卍卐〇ム彐丂匚刀千卂乇凵爪山丹卩尺工气王神龍鬼天死ღლʚɞΩΨΣΔλΞΦ๛ฅ'];
const TWINS = 'メ乄〆〤乂ノ丿ツシッソンジヅ'; // se ressemblent trop pour croire un lecteur sans vérifier
const HANGUL = /[\uac00-\ud7af]/;
const RTL = /[\u0590-\u08ff]/;
const THAI = /[\u0e00-\u0e7f]/;
const LETTER = /[\p{Script=Latin}\p{Nd}Λ]/u;
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{S}Λ\s]*$/u;
const GOOGLE = ['latn', 'hani', 'jpan', 'kore'];
const OTHERS = ['tha', 'rus', 'ukr', 'ell', 'ara'];

const SURE = 0.6; // confiance au-dessus de laquelle un signe lu par Google est gardé tel quel
const STRONG = 0.85; // Tesseract : au-dessus, le mot est bien dans sa langue
const EM = 0.185; // taille d'un signe d'Asie, en parts de l'écart entre deux lignes du tableau : c'est l'unité de tout ce qui suit
const CAP = 0.745; // hauteur d'une capitale
const LOW = 0.53; // hauteur d'un « x »
const Z = 3; // agrandissement du pseudo

const mean = (l) => (l.length ? l.reduce((t, x) => t + x, 0) / l.length : 0);
const middle = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];

/* ---------- Le pseudo sur l'image ---------- */

// Part d'encre de chaque point, de 0 à 1, et colonnes où il y en a. Le fond, pris au-dessus et au-dessous du pseudo, change le long de
// la ligne ; l'encre est ce qui s'en écarte dans la couleur des lettres, bleue, rouge ou dorée. Même calcul que dans Names.java.
function inkOf(img, { x, y, w, h }) {
  const W = Math.max(1, Math.round(w * Z));
  const H = Math.max(1, Math.round(h * Z));
  const edge = Math.max(2, Math.round(H / 12));
  const reach = Math.round(H / 3);
  const off = [0, 1, 2].map((c) => {
    const v = new Float32Array(W * H);
    for (let j = 0; j < H; j += 1) for (let i = 0; i < W; i += 1) {
      const px = Math.min(img.width - 1.001, Math.max(0, x + i / Z));
      const py = Math.min(img.height - 1.001, Math.max(0, y + j / Z));
      const a = px % 1; const b = py % 1; const p = ((py | 0) * img.width + (px | 0)) * 4 + c; const q = p + img.width * 4;
      v[j * W + i] = (img.data[p] * (1 - a) + img.data[p + 4] * a) * (1 - b) + (img.data[q] * (1 - a) + img.data[q + 4] * a) * b;
    }
    const line = (from) => {
      const l = Array.from({ length: W }, (_, i) => { let s = 0; for (let j = 0; j < edge; j += 1) s += v[(from + j) * W + i]; return s / edge; });
      return l.map((_, i) => mean(l.slice(Math.max(0, i - reach), i + reach + 1)));
    };
    const top = line(0);
    const low = line(H - edge);
    for (let j = 0; j < H; j += 1) for (let i = 0; i < W; i += 1) v[j * W + i] -= top[i] * (1 - j / (H - 1)) + low[i] * (j / (H - 1));
    return v;
  });
  const far = off[0].map((_, k) => off[0][k] ** 2 + off[1][k] ** 2 + off[2][k] ** 2);
  const min = Float32Array.from(far).sort()[Math.floor(far.length * 0.95)];
  const tone = off.map((v) => mean([...v].filter((_, k) => far[k] >= min)));
  const size = 1 + tone.reduce((s, t) => s + t * t, 0);
  const v = far.map((_, k) => Math.max(0, Math.min(1, ((off[0][k] * tone[0] + off[1][k] * tone[1] + off[2][k] * tone[2]) / size - 0.12) / 0.88)));
  const on = Array.from({ length: W }, (_, i) => { let n = 0; for (let j = 0; j < H; j += 1) if (v[j * W + i] > 0.4) n += 1; return n > 1; });
  return { v, W, H, on };
}

const inked = (ink, from, to) => { let n = 0; for (let i = Math.max(0, Math.round(from)); i < Math.min(ink.W, to); i += 1) n += ink.on[i]; return n; };

// Bords de l'encre entre deux colonnes, et sa densité sur une ligne du milieu (parts de la largeur et de la hauteur)
function boxOf({ v, W, H }, from, to) {
  let x0 = W; let x1 = -1; let y0 = H; let y1 = -1;
  for (let y = 0; y < H; y += 1) for (let x = Math.max(0, Math.round(from)); x < Math.min(W, to); x += 1) if (v[y * W + x] > 0.4) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  return { w, h, y0, y1, row: (a, b, share) => { let s = 0; let n = 0; for (let x = Math.round(x0 + a * w); x < x0 + b * w; x += 1) { s += v[Math.round(y0 + share * h) * W + x]; n += 1; } return n ? s / n : 0; } };
}

/* ---------- Recaler les signes lus sur l'encre ---------- */

// Colonne la plus vide autour d'un endroit
function gapAt({ v, W, H }, at, reach) {
  let best = at; let least = Infinity;
  for (let x = Math.max(0, Math.round(at - reach)); x <= Math.min(W - 1, at + reach); x += 1) {
    let s = 0.02 * Math.abs(x - at);
    for (let y = 0; y < H; y += 1) s += v[y * W + x];
    if (s < least) { least = s; best = x; }
  }
  return best;
}

// Coupe un morceau où des lettres se touchent : là où il y a le moins d'encre, sans trop s'écarter des largeurs attendues
function carve({ v, W, H }, a, b, want, em) {
  const n = b - a;
  const scale = n / em / want.reduce((x, y) => x + y, 0);
  const ink = Float32Array.from({ length: n + 1 }, (_, x) => { let s = 0; for (let y = 0; y < H; y += 1) s += v[y * W + Math.min(W - 1, a + x)]; return s / em; });
  const steps = [Float32Array.from({ length: n + 1 }, (_, x) => (x ? Infinity : 0))];
  const back = [];
  want.forEach((w, q) => {
    const now = new Float32Array(n + 1).fill(Infinity);
    const from = new Int16Array(n + 1);
    for (let x = 1; x <= n; x += 1) {
      if (q === want.length - 1 && x < n) continue;
      for (let y = 0; y < x; y += 1) { const s = steps[q][y] + Math.abs((x - y) / em - w * scale) + (x < n ? ink[x] : 0); if (s < now[x]) { now[x] = s; from[x] = y; } }
    }
    steps.push(now);
    back.push(from);
  });
  const cuts = [n];
  for (let q = want.length - 1; q >= 0; q -= 1) cuts.unshift(back[q][cuts[0]]);
  return cuts.map((x) => a + x);
}

// Les lecteurs donnent la place de chaque signe à peu près. Morceaux d'encre et signes sont donc appariés de gauche à droite, au moindre coût :
// une lettre par morceau, plusieurs si elles se touchent, et un signe d'Asie peut prendre plusieurs morceaux.
// Rend { cells: [{ a, b, t, c }], rest: morceaux que rien n'explique }.
function fit(ink, signs, em) {
  const runs = [];
  for (let i = 0; i < ink.W; i += 1) if (ink.on[i]) { const r = runs[runs.length - 1]; if (r?.b === i) r.b = i + 1; else runs.push({ a: i, b: i + 1 }); }
  const n = signs.length;
  const m = runs.length;
  const want = signs.map((s) => wide(s.t));
  const way = Array.from({ length: n + 1 }, () => Array.from({ length: m + 1 }, () => ({ s: Infinity })));
  way[0][0].s = 0;
  for (let i = 0; i <= n; i += 1) for (let j = 0; j <= m; j += 1) {
    const { s } = way[i][j];
    const go = (k, l, cost) => { if (s + cost < way[i + k][j + l].s) way[i + k][j + l] = { s: s + cost, k, l }; };
    const off = (a, b, l) => 0.1 * Math.min(2, Math.abs((a + b) / 2 - (l[0].a + l[l.length - 1].b) / 2) / em);
    if (i < n) go(1, 0, 0.15 + 0.9 * signs[i].c);
    if (j === m) continue;
    const size = Math.min(1.2, (runs[j].b - runs[j].a) / em);
    go(0, 1, i > 0 && i < n ? 0.25 + 0.6 * size : 0.1 + 0.45 * size); // un signe sauté l'est rarement au milieu
    for (let k = 1, w = 0; k <= 12 && i + k <= n; k += 1) {
      w += want[i + k - 1] + (k > 1 ? 0.05 : 0);
      go(k, 1, Math.abs((runs[j].b - runs[j].a) / em - w) + 0.05 * (k - 1) + off(runs[j].a, runs[j].b, signs.slice(i, i + k)));
    }
    for (let l = 2, hole = 0; i < n && l <= 5 && j + l <= m; l += 1) {
      hole += (runs[j + l - 1].a - runs[j + l - 2].b) / em;
      if (hole > (ASIA.test(signs[i].t) ? 0.5 : 0.12)) break;
      go(1, l, Math.abs((runs[j + l - 1].b - runs[j].a) / em - want[i]) + 0.03 * (l - 1) + off(runs[j].a, runs[j + l - 1].b, [signs[i]]));
    }
  }
  const cells = [];
  const rest = [];
  for (let i = n, j = m; i || j;) {
    const { k, l } = way[i][j];
    i -= k; j -= l;
    if (!k) rest.unshift(runs[j]);
    if (!k || !l) continue;
    const cuts = carve(ink, runs[j].a, runs[j + l - 1].b, want.slice(i, i + k), em);
    for (let q = 0; q < k; q += 1) cells.push({ a: cuts[q], b: cuts[q + 1], t: signs[i + q].t, c: signs[i + q].c, joined: k > 1 });
  }
  return { cells: cells.sort((x, y) => x.a - y.a), rest };
}

// Signes du pseudo, de gauche à droite : { a, b, near }. near : ce que les lecteurs ont vu là, du plus sûr au moins sûr.
function cellsOf(ink, all, em) {
  // Un point ou une barre lus sans y croire sont souvent un bout d'un signe inconnu
  const fits = all.map((l) => fit(ink, l.filter((x) => x.c >= 0.3 || /[\p{L}\p{Nd}]/u.test(x.t)), em));
  const worth = ({ cells }) => cells.reduce((t, s) => t + s.c * inked(ink, s.a, s.b), 0);
  const base = [...fits].sort((x, y) => worth(y) - worth(x))[0] || fit(ink, [], em);
  const near = (a, b) => {
    const best = new Map();
    for (const s of fits.flatMap((f) => f.cells)) if (Math.min(b, s.b) - Math.max(a, s.a) > 0.6 * Math.max(b - a, s.b - s.a) && s.c > (best.get(s.t) || 0)) best.set(s.t, s.c);
    return [...best].map(([t, c]) => ({ t, c })).sort((x, y) => y.c - x.c);
  };
  // Encre que rien n'explique : des signes que le lecteur a sautés
  const lost = [];
  for (const r of base.rest) {
    const p = lost[lost.length - 1];
    if (p && r.a - p.b < 0.28 * em && !base.cells.some((s) => s.a >= p.b && s.b <= r.a)) p.b = r.b; else lost.push({ ...r });
  }
  const more = lost.filter((r) => r.b - r.a >= 0.1 * em).flatMap(({ a, b }) => {
    const n = Math.max(1, Math.round((b - a) / em - 0.25)); // plusieurs signes d'Asie à la suite
    const at = (i) => (i === 0 ? a : i === n ? b : gapAt(ink, a + ((b - a) * i) / n, 0.15 * em));
    return Array.from({ length: n }, (_, i) => ({ a: at(i), b: at(i + 1), lost: true }));
  });
  return [...base.cells, ...more].map((c) => ({ ...c, near: c.lost ? near(c.a, c.b) : [{ t: c.t, c: c.c }, ...near(c.a, c.b).filter((x) => x.t !== c.t)] })).sort((x, y) => x.a - y.a);
}

/* ---------- Vérifier les signes ---------- */

const own = ({ v, W, H }, { a, b }, em) => {
  const w = Math.max(1, Math.round(b) - Math.round(a));
  const out = new Float32Array(w * H);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < w; x += 1) out[y * w + x] = v[y * W + Math.round(a) + x];
  return shape(out, w, H, em);
};

const PAIRS = 'cosvwxz'; // même forme en petit et en grand
// Une lettre latine ou un chiffre. foot : ligne d'écriture. Les lecteurs oublient les accents et confondent A et Λ, O et 0, x et X.
function letter(ink, cell, em, foot) {
  const { t } = cell;
  const b = boxOf(ink, cell.a, cell.b);
  const top = (foot - b.y0) / em;
  if (t === 'A' && Math.max(...[0.65, 0.7, 0.75].map((s) => b.row(0.4, 0.6, s))) < 0.35) return 'Λ';
  if (/^[O0]$/.test(t)) return b.w / b.h < 0.87 ? '0' : 'O';
  const cross = (c) => {
    if (!crossed(c) || cell.c >= 0.5) return t === crossed(c) ? t : c;
    const [o, x] = [c, crossed(c)].map((q) => Math.max(...['serif', 'sans'].map((f) => ranked(own(ink, cell, em), [q], f)[0]?.s ?? -1)));
    return x > o + (t === c ? 0.05 : -0.05) ? crossed(c) : c;
  };
  if (cell.joined) return crossed(t) ? cross(t) : t; // l'encre des voisines fausse la suite
  if (PAIRS.includes(t.toLowerCase())) { if (top > 0.66 && top < 0.85) return t.toUpperCase(); if (top < 0.6) return t.toLowerCase(); }
  if (/\p{Nd}/u.test(t)) return t;
  // Encre au-dessus ou au-dessous de ce que la lettre seule demande
  const c = plain(t);
  const tall = /[\p{Lu}bdfhklijßþ]/u.test(c) ? CAP : c === 't' ? 0.62 : LOW;
  const deep = /[gjpqyQJ]/.test(c) ? 0.24 : 0;
  const above = top > tall + 0.1;
  const below = (b.y1 - foot) / em > deep + 0.1;
  if (!above && !below) return cross(c);
  const list = marked(t, { above, below });
  const best = ['serif', 'sans'].map((f) => ranked(own(ink, cell, em), list, f, (q) => (q === t ? 0.15 : 0))[0]).filter(Boolean).sort((x, y) => y.s - x.s)[0];
  return best && best.s > 0.55 ? best.t : t;
}

// Décoration au début ou à la fin : tout ce qui précède la première lettre sûre, ou suit la dernière, est souvent un seul signe lu en morceaux
function gather(ink, cells, em) {
  const firm = (c) => !c.lost && c.c >= 0.5;
  for (const last of [false, true]) {
    const at = last ? cells.findLastIndex(firm) : cells.findIndex(firm);
    const part = at < 0 ? [] : last ? cells.slice(at + 1) : cells.slice(0, at);
    if (part.length < 2) continue;
    const one = { a: part[0].a, b: part[part.length - 1].b, lost: true, near: [] };
    if (one.b - one.a > 1.3 * em || (ranked(own(ink, one, em), DECOR, 'asia')[0]?.s ?? 0) < 0.8) continue;
    cells.splice(last ? at + 1 : 0, part.length, one);
  }
}

// Garde les signes sûrs, corrige ou retire les autres
function decide(ink, cells, em) {
  const asian = cells.filter((c) => c.near.some((x) => ASIA.test(x.t) && x.c >= 0.4)).length;
  const hangul = cells.some((c) => HANGUL.test(c.near[0]?.t || '') && c.near[0].c >= 0.4);
  const feet = cells.filter((c) => /[A-Za-z0-9]/.test(c.near[0]?.t || '') && c.near[0].c >= 0.5 && !/[gjpqyQJ]/.test(c.near[0].t)).map((c) => boxOf(ink, c.a, c.b).y1);
  const foot = middle(feet);
  // Trois points à la fin : un pseudo trop long, coupé par le jeu
  let dots = 0;
  if (foot !== undefined) while (cells.length && ((b) => b.h < 0.3 * em && foot - b.y0 < 0.3 * em && b.y1 - foot < 0.1 * em)(boxOf(ink, cells[cells.length - 1].a, cells[cells.length - 1].b))) { cells.pop(); dots += 1; }
  gather(ink, cells, em);
  cells.forEach((cell, i) => {
    const top = cell.near[0] || { t: '', c: 0 };
    Object.assign(cell, top);
    const edge = i === 0 || i === cells.length - 1;
    const asia = ASIA.test(top.t);
    const latin = LETTER.test(top.t);
    const rival = asia && cell.near.some((x) => x.t !== top.t && ASIA.test(x.t) && x.c >= 0.4);
    const read = new Map(cell.near.map((x) => [x.t, x.c]));
    const bonus = (t) => 0.12 * (read.get(t) || 0);
    const plainly = (list) => Math.max(...['serif', 'sans'].map((f) => ranked(own(ink, cell, em), list, f)[0]?.s ?? -1));
    if (latin && edge && (top.c < 0.5 || cell.near.some((x) => ASIA.test(x.t) && x.c >= 0.4))) {
      const [x = { s: -1 }] = ranked(own(ink, cell, em), DECOR, 'asia', bonus);
      const same = plainly([top.t, top.t.toUpperCase(), top.t.toLowerCase()].filter((t) => [...t].length === 1));
      if (x.s > same + (x.s >= 0.62 ? 0.05 : 0.3) && x.s >= 0.5) { Object.assign(cell, { t: x.t, c: 0.9 * x.s }); return; }
    }
    if (latin && foot !== undefined) {
      const t = letter(ink, cell, em, foot);
      if (t !== top.t || top.c >= 0.5) { Object.assign(cell, { t, c: Math.max(top.c, t === top.t ? 0 : 0.7) }); return; }
    } else if (latin && top.c >= SURE) return;
    if (asia && top.c >= SURE && !rival && !(edge && TWINS.includes(top.t))) return;
    const seen = [...read.keys()].filter((t) => ASIA.test(t));
    const drawing = own(ink, cell, em);
    let [best = { t: '', s: -1 }] = edge || asia || asian >= 2 ? ranked(drawing, [...DECOR, ...seen], 'asia', bonus) : [];
    if (asian >= 2 && best.s < 0.93) [best] = ranked(drawing, [...table(hangul ? 'hangul' : 'han'), ...DECOR, ...seen], 'asia', bonus);
    if (latin && plainly([top.t]) + 0.08 >= best.s) return;
    if (best.s >= 0.62) Object.assign(cell, { t: best.t, c: Math.max(0.9 * best.s, read.get(best.t) || 0) }); else if (cell.lost) cell.t = '';
  });
  const out = cells.filter((c) => c.t);
  out.cut = dots > 1;
  return out;
}

// Les signes bout à bout, avec une espace là où elle se voit. Deux signes d'Asie se suivent de case en case ; entre deux lettres, un vide moyen
// est une espace si la première lecture en a mis une (spaced : rangs des lettres après lesquelles elle l'a fait, ou null).
const spare = (t, side) => (ASIA.test(t) ? Math.max(0, 0.5 + side * aside(t) - wide(t) / 2) : t === '1' ? 0.08 : 0); // vide propre au signe, à gauche (1) ou à droite (-1)
function text(cells, em, spaced) {
  const heart = (c) => (c.a + c.b) / 2 / em - aside(c.t);
  return cells.reduce((s, c, i) => {
    const p = cells[i - 1];
    if (!p) return c.t;
    const gap = (c.a - p.b) / em - spare(p.t, -1) - spare(c.t, 1);
    let split;
    if (p.word || c.word) split = (RTL.test(p.t) && RTL.test(c.t)) || gap > (THAI.test(p.t) && THAI.test(c.t) ? 0.45 : 0.3);
    else if (ASIA.test(p.t) && ASIA.test(c.t)) split = heart(c) - heart(p) > 1.08;
    else split = gap > 0.27 || (gap > 0.18 && (spaced ? spaced.has(i) : gap > 0.24));
    return s + (split ? ' ' : '') + c.t;
  }, '');
}

// En thaï, « ำ » est rendu en deux morceaux par le lecteur
const tidy = (t) => t.replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/g, '$1\u0e33').normalize('NFC').trim();

// Un pseudo dans une langue que Google ne lit pas : les mots de Tesseract, dans son ordre. La bonne langue est celle qui lit tout avec
// assurance, et dont les mots dessinés ressemblent à l'image. Un mot écrit de droite à gauche passe avant celui qui est à sa gauche.
function foreign(ink, cells, reads, em) {
  const total = inked(ink, 0, ink.W) || 1;
  const google = cells.reduce((t, c) => t + (c.near?.[0]?.c || 0) * inked(ink, c.a, c.b), 0) / total;
  const tries = OTHERS.map((k) => {
    const words = (reads[k] || []).filter((w) => w.c >= 0.4 && /[\p{L}\p{M}\p{Nd}]/u.test(w.t));
    const part = words.reduce((t, w) => t + w.c * inked(ink, w.a, w.b), 0) / total;
    const a = Math.min(...words.map((w) => w.a));
    const b = Math.max(...words.map((w) => w.b));
    return { words, part, like: words.length ? likeWord(ink, a, b, tidy(text(words.map((w) => ({ ...w, word: true })), em))) : 0 };
  });
  const [best] = tries.filter((x) => x.like >= 0.3).sort((x, y) => y.part + y.like - x.part - x.like);
  const mine = google > 0.5 ? likeWord(ink, cells[0].a, cells[cells.length - 1].b, text(cells, em)) : 0;
  if (best && best.part >= 0.45 && best.part > google + 0.15 && best.like > mine) {
    const words = best.words.map((w) => ({ ...w, word: true }));
    const [a, b] = [Math.min(...words.map((w) => w.a)), Math.max(...words.map((w) => w.b))];
    const aside = (from, to) => cells.filter((c) => c.c >= SURE && LETTER.test(c.t) && c.a >= from && c.b <= to);
    return [...aside(0, a + 0.1 * em), ...words, ...aside(b - 0.1 * em, Infinity)];
  }
  // Pseudo mêlé (Rami كينغ) : seuls les mots sûrs remplacent ce que Google a mal lu
  let out = cells;
  for (const w of tries.flatMap((x) => x.words).filter((x) => x.c >= STRONG && likeWord(ink, x.a, x.b, x.t) >= 0.5)) {
    const under = out.filter((c) => (c.a + c.b) / 2 > w.a && (c.a + c.b) / 2 < w.b);
    if (under.some((c) => c.word) || mean(under.map((c) => c.near?.[0]?.c || 0)) >= SURE) continue;
    out = [...out.filter((c) => !under.includes(c)), { ...w, word: true }];
  }
  if (out === cells) return cells;
  out.sort((x, y) => x.a - y.a);
  for (let i = 0; i < out.length; i += 1) {
    let j = i;
    while (j < out.length && out[j].word && RTL.test(out[j].t)) j += 1;
    if (j - i > 1) out.splice(i, j - i, ...out.slice(i, j).reverse());
    i = Math.max(i, j - 1);
  }
  return out;
}

/* ---------- Choisir ---------- */

// todo : [{ ink, em, box, words }] ; words : mots de la première lecture. ask(boxes, scripts) : Android relit ces boîtes.
// Rend pour chacun { t, c, cut } : le pseudo, la confiance de son signe le moins sûr, et s'il est coupé par le jeu.
async function choose(todo, ask) {
  const reads = todo.map(() => ({}));
  const more = async (ids, scripts) => {
    if (!ids.length) return;
    const r = await ask(ids.map((i) => todo[i].box), scripts);
    for (const k of scripts) ids.forEach((i, n) => { reads[i][k] = (r?.[k]?.[n] || []).map(([t, a, b, c]) => ({ t, a: a * todo[i].ink.W, b: b * todo[i].ink.W, c })); });
  };
  const share = ({ ink }, list, weigh = () => 1) => list.reduce((t, s) => t + weigh(s) * inked(ink, s.a, s.b), 0) / (inked(ink, 0, ink.W) || 1);
  const every = todo.map((_, i) => i);
  await more(every, ['latn']);
  await more(every.filter((i) => share(todo[i], reads[i].latn) < 0.9 || reads[i].latn.some((s) => s.c < 0.5)), GOOGLE.slice(1));
  const cells = todo.map(({ ink, em }, i) => decide(ink, cellsOf(ink, GOOGLE.map((k) => reads[i][k]).filter((l) => l?.length), em), em));
  const lost = every.filter((i) => cells[i].filter((c) => ASIA.test(c.t)).length < 2 && share(todo[i], cells[i], (c) => c.near[0]?.c || 0) < 0.75);
  await more(lost, OTHERS);
  return todo.map(({ ink, em, words }, i) => {
    const l = lost.includes(i) ? foreign(ink, cells[i], reads[i], em) : cells[i];
    // Espaces de la première lecture, si elle a vu les mêmes lettres
    const key = (t) => bare(t.replace(/Λ/g, 'A').replace(/0/g, 'O').replace(/[\s.…]/g, ''));
    const first = words.map((w) => w.t).join(' ');
    let n = 0;
    const spaced = first && key(first) === key(l.map((c) => c.t).join('')) ? new Set(words.map((w) => { n += [...w.t].length; return n; })) : null;
    const now = { t: tidy(text(l, em, spaced)), c: Math.min(1, ...l.map((c) => c.c)), cut: cells[i].cut };
    if (l.some((c) => c.word) || !LATIN.test(now.t)) return now;
    // Tout en lettres latines : si les deux lectures ne sont pas d'accord sur les lettres, la plus sûre l'emporte
    if (!first || spaced) return now;
    const c = mean(words.map((w) => w.c ?? 1));
    const m = Math.min(1, ...words.map((w) => w.m ?? 1));
    // Petite image : la relecture a pu sauter des lettres au milieu
    const holed = l.length > 1 && l.reduce((s, x) => s + inked(ink, x.a, x.b), 0) < 0.8 * inked(ink, l[0].a, l[l.length - 1].b);
    if (holed) return { t: first, c: Math.min(m, 0.5), cut: now.cut };
    return l.length && c + m / 2 <= mean(l.map((x) => x.c)) + now.c / 2 ? now : { t: first, c: m, cut: now.cut };
  });
}

const DOTS = /\s*[.…]+$/; // pseudo coupé par le jeu, si la lecture a gardé les points

// Relit les pseudos du tableau et corrige ceux qui changent. ask(boxes, scripts) : Android relit ces boîtes, en parts de l'image.
// Rend les lignes à montrer, avec la place du pseudo sur l'aperçu : [{ r, x, y, w, h }]
export async function spell(img, res, ask) {
  const todo = [];
  res.sides.forEach((rows, i) => {
    const { pitch, cols } = res.grid[i];
    const start = nameLeft(rows, res.grid[i]);
    if (start === null) return;
    for (const r of rows) {
      let b = { x: start - 0.06 * pitch, y: r.y - 0.1 * pitch, w: cols[0] - 0.47 * pitch - start, h: 0.3 * pitch };
      let ink = inkOf(img, b);
      // Premier signe coupé : ce pseudo commence plus à gauche que les autres
      for (let d = 2; ink.on[0] && d < 0.3 * pitch; d += 2) { const wider = { ...b, x: b.x - d, w: b.w + d }; const again = inkOf(img, wider); if (!again.on[0]) { b = wider; ink = again; } }
      if (!ink.on.includes(true)) continue;
      todo.push({ r, ink, em: EM * pitch * Z, words: r.bits || [], box: [b.x / img.width, b.y / img.height, b.w / img.width, b.h / img.height], ...b, w: Math.min(b.w, ink.on.lastIndexOf(true) / Z + 0.06 * pitch) });
    }
  });
  if (!todo.length) return [];
  const names = await choose(todo, ask);
  return todo.filter(({ r }, i) => {
    const { t, c, cut } = names[i];
    const name = t.replace(DOTS, '');
    if (!name) return true;
    if (name !== r.name) Object.assign(r, { alt: r.name, name });
    r.short ||= cut || DOTS.test(t);
    r.exact = c >= SURE;
    return !r.exact || !/^[\p{Script=Latin}\p{N}\s]+$/u.test(name);
  });
}
