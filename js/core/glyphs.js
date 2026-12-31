// Comparer un signe découpé dans une image avec son dessin dans la police du téléphone, la même que celle du jeu pour l'Asie.

export const ASIA = /[\u3005-\u3007\u3021-\u3029\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff66-\uff9f]/;

const N = 24; // côté de la grille où deux signes sont comparés
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };

// Encre d'un morceau (0 à 1, w x h, pour une police de taille em) ramenée à une grille carrée, sans l'étirer
export function shape(v, w, h, em) {
  let x0 = w; let x1 = -1; let y0 = h; let y1 = -1;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (v[y * w + x] > 0.35) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < x0) return null;
  const big = Math.max(x1 - x0 + 1, y1 - y0 + 1);
  const out = new Float32Array(N * N);
  for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) {
    // Moyenne de quatre points : un trait fin ne passe pas entre les mailles
    let s = 0;
    for (let q = 0; q < 4; q += 1) {
      const x = Math.round((x0 + x1) / 2 + ((i + (q & 1 ? 0.75 : 0.25)) / N - 0.5) * big * 1.08);
      const y = Math.round((y0 + y1) / 2 + ((j + (q & 2 ? 0.75 : 0.25)) / N - 0.5) * big * 1.08);
      if (x >= 0 && y >= 0 && x < w && y < h) s += v[y * w + x];
    }
    out[j * N + i] = s / 4;
  }
  // Un peu de flou : l'épaisseur du trait n'est pas la même dans le jeu et dans la police du téléphone
  const soft = new Float32Array(N * N);
  let m = 0;
  for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) {
    let s = 0; let n = 0;
    for (let b = Math.max(0, y - 1); b <= Math.min(N - 1, y + 1); b += 1) for (let a = Math.max(0, x - 1); a <= Math.min(N - 1, x + 1); a += 1) { s += out[b * N + a]; n += 1; }
    soft[y * N + x] = s / n;
    m += s / n / (N * N);
  }
  let size = 0;
  for (let k = 0; k < soft.length; k += 1) { soft[k] -= m; size += soft[k] ** 2; }
  size = Math.sqrt(size) || 1;
  for (let k = 0; k < soft.length; k += 1) soft[k] /= size;
  return { ratio: Math.log((x1 - x0 + 1) / (y1 - y0 + 1)), big: Math.log(big / em), v: soft, wide: (x1 - x0 + 1) / em, off: ((x0 + x1 + 1) / 2 - w / 2) / em };
}

// Ressemblance de deux signes, 1 au mieux : la forme, puis les proportions et la taille (ッ n'est qu'un petit ツ)
function alike(a, b) {
  let s = 0;
  for (let i = 0; i < a.v.length; i += 1) s += a.v[i] * b.v[i];
  return s - 0.25 * Math.min(1, Math.abs(a.ratio - b.ratio)) - 0.35 * Math.max(0, Math.abs(a.big - b.big) - 0.12);
}

// Dessins des signes, faits une fois pour toutes. Les lettres du jeu ont un peu des deux polices latines du téléphone.
const FONTS = { asia: "500 30px 'Noto Sans CJK JP', 'Noto Sans CJK SC', 'Yu Gothic', 'Microsoft YaHei', sans-serif", serif: '700 30px serif', sans: '600 30px sans-serif' };
const drawn = { asia: new Map(), serif: new Map(), sans: new Map() };
export function drawings(list, font) {
  const known = drawn[font];
  const todo = [...new Set(list)].filter((t) => !known.has(t));
  const C = 44;
  const K = 24;
  if (!todo.length) return known;
  const g = canvas(Math.min(K, todo.length) * C, Math.min(K, Math.ceil(todo.length / K)) * C);
  const { width, height } = g.canvas;
  Object.assign(g, { fillStyle: '#fff', textAlign: 'center', textBaseline: 'middle', font: FONTS[font] });
  for (let s = 0; s < todo.length; s += K * K) {
    g.clearRect(0, 0, width, height);
    const part = todo.slice(s, s + K * K);
    part.forEach((t, i) => g.fillText(t, ((i % K) + 0.5) * C, (Math.floor(i / K) + 0.5) * C));
    const { data } = g.getImageData(0, 0, width, height);
    part.forEach((t, i) => {
      const v = new Float32Array(C * C);
      const from = Math.floor(i / K) * C * width + (i % K) * C;
      for (let y = 0; y < C; y += 1) for (let x = 0; x < C; x += 1) v[y * C + x] = data[(from + y * width + x) * 4 + 3] / 255;
      known.set(t, shape(v, C, C, 30));
    });
  }
  return known;
}

// Les signes de la liste, du plus ressemblant au moins ressemblant : [{ t, s }]
export function ranked(own, list, font, bonus = () => 0) {
  if (!own) return [];
  const d = drawings(list, font);
  return [...new Set(list)].map((t) => ({ t, s: d.get(t) ? alike(own, d.get(t)) + bonus(t) : -1 })).sort((x, y) => y.s - x.s);
}

// Largeur d'encre d'un signe, en parts de la taille d'un signe d'Asie
export const wide = (t) => (ASIA.test(t) ? drawings([t], 'asia').get(t)?.wide ?? 0.9 : 1.04 * (drawings([t], 'sans').get(t)?.wide ?? 0.5));

// Place de l'encre dans la case d'un signe d'Asie : un petit signe n'est pas toujours au milieu
export const aside = (t) => drawings([t], 'asia').get(t)?.off ?? 0;

// Ressemblance d'un mot entier, entre deux colonnes de l'image, avec son dessin : étirés tous les deux dans la même grille
export function likeWord(ink, from, to, word) {
  const flat = (at, w, h) => {
    let x0 = w; let x1 = -1; let y0 = h; let y1 = -1;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (at(x, y) > 0.35) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const out = new Float32Array(48 * 16);
    if (x1 <= x0 || y1 <= y0) return null;
    for (let j = 0; j < 16; j += 1) for (let i = 0; i < 48; i += 1) { let s = 0; for (let q = 0; q < 9; q += 1) s += at(Math.round(x0 + ((i + (q % 3) / 3) / 48) * (x1 - x0)), Math.round(y0 + ((j + Math.floor(q / 3) / 3) / 16) * (y1 - y0))); out[j * 48 + i] = s / 9; }
    const m = out.reduce((t, v) => t + v, 0) / out.length;
    const n = Math.hypot(...out.map((v) => v - m)) || 1;
    return out.map((v) => (v - m) / n);
  };
  const g = canvas(1, 1);
  g.font = '600 32px sans-serif';
  const w = Math.ceil(g.measureText(word).width) + 24;
  const c = canvas(w, 72);
  Object.assign(c, { fillStyle: '#fff', textAlign: 'center', textBaseline: 'middle', font: '600 32px sans-serif' });
  c.fillText(word, w / 2, 36);
  const { data } = c.getImageData(0, 0, w, 72);
  const a = Math.max(0, Math.round(from));
  const one = flat((x, y) => ink.v[y * ink.W + a + x], Math.min(ink.W, Math.round(to)) - a, ink.H);
  const two = flat((x, y) => data[(y * w + x) * 4 + 3] / 255, w, 72);
  return one && two ? one.reduce((t, v, i) => t + v * two[i], 0) : 0;
}

// Tous les signes courants d'une écriture, pris dans les anciens codages de ces pays : rien à stocker
const tables = {};
export function table(kind) {
  if (!tables[kind]) {
    const all = new Set();
    const add = (code, from, to, rows = [[0xa1, 0xfe]]) => {
      const d = new TextDecoder(code);
      for (let a = from; a <= to; a += 1) for (const [x, y] of rows) for (let b = x; b <= y; b += 1) { const t = d.decode(new Uint8Array([a, b])); if (ASIA.test(t) && [...t].length === 1) all.add(t); }
    };
    if (kind === 'hangul') add('euc-kr', 0xb0, 0xc8);
    else { add('euc-jp', 0xa4, 0xa5); add('gbk', 0xb0, 0xd7); add('euc-jp', 0xb0, 0xcf); add('big5', 0xa4, 0xc6, [[0x40, 0x7e], [0xa1, 0xfe]]); }
    tables[kind] = [...all];
  }
  return tables[kind];
}

// Une lettre et toutes celles qui n'en diffèrent que par un accent ou un trait
const ABOVE = ['\u0300', '\u0301', '\u0302', '\u0303', '\u0304', '\u0306', '\u0307', '\u0308', '\u030a', '\u030b', '\u030c'];
const BELOW = ['\u0326', '\u0327', '\u0328'];
const CROSSED = { o: 'ø', O: 'Ø', l: 'ł', L: 'Ł', d: 'đ', D: 'Đ' };
const plainOf = Object.fromEntries(Object.entries(CROSSED).map(([a, b]) => [b, a]));
export const plain = (t) => plainOf[t] || t.normalize('NFD')[0];
export const marked = (t, { above, below }) => [...(above ? ABOVE : []), ...(below ? BELOW : [])].map((m) => (plain(t) + m).normalize('NFC')).filter((x) => [...x].length === 1);
export const crossed = (t) => CROSSED[plain(t)];
export const bare = (t) => [...t.normalize('NFD').replace(/\p{M}/gu, '')].map((c) => plainOf[c] || c).join('').toLowerCase();
