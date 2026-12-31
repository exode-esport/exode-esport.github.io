// Relit les nombres du tableau de scores en comparant chaque signe à l'écriture du jeu. C'est le contrôle de la lecture d'Android,
// qui prend parfois une barre pour un 1 ou un 7, ou saute un chiffre.
import { level } from './marks.js';

const NX = 10; // grille d'un signe
const NY = 15;
const WIDE = 0.76; // taille de la fenêtre, en hauteurs de chiffre
const HIGH = 1.2;
const SIGNS = '0123456789/';
const TALL = 24; // hauteur des chiffres une fois la bande agrandie
const SURE = 0.86; // ressemblance et avance sur le deuxième à partir desquelles un signe est certain
const LEAD = 0.07;

// Clarté de 0 à 9, relevée sur de vraies captures
const MODELS = [
  '110011101111134431111246787510147766884115862269621784225973288422598328842259833884224883278522597216962269621488557841115888852000134431000011221100',
  '110001111110002331010002576200002579720001468872000124697200001259720000014972001001597200100149720010014872001001597200100158731000123332110001111110',
  '110000000100233421001257787420168656884127841279612895117951157413894102311597200001487310001377410000368521210269865552157887776212333333210000000000',
  '000000000002333333211578788752256557873112113674100102574100001487521011257887410011248962012101597325520158733786568852147888752001223221000001110000',
  '000000010000002333100101478620000268962000147786200026658620015755862013652485101575358631488877996335555798521111148620101114862101011343210100111110',
  '001000000011343343201268787641137865542013762111001376321100148987531014667897410111247962012112597225531159722786457852158888852001234321000001111000',
  '000000000000002333100013785321013786310002686210001487555300169778873127964469613895113882388411278327951138721598546851025888852000123321000001111000',
  '000000000113433333313788888973255444785112000178300000048610000016841000003872000001695000000388300000159610000027951000004895100001233210000011110001',
  '100111111000134442110357788631157644796226852258631696226852147877763113578986311576457862378412487348841247833787446863147888873101244432100111111111',
  '111100101111134431100257777521158645784126741259623872113872288311498327964479721478767961013555784100013686201012587310123676411111233311111111111111',
  '111000133111110147511100026951110013883011001596101000388300100159620011027840011014962001102784101101487200111268510001138830000125761011111232111111',
].map((s) => level(Float32Array.from(s, Number)));

// Bande de l'image agrandie, en « plus claire des trois couleurs » : l'or bleu ou rouge ressort autant que le blanc
function strip({ data, width, height }, x0, x1, y0, y1, z) {
  const w = Math.max(1, Math.round((x1 - x0) * z));
  const h = Math.max(1, Math.round((y1 - y0) * z));
  const v = new Float32Array(w * h);
  const at = (x, y) => { const p = (y * width + x) * 4; return Math.max(data[p], data[p + 1], data[p + 2]); };
  for (let j = 0; j < h; j += 1) {
    const y = Math.min(height - 1.001, Math.max(0, y0 + j / z));
    const b = y % 1;
    for (let i = 0; i < w; i += 1) {
      const x = Math.min(width - 1.001, Math.max(0, x0 + i / z));
      const a = x % 1;
      const p = x | 0;
      const q = y | 0;
      v[j * w + i] = (at(p, q) * (1 - a) + at(p + 1, q) * a) * (1 - b) + (at(p, q + 1) * (1 - a) + at(p + 1, q + 1) * a) * b;
    }
  }
  return { v, w, h };
}

const rank = (v, share) => Float32Array.from(v).sort()[Math.min(v.length - 1, Math.floor(v.length * share))];

// Morceaux clairs séparés par des colonnes sombres ; un morceau trop large (deux chiffres qui se touchent) est recoupé avec un seuil plus haut
function pieces({ v, w, h }) {
  const dark = rank(v, 0.5);
  const lit = rank(v, 0.995);
  const out = [];
  if (lit - dark < 40) return out; // rien d'écrit ici
  const cut = (from, to, share) => {
    const min = dark + share * (lit - dark);
    const ink = (x) => { let a = -1; let b = -1; for (let y = 0; y < h; y += 1) if (v[y * w + x] > min) { if (a < 0) a = y; b = y; } return a < 0 ? null : [a, b + 1]; };
    for (let x = from; x < to; x += 1) {
      let col = ink(x);
      if (!col) continue;
      const p = { x0: x, x1: x, y0: h, y1: 0 };
      for (; col && x < to; x += 1, col = x < to ? ink(x) : null) { p.y0 = Math.min(p.y0, col[0]); p.y1 = Math.max(p.y1, col[1]); }
      p.x1 = x;
      if (p.y1 - p.y0 < 0.7 * TALL) continue;
      if (p.x1 - p.x0 > 0.86 * TALL && share < 0.8) cut(p.x0, p.x1, share + 0.12); else out.push(p);
    }
  };
  cut(0, w, 0.45);
  return out;
}

function sign({ v, w, h }, p) {
  const got = new Float32Array(NX * NY);
  const top = MODELS.map(() => -1);
  for (const dx of [-0.06, 0, 0.06]) for (const dy of [-0.06, 0, 0.06]) {
    for (let j = 0; j < NY; j += 1) for (let i = 0; i < NX; i += 1) {
      const x = Math.min(w - 1, Math.max(0, Math.round((p.x0 + p.x1 - 1) / 2 + ((i / (NX - 1) - 0.5) * WIDE + dx) * TALL)));
      const y = Math.min(h - 1, Math.max(0, Math.round((p.y0 + p.y1 - 1) / 2 + ((j / (NY - 1) - 0.5) * HIGH + dy) * TALL)));
      got[j * NX + i] = v[y * w + x];
    }
    const g = level(got);
    MODELS.forEach((m, k) => { let s = 0; for (let i = 0; i < m.length; i += 1) s += m[i] * g[i]; if (s > top[k]) top[k] = s; });
  }
  const order = top.map((_, k) => k).sort((a, b) => top[b] - top[a]);
  return { t: SIGNS[order[0]], s: top[order[0]], lead: top[order[0]] - top[order[1]] };
}

// Signes lus entre x0 et x1, sur la ligne de centre y, pour des chiffres de hauteur tall : [{ t, x, w, s, sure }], de gauche à droite.
// half : demi-hauteur de la bande regardée ; courte quand autre chose est dessiné juste dessous
export function readSigns(img, x0, x1, y, tall, half = 0.95) {
  const z = TALL / tall;
  const b = strip(img, x0, x1, y - half * tall, y + half * tall, z);
  return pieces(b).filter((p) => p.y1 - p.y0 < 1.35 * TALL && p.x1 - p.x0 < 0.95 * TALL).map((p) => {
    const r = sign(b, p);
    return { ...r, x: x0 + (p.x0 + p.x1) / 2 / z, w: (p.x1 - p.x0) / z, sure: r.s >= SURE && r.lead >= LEAD };
  }).filter((r) => r.s >= 0.6);
}

// Tous les chiffres du jeu ont la même largeur : d'un centre à l'autre, 0,84 hauteur de chiffre, et 1,2 à l'espace des milliers
const FAR = 1.5;

// Signes -> nombres : une barre ou un vide sépare
function numbers(signs, tall) {
  const out = [];
  let cur = null;
  let end = -Infinity;
  for (const g of signs) {
    if (g.t === '/') { cur = null; continue; }
    if (cur && g.x - end > FAR * tall) cur = null;
    if (!cur) { cur = { t: '', from: g.x - g.w / 2, sure: true, plain: true }; out.push(cur); }
    cur.t += g.t;
    cur.to = g.x + g.w / 2;
    cur.sure &&= g.sure;
    cur.plain &&= g.sure && g.s >= 0.9 && g.lead >= 0.1;
    end = g.x;
  }
  return out.map((n) => ({ ...n, v: Number(n.t), x: (n.from + n.to) / 2 }));
}

// Hauteur des chiffres, en part de l'écart entre deux lignes : celle qui fait le mieux ressembler ces bandes à l'écriture du jeu
function height(img, strips, sizes, half) {
  let best = { s: 0, k: null };
  for (const k of sizes) {
    let s = 0;
    for (const { x0, x1, y, pitch } of strips) for (const x of readSigns(img, x0, x1, y, k * pitch, half)) s += x.t === '/' ? 0 : x.s;
    if (s > best.s) best = { s, k };
  }
  return best.k;
}

// Compare la relecture n d'une case à ce qu'Android y a lu (r.seen). D'accord : la case est sûre.
// Pas d'accord, ou une seule lecture hésitante : elle est à vérifier (r.doubt). r.spot : où est le nombre, pour le montrer.
function put(r, key, n) {
  if (!n) return;
  (r.spot ||= {})[key] = [n.from, n.to];
  const seen = r.seen?.[key] || [];
  const doubt = (on) => { r.doubt = [...(r.doubt || []).filter((x) => x !== key), ...(on ? [key] : [])]; };
  if (!n.sure) {
    if (r[key] === null || r.made?.includes(key)) { r[key] = n.v; r.made = r.made?.filter((x) => x !== key); doubt(true); }
    return;
  }
  r[key] = n.v;
  r.made = r.made?.filter((x) => x !== key);
  doubt(!seen.includes(n.v) && (seen.length > 0 || !n.plain));
}

// Relit chaque nombre du tableau des scores sur l'image
export function recheck(img, sides, grid) {
  const golds = sides.flatMap((rows, i) => (grid[i]?.gold ? rows.map((r) => ({ x0: grid[i].gold - 0.45 * grid[i].pitch, x1: grid[i].gold + 0.45 * grid[i].pitch, y: r.y, pitch: grid[i].pitch })) : []));
  const k = height(img, golds, [0.104, 0.112, 0.12, 0.128, 0.136]);
  if (!k) return;
  sides.forEach((rows, i) => {
    if (!grid[i]) return;
    const { pitch, cols, gold, pts } = grid[i];
    const tall = k * pitch;
    for (const r of rows) {
      const line = numbers(readSigns(img, cols[0] - 0.22 * pitch, cols[2] + 0.24 * pitch, r.y, tall), tall).filter((n) => n.t.length <= 2);
      ['k', 'd', 'a'].forEach((key, c) => put(r, key, line.filter((n) => Math.abs(n.x - cols[c]) < 0.16 * pitch).sort((a, b) => Math.abs(a.x - cols[c]) - Math.abs(b.x - cols[c]))[0]));
      if (gold) {
        const signs = readSigns(img, gold - 0.45 * pitch, gold + 0.45 * pitch, r.y, tall).filter((x) => x.t !== '/');
        const n = numbers(signs.length >= 4 && signs.length <= 5 ? signs : [], tall)[0];
        if (n?.v >= 1000 && n.t.length === signs.length) put(r, 'gold', n);
      }
      if (pts && r.py) {
        const signs = readSigns(img, pts - 0.25 * pitch, pts + 0.25 * pitch, r.py, 0.9 * tall);
        const n = numbers(signs, tall)[0];
        if (n?.v >= 10 && n.t.length === signs.length) put(r, 'pts', n);
      }
    }
  });
}

const SHORT = 0.72; // sous chaque nombre d'une page de stats, une barre de couleur
// Relit une page de stats : keys dit quelle stat est dans chaque colonne. Un nombre commence au bord gauche de sa colonne.
export function recheckPage(img, sides, grid, keys) {
  const strip = (g, r, n) => ({ x0: g.left + n * g.step - 0.05 * g.pitch, x1: g.left + n * g.step + Math.min(0.93 * g.step, 0.8 * g.pitch), y: r.y, pitch: g.pitch });
  const k = height(img, sides.flatMap((rows, i) => rows.map((r) => strip(grid[i], r, 0))), [0.088, 0.095, 0.102, 0.11, 0.118], SHORT);
  if (!k) return;
  sides.forEach((rows, i) => rows.forEach((r) => keys.forEach((key, n) => {
    if (!key) return;
    const g = grid[i];
    const tall = k * g.pitch;
    const { x0, x1, y } = strip(g, r, n);
    const all = readSigns(img, x0, x1, y, tall, SHORT);
    const out = [];
    // La part en %, plus loin sur la même ligne, n'en fait pas partie
    for (const x of all) {
      const last = out[out.length - 1];
      if (x.t === '/' || (last ? x.x - last.x > FAR * tall : x.x - x.w / 2 - x0 > 0.16 * g.pitch)) break;
      out.push(x);
    }
    if (out.length && out.length <= 6) put(r, key, numbers(out, tall)[0]);
  })));
}
