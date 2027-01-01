// Pseudos : le lecteur les relit de près (readNames, dans reader.js) ; il connaît la plupart des écritures. Ici, les signes lus sont recalés
// sur l'encre de l'image, puis on corrige ce qu'il confond : un signe rare en décoration (〆SAMER〆), un Λ pris pour un A, un 0 pour un O.
import { DRAWN } from './decor.js';
import { ASIA, shape, ranked, wide, aside, likeWord, plain, marked } from './glyphs.js';

const DECOR = Object.keys(DRAWN);
const LOOKS = 'XxYy×✕╳*+<>«»|/\\メ乂ノシツソンジヅッ三彡么々兰当'; // ce que le lecteur voit à la place d'un signe de décoration
const HANGUL = /[\uac00-\ud7af]/;
const RTL = /[\u0590-\u08ff]/;
const THAI = /[\u0e00-\u0e7f]/;
const RUSSIAN = /[бвгджзийклмнптфцчшщъыьэюяіїєБГДЖЗИЙЛПФЦЧШЩЪЫЬЭЮЯЄ]/g; // sans jumelle latine
const LETTER = /[\p{Script=Latin}\p{Nd}Λ]/u;
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{S}Λ\s]*$/u;

const SURE = 0.6; // confiance au-dessus de laquelle un signe est gardé tel quel
const STRONG = 0.85; // au-dessus, le mot est bien dans l'écriture de ce lecteur
const EM = 0.185; // taille d'un signe d'Asie, en parts de l'écart entre deux lignes du tableau : c'est l'unité de tout ce qui suit
const CAP = 0.745; // hauteur d'une capitale
const LOW = 0.53; // hauteur d'un « x »
const Z = 3; // agrandissement du pseudo

const mean = (l) => (l.length ? l.reduce((t, x) => t + x, 0) / l.length : 0);
const middle = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];

/* ---------- Le pseudo sur l'image ---------- */

// Part d'encre de chaque point, de 0 à 1, et colonnes où il y en a. Le fond, pris au-dessus et au-dessous du pseudo, change le long de
// la ligne ; l'encre est ce qui s'en écarte dans la couleur des lettres, bleue, rouge ou dorée.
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

// Le lecteur donne la place de chaque signe à peu près. Morceaux d'encre et signes sont donc appariés de gauche à droite, au moindre coût :
// une lettre par morceau, plusieurs si elles se touchent, et un signe d'Asie peut prendre plusieurs morceaux.
// Rend { cells: [{ a, b, t, c, gap }], rest: morceaux que rien n'explique }.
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
    for (let q = 0; q < k; q += 1) cells.push({ ...signs[i + q], a: cuts[q], b: cuts[q + 1], joined: k > 1 });
  }
  return { cells: cells.sort((x, y) => x.a - y.a), rest };
}

// Signes du pseudo, de gauche à droite : { a, b, t, c, gap }, et { a, b, lost } là où il y a de l'encre que le lecteur a sautée
function cellsOf(ink, signs, em) {
  const { cells, rest } = fit(ink, signs.filter((x) => x.c >= 0.3 || /[\p{L}\p{Nd}]/u.test(x.t)), em); // un point lu sans y croire est un bout d'un signe inconnu
  const lost = [];
  for (const r of rest) {
    const p = lost[lost.length - 1];
    if (p && r.a - p.b < 0.28 * em && !cells.some((s) => s.a >= p.b && s.b <= r.a)) p.b = r.b; else lost.push({ ...r });
  }
  const more = lost.filter((r) => r.b - r.a >= 0.1 * em).flatMap(({ a, b }) => {
    const n = Math.max(1, Math.round((b - a) / em - 0.25)); // plusieurs signes d'Asie à la suite
    const at = (i) => (i === 0 ? a : i === n ? b : gapAt(ink, a + ((b - a) * i) / n, 0.15 * em));
    return Array.from({ length: n }, (_, i) => ({ a: at(i), b: at(i + 1), t: '', c: 0, lost: true }));
  });
  return [...cells, ...more].sort((x, y) => x.a - y.a);
}

/* ---------- Vérifier les signes ---------- */

const own = ({ v, W, H }, { a, b }, em) => {
  const w = Math.max(1, Math.round(b) - Math.round(a));
  const out = new Float32Array(w * H);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < w; x += 1) out[y * w + x] = v[y * W + Math.round(a) + x];
  return shape(out, w, H, em);
};

const PAIRS = 'cosvwxz'; // même forme en petit et en grand
const alone = (t) => [...t].length === 1;
// Une lettre latine ou un chiffre. foot : ligne d'écriture ; seen : ce que la première lecture a vu. Le lecteur prend un Λ pour un A,
// un 0 pour un O, et oublie parfois un accent.
function letter(ink, cell, em, foot, seen) {
  const { t } = cell;
  const b = boxOf(ink, cell.a, cell.b);
  const top = (foot - b.y0) / em;
  if (t === 'A' && Math.max(...[0.65, 0.7, 0.75].map((s) => b.row(0.4, 0.6, s))) < 0.35) return 'Λ';
  if (/^[O0]$/.test(t)) return b.w / b.h < 0.87 ? '0' : 'O';
  if (cell.joined) return t; // l'encre des voisines fausse la suite
  if (PAIRS.includes(t.toLowerCase())) { if (top > 0.66 && top < 0.85) return t.toUpperCase(); if (top < 0.6) return t.toLowerCase(); }
  if (cell.c >= 0.75 || plain(t) !== t || !/\p{L}/u.test(t)) return t;
  // Encre au-dessus ou au-dessous de ce que la lettre seule demande
  const above = top > (/[\p{Lu}bdfhklijßþ]/u.test(t) ? CAP : t === 't' ? 0.62 : LOW) + 0.1;
  const below = (b.y1 - foot) / em > (/[gjpqyQJ]/.test(t) ? 0.24 : 0) + 0.1;
  const best = above || below ? ['serif', 'sans'].map((f) => ranked(own(ink, cell, em), marked(t, { above, below }), f, (x) => (seen.includes(x) ? 0.1 : 0))[0]).filter(Boolean).sort((x, y) => y.s - x.s)[0] : null;
  return best?.s > 0.55 ? best.t : t;
}

// Décoration au début ou à la fin : tout ce qui précède la première lettre sûre, ou suit la dernière, est souvent un seul signe lu en morceaux
function gather(ink, cells, em) {
  const firm = (c) => c.c >= 0.6;
  for (const last of [false, true]) {
    const at = last ? cells.findLastIndex(firm) : cells.findIndex(firm);
    const part = at < 0 ? [] : last ? cells.slice(at + 1) : cells.slice(0, at);
    if (part.length < 2) continue;
    const one = { a: part[0].a, b: part[part.length - 1].b, t: '', c: 0, lost: true };
    if (one.b - one.a > 1.3 * em || (ranked(own(ink, one, em), DECOR, 'asia')[0]?.s ?? 0) < 0.8) continue;
    cells.splice(last ? at + 1 : 0, part.length, one);
  }
}

// Ce qu'un signe du bord peut être, du plus au moins ressemblant : lui-même, ou un signe de décoration s'il y ressemble
const TWINS = { ツ: 'ッ', ッ: 'ツ' }; // le petit et le grand : seule la taille les distingue
function guesses(ink, cell, em) {
  if (!cell.lost && cell.c >= 0.9 && !LOOKS.includes(cell.t)) return [];
  const drawing = own(ink, cell, em);
  const all = ranked(drawing, DECOR, 'asia', (t) => (t === cell.t || t === TWINS[cell.t] ? 0.12 * cell.c : 0));
  if (cell.lost || DECOR.includes(cell.t)) return all;
  const s = Math.max(...(ASIA.test(cell.t) ? [ranked(drawing, [cell.t], 'asia', () => 0.12 * cell.c)] : ['serif', 'sans'].map((f) => ranked(drawing, [cell.t, cell.t.toUpperCase(), cell.t.toLowerCase()].filter(alone), f))).map((l) => l[0]?.s ?? -1));
  return [...all, { t: cell.t, s: s + 0.05 }].sort((x, y) => y.s - x.s);
}

function adorn(ink, cells, em) {
  const ends = [...new Set([cells[0], cells[cells.length - 1]])].filter(Boolean).map((cell) => ({ cell, all: guesses(ink, cell, em) })).filter((e) => e.all.length);
  const score = (e, t) => e.all.find((x) => x.t === t)?.s ?? -1;
  const picks = ends.map((e) => e.all[0]);
  // Le même signe des deux côtés, presque toujours : à ressemblance égale, c'est lui
  if (ends.length === 2 && picks[0].t !== picks[1].t && picks.some((x) => DECOR.includes(x.t))) {
    const [both] = DECOR.map((t) => ({ t, l: ends.map((e) => score(e, t)) })).sort((a, b) => b.l[0] + b.l[1] - a.l[0] - a.l[1]);
    if (Math.min(...both.l) >= 0.55 && both.l[0] + both.l[1] > picks[0].s + picks[1].s - 0.2) both.l.forEach((s, i) => { picks[i] = { t: both.t, s }; });
  }
  ends.forEach(({ cell }, i) => { if (picks[i].t !== cell.t && picks[i].s >= 0.62) Object.assign(cell, { t: picks[i].t, c: Math.min(1, 0.9 * picks[i].s), sign: true }); });
}

// Garde les signes sûrs, corrige ou retire les autres. cut : trois points à la fin, le pseudo est trop long et coupé par le jeu.
function decide(ink, cells, em, seen) {
  const foot = middle(cells.filter((c) => /[A-Za-z0-9]/.test(c.t) && c.c >= 0.5 && !/[gjpqyQJ]/.test(c.t)).map((c) => boxOf(ink, c.a, c.b).y1));
  const dots = [];
  if (foot !== undefined) while (cells.length && ((b) => b.h < 0.3 * em && foot - b.y0 < 0.3 * em && b.y1 - foot < 0.1 * em)(boxOf(ink, cells[cells.length - 1].a, cells[cells.length - 1].b))) dots.unshift(cells.pop());
  const cut = dots.length > 1 || dots[0]?.t === '…';
  if (!cut) cells.push(...dots);
  gather(ink, cells, em);
  adorn(ink, cells, em);
  if (foot !== undefined) for (const cell of cells) if (!cell.sign && LETTER.test(cell.t)) { const t = letter(ink, cell, em, foot, seen); if (t !== cell.t) Object.assign(cell, { t, c: Math.max(cell.c, 0.7) }); }
  const out = cells.filter((c) => c.t);
  out.cut = cut;
  return out;
}

// Les signes bout à bout, avec une espace là où elle se voit, ou là où le lecteur en a vu une. Deux signes d'Asie se suivent de case en case.
const spare = (t, side) => (ASIA.test(t) ? Math.max(0, 0.5 + side * aside(t) - wide(t) / 2) : t === '1' ? 0.08 : 0); // vide propre au signe, à gauche (1) ou à droite (-1)
function text(cells, em) {
  const heart = (c) => (c.a + c.b) / 2 / em - aside(c.t);
  return cells.reduce((s, c, i) => {
    const p = cells[i - 1];
    if (!p) return c.t;
    const gap = (c.a - p.b) / em - spare(p.t, -1) - spare(c.t, 1);
    let split;
    if (p.word || c.word) split = (RTL.test(p.t) && RTL.test(c.t)) || gap > (THAI.test(p.t) && THAI.test(c.t) ? 0.45 : 0.3);
    else if (ASIA.test(p.t) && ASIA.test(c.t)) split = heart(c) - heart(p) > (HANGUL.test(p.t) && HANGUL.test(c.t) ? 1.04 : 1.14); // les syllabes coréennes sont plus serrées
    else split = gap > 0.27 || (gap > 0.14 && c.gap);
    return s + (split ? ' ' : '') + c.t;
  }, '');
}

// En thaï, « ำ » est rendu en deux morceaux par le lecteur
const tidy = (t) => t.replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/g, '$1\u0e33').normalize('NFC').trim();

/* ---------- Les autres écritures ---------- */

const OTHERS = ['cyrillique', 'arabe', 'thai', 'grec']; // lisent mot par mot

// Les mots d'un pseudo entièrement dans une autre écriture, ou null. La bonne écriture est celle dont le lecteur lit tout avec assurance,
// et dont les mots dessinés ressemblent à l'image. reads : { écriture: [mots lus, une fois par découpe] }
function foreign(ink, cells, reads, em) {
  const total = inked(ink, 0, ink.W) || 1;
  const now = cells.reduce((t, c) => t + c.c * inked(ink, c.a, c.b), 0) / total;
  const [best] = Object.values(reads).flat().map((all) => {
    const words = ordered(all.filter((w) => w.c >= 0.4 && /[\p{L}\p{M}\p{Nd}]/u.test(w.t)).map((w) => ({ ...w, word: true })));
    if (!words.some((w) => /(?!\p{Script=Latin})\p{L}/u.test(w.t))) return { like: 0 }; // des lettres latines seulement : l'autre lecteur les lit mieux
    const [a, b] = [Math.min(...words.map((w) => w.a)), Math.max(...words.map((w) => w.b))];
    return { words, a, b, part: words.reduce((t, w) => t + w.c * inked(ink, w.a, w.b), 0) / total, like: likeWord(ink, a, b, tidy(text(words, em))) };
  }).filter((x) => x.like >= 0.3).sort((x, y) => y.part + y.like - x.part - x.like);
  // Des lettres russes lues comme des lettres latines (Сталкер, Crawkep) laissent croire à une bonne lecture
  const russian = best && best.part >= 0.8 && best.part > now - 0.08 && (best.words.map((w) => w.t).join('').match(RUSSIAN) || []).length > 1;
  if (!best || (!russian && (best.part < 0.45 || best.part <= now + 0.15))) return null;
  const out = [...cells.filter((c) => c.c >= SURE && LETTER.test(c.t) && c.b <= best.a + 0.1 * em), ...best.words, ...cells.filter((c) => c.c >= SURE && LETTER.test(c.t) && c.a >= best.b - 0.1 * em)];
  out.sure = best.part >= 0.75;
  return ordered(out);
}

// Pseudo mêlé (Rami كينغ) : seuls les mots sûrs remplacent ce qui a été mal lu. Rend cells tel quel s'il n'y en a pas.
function mixed(ink, cells, reads) {
  let out = cells;
  for (const w of Object.values(reads).flat(2).filter((x) => x.c >= STRONG && /[\p{L}\p{M}]/u.test(x.t) && !LATIN.test(x.t) && likeWord(ink, x.a, x.b, x.t) >= 0.3)) {
    const under = out.filter((c) => (c.a + c.b) / 2 > w.a && (c.a + c.b) / 2 < w.b);
    if (under.some((c) => c.word) || mean(under.map((c) => c.c)) >= SURE) continue;
    out = [...out.filter((c) => !under.includes(c)), { ...w, word: true }];
  }
  return out === cells ? cells : ordered(out);
}

// De gauche à droite, sauf les mots écrits de droite à gauche : le premier est celui de droite
function ordered(list) {
  list.sort((x, y) => x.a - y.a);
  for (let i = 0; i < list.length; i += 1) {
    let j = i;
    while (j < list.length && list[j].word && RTL.test(list[j].t)) j += 1;
    if (j - i > 1) list.splice(i, j - i, ...list.slice(i, j).reverse());
    i = Math.max(i, j - 1);
  }
  return list;
}

/* ---------- Choisir ---------- */

// todo : [{ ink, em, seen, cut }] ; cut(gauche, haut) : la boîte du pseudo, agrandie. ask(boxes, scripts) : le lecteur relit ces boîtes.
// Rend { names, lost } ; names : pour chacun { t, c, cut }, le pseudo, la confiance de son signe le moins sûr, et s'il est coupé par le jeu ;
// lost : un lecteur d'une autre écriture n'a pas pu se charger. Ce que les autres ont lu est gardé.
const TRIES = [[0.06, -0.02], [0, 0.03]]; // découpes essayées pour les écritures lues mot par mot : la dernière lettre d'un mot arabe est tout au bord
async function choose(todo, ask) {
  let broken = false;
  // Pour chaque pseudo, une lecture par découpe
  const read = async (ids, name) => {
    const cuts = ids.flatMap((i) => (OTHERS.includes(name) ? TRIES : [[0, 0]]).map((c) => ({ i, ...todo[i].cut(...c) })));
    const got = cuts.length ? (await ask(cuts.map((c) => c.box), [name]).catch((e) => {
      if (name === 'texte') throw e;
      console.warn('écriture non lue', e);
      broken = true;
      return { [name]: [] };
    }))[name] : [];
    const out = new Map(ids.map((i) => [i, []]));
    cuts.forEach(({ i, from, wide: w }, n) => out.get(i).push((got[n] || []).map(([t, a, b, c, gap]) => ({ t, a: from + a * w, b: from + b * w, c, gap }))));
    return out;
  };
  const every = todo.map((_, i) => i);
  const signs = await read(every, 'texte'); // latin, japonais, chinois
  const cells = [];
  const look = (i) => { const { ink, em, seen } = todo[i]; cells[i] = decide(ink, cellsOf(ink, signs.get(i)[0], em), em, seen); };
  every.forEach(look);
  // Ce que les signes lus n'expliquent pas est dans une autre écriture. Son lecteur se télécharge la première fois qu'il sert : un à la fois.
  const lost = (i) => cells[i].reduce((t, c) => t + c.c * inked(todo[i].ink, c.a, c.b), 0) / (inked(todo[i].ink, 0, todo[i].ink.W) || 1) < 0.75;
  for (const [i, [got]] of await read(every.filter(lost), 'coreen')) {
    const korean = (got || []).filter((s) => HANGUL.test(s.t) && s.c >= 0.4);
    if (!korean.length) continue;
    const under = (s) => korean.some((x) => x.c > s.c && Math.min(x.b, s.b) - Math.max(x.a, s.a) > 0.3 * (s.b - s.a));
    signs.set(i, [[...signs.get(i)[0].filter((s) => !under(s)), ...korean].sort((x, y) => x.a - y.a)]);
    look(i);
  }
  const reads = todo.map(() => ({}));
  const found = [];
  const other = (i) => lost(i) && cells[i].filter((c) => ASIA.test(c.t)).length < 2;
  const shaky = (i) => cells[i].some((c) => c.c < 0.85 && !c.sign && /[A-Za-z]/.test(c.t)); // une lettre russe, peut-être
  const greek = (i) => signs.get(i)[0].some((s) => /[α-ω]/.test(s.t));
  for (const k of every.some((i) => other(i) && greek(i)) ? ['grec', ...OTHERS.slice(0, -1)] : OTHERS) {
    for (const [i, got] of await read(every.filter((n) => (other(n) || (k === 'cyrillique' && shaky(n))) && !found[n]?.sure), k)) {
      reads[i][k] = got;
      found[i] = foreign(todo[i].ink, cells[i], reads[i], todo[i].em);
    }
  }
  const names = todo.map(({ ink, em }, i) => {
    const l = found[i] || mixed(ink, cells[i], reads[i]);
    return { t: tidy(text(l, em)), c: Math.min(1, ...l.map((c) => c.c)), cut: cells[i].cut };
  });
  return { names, lost: broken && every.some(lost) };
}

const DOTS = /\s*[.…]+$/; // pseudo coupé par le jeu, si la lecture a gardé les points

// Relit les pseudos du tableau et corrige ceux qui changent. ask(boxes, scripts) : le lecteur relit ces boîtes, en parts de l'image.
// Rend { lines, lost } ; lines : les lignes à montrer, avec la place du pseudo sur l'aperçu, [{ r, x, y, w, h }] ; lost : il manquait un lecteur
export async function spell(img, res, ask) {
  const todo = [];
  res.sides.forEach((rows, i) => {
    const { pitch, cols, left: start } = res.grid[i];
    for (const r of rows) {
      let b = { x: start - 0.06 * pitch, y: r.y - 0.1 * pitch, w: cols[0] - 0.47 * pitch - start, h: 0.3 * pitch };
      let ink = inkOf(img, b);
      // Premier signe coupé : ce pseudo commence plus à gauche que les autres
      for (let d = 2; ink.on[0] && d < 0.3 * pitch; d += 2) { const wider = { ...b, x: b.x - d, w: b.w + d }; const again = inkOf(img, wider); if (!again.on[0]) { b = wider; ink = again; } }
      if (!ink.on.includes(true)) continue;
      const cut = (left, up) => ({
        box: [(b.x - left * pitch) / img.width, (b.y - up * pitch) / img.height, (b.w + left * pitch) / img.width, (b.h + 2 * up * pitch) / img.height],
        from: -left * pitch * Z, wide: (b.w + left * pitch) * Z,
      });
      todo.push({ r, ink, em: EM * pitch * Z, seen: r.name, cut, ...b, w: Math.min(b.w, ink.on.lastIndexOf(true) / Z + 0.06 * pitch) });
    }
  });
  if (!todo.length) return { lines: [], lost: false };
  const { names, lost } = await choose(todo, ask);
  const lines = todo.filter(({ r }, i) => {
    const { t, c, cut } = names[i];
    const name = t.replace(DOTS, '');
    if (!name) return true;
    if (name !== r.name) Object.assign(r, { alt: r.name, name });
    r.short ||= cut || DOTS.test(t);
    r.exact = c >= SURE;
    return !r.exact || !/^[\p{Script=Latin}\p{N}\s]+$/u.test(name);
  });
  return { lines, lost };
}
