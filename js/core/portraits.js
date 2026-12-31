// Reconnaît les champions d'après leur portrait sur une capture. Wild Rift reprend le dessin de l'icône officielle, cadré
// plus large ou plus serré : on essaie plusieurs cadrages de chaque icône et on garde celui qui ressemble le plus au portrait.
import { CHAMPIONS } from '../data/champions.js';

const SIZE = 60; // côté d'une icône sur la planche (fabriquée par outils/essais/portraits.py)
const PER_ROW = 12;
// Portraits découpés dans de vraies captures, quand le jeu n'a pas repris l'icône officielle (img/portraits-jeu.jpg, par portraits_jeu.py)
const IN_GAME = ['nautilus', 'gragas', 'morgana', 'miss-fortune', 'chogath', 'fiora', 'mordekaiser', 'jinx', 'alistar'];
const EDGE = 0.92; // le bord des icônes est noirci
const SURE = 0.7; // en dessous, ou trop proche du deuxième, on ne remplit pas
const GAP = 0.09;

// Points comparés, dans un portrait de rayon 1 : ni le niveau écrit en bas, ni le badge « pouce » en haut à gauche
function grid(step) {
  const u = [];
  const v = [];
  const reach = Math.floor(0.7 / step);
  for (let j = -reach; j <= reach; j += 1) for (let i = -reach; i <= reach; i += 1) {
    const x = i * step;
    const y = j * step;
    if (x * x + y * y <= 0.55 && y <= 0.33 && !(x < -0.15 && y < -0.35)) { u.push(x); v.push(y); }
  }
  const near = u.map((x, i) => u.map((_, k) => k).filter((k) => Math.hypot(u[k] - x, v[k] - v[i]) < 0.27));
  return { n: u.length, u, v, near, rgb: new Float32Array(u.length * 3) };
}
const COARSE = grid(0.14);
const FINE = grid(0.1);

// Place des portraits quand rien d'écrit ne la donne (pas de niveau sous le portrait) : le même cercle au même endroit de chaque ligne,
// à gauche des pseudos. Son liseré tranche avec le fond, tout autour. On regarde le cercle entier : sans le bas, un cercle plus petit et
// plus haut ferait aussi bien l'affaire. Le badge qui le cache parfois n'est que sur une ligne ou deux.
const RIM = [];
for (let a = 0; a < 360; a += 10) RIM.push([Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]);
export function locate({ data, width, height }, rows, left, pitch) {
  const at = (x, y) => (Math.min(height - 1, Math.max(0, Math.round(y))) * width + Math.min(width - 1, Math.max(0, Math.round(x)))) * 4;
  const edge = (x, dy, r) => {
    let s = 0;
    for (const { y } of rows) for (const [c, i] of RIM) {
      const p = at(x + c * r * 0.985, y + dy + i * r * 0.985);
      const q = at(x + c * r * 1.09, y + dy + i * r * 1.09);
      s += Math.abs(data[p] - data[q]) + Math.abs(data[p + 1] - data[q + 1]) + Math.abs(data[p + 2] - data[q + 2]);
    }
    return s / (rows.length * RIM.length);
  };
  let best = { s: 0 };
  const test = (x, dy, r) => { const s = edge(x, dy, r); if (s > best.s) best = { s, x, dy, r }; };
  const px = pitch / 100;
  for (let r = 27; r <= 43; r += 1) for (let gap = 4; gap <= 34; gap += 2) for (let dy = -6; dy <= 34; dy += 2) test(left - (r + gap) * px, dy * px, r * px);
  for (const k of [0.6, 0.3]) { const { x, dy, r } = best; for (let i = -2; i <= 2; i += 1) for (let j = -2; j <= 2; j += 1) for (let l = -2; l <= 2; l += 1) test(x + i * k * px, dy + j * k * px, r + l * k * px); }
  return best;
}

// Bord gauche des pseudos : toujours à la même distance du portrait, même quand on n'a pas su lire leur premier signe
export function nameLeft(rows, { left, pitch }) {
  const face = rows.find((r) => r.face)?.face;
  return face && (left === null || Math.abs(left - face.x - 0.49 * pitch) > 0.06 * pitch) && !(left - face.x > pitch) ? face.x + 0.49 * pitch : left;
}

// Points encore dans l'icône quand on la voit à travers un cadre [demi-côté, centre x, centre y, inclinaison]
const visible = (g, [s, x, y, t = 0]) => {
  const c = s * Math.cos(t);
  const i = s * Math.sin(t);
  return Uint8Array.from(g.u.map((_, k) => k).filter((k) => Math.abs(x + c * g.u[k] - i * g.v[k]) < EDGE && Math.abs(y + i * g.u[k] + c * g.v[k]) < EDGE));
};

const VIEWS = [];
for (const s of [0.62, 0.7, 0.8, 0.9, 1.02, 1.16, 1.32, 1.5]) {
  const step = 0.13 * s;
  const reach = Math.floor(0.3 / step);
  for (let i = -reach; i <= reach; i += 1) for (let j = -reach; j <= reach; j += 1) {
    const v = [s, i * step, j * step];
    const on = visible(COARSE, v);
    if (on.length > 0.6 * COARSE.n) VIEWS.push({ v, on });
  }
}

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };

export async function pixels(src) {
  const im = new Image();
  im.src = src;
  await im.decode();
  const g = canvas(im.naturalWidth, im.naturalHeight);
  g.drawImage(im, 0, 0);
  return g.getImageData(0, 0, im.naturalWidth, im.naturalHeight);
}

export function sample({ data, width, height }, x, y, half, g, tilt = 0) {
  const cos = half * Math.cos(tilt);
  const sin = half * Math.sin(tilt);
  for (let i = 0; i < g.n; i += 1) {
    const px = Math.min(width - 1.001, Math.max(0, x + g.u[i] * cos - g.v[i] * sin));
    const py = Math.min(height - 1.001, Math.max(0, y + g.u[i] * sin + g.v[i] * cos));
    const x0 = px | 0;
    const y0 = py | 0;
    const a = px - x0;
    const b = py - y0;
    const p = (y0 * width + x0) * 4;
    const q = p + width * 4;
    for (let c = 0; c < 3; c += 1) g.rgb[i * 3 + c] = (data[p + c] * (1 - a) + data[p + 4 + c] * a) * (1 - b) + (data[q + c] * (1 - a) + data[q + 4 + c] * a) * b;
  }
  return g.rgb;
}

// Trois façons de décrire l'image, mises bout à bout : clarté, détails (écart avec les points voisins), teintes.
// Chacune est centrée et ramenée à son poids : le produit de deux descriptions donne leur ressemblance, de 0 à 1.
function describe(rgb, g, on, grey) {
  const m = on.length;
  const out = new Float32Array(m * (grey ? 2 : 4));
  const light = new Float32Array(g.n);
  for (let i = 0; i < g.n; i += 1) light[i] = 0.3 * rgb[i * 3] + 0.59 * rgb[i * 3 + 1] + 0.11 * rgb[i * 3 + 2];
  for (let k = 0; k < m; k += 1) {
    const i = on[k];
    let around = 0;
    for (const j of g.near[i]) around += light[j];
    out[k] = light[i];
    out[m + k] = light[i] - around / g.near[i].length;
    if (grey) continue;
    out[2 * m + k] = 0.7 * (rgb[i * 3] - rgb[i * 3 + 1]);
    out[3 * m + k] = 0.35 * (rgb[i * 3] + rgb[i * 3 + 1]) - 0.7 * rgb[i * 3 + 2];
  }
  for (let b = 0; b < out.length; b += m) {
    let mean = 0;
    for (let k = b; k < b + m; k += 1) mean += out[k] / m;
    for (let k = b; k < b + m; k += 1) out[k] -= mean;
  }
  const scale = (from, to, weight) => {
    let sum = 1e-6;
    for (let k = from; k < to; k += 1) sum += out[k] * out[k];
    const f = Math.sqrt(weight / sum);
    for (let k = from; k < to; k += 1) out[k] *= f;
  };
  scale(0, m, grey ? 0.4 : 0.3);
  scale(m, 2 * m, grey ? 0.6 : 0.4);
  if (!grey) scale(2 * m, 4 * m, 0.3);
  return out;
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < b.length; i += 1) s += a[i] * b[i]; return s; };

const look = (img, [s, x, y, t], g) => { const m = img.width / 2; return sample(img, m - 0.5 + x * m, m - 0.5 + y * m, s * m, g, t); };

// Une planche d'images carrées, rangées par lignes de n
const cells = (src, ids, n) => pixels(src).then((all) => ids.map((id, i) => {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  const x = (i % n) * SIZE;
  const y = Math.floor(i / n) * SIZE;
  for (let r = 0; r < SIZE; r += 1) data.set(all.data.subarray(((y + r) * all.width + x) * 4, ((y + r) * all.width + x + SIZE) * 4), r * SIZE * 4);
  return { id, img: { data, width: SIZE, height: SIZE } };
}).filter(({ img }) => img.data.some((v, i) => i % 4 < 3 && v > 40))); // une case noire : pas d'icône officielle

let sheets = null;
async function icons(learned) {
  sheets ||= Promise.all([cells('img/portraits.jpg', CHAMPIONS.map(([id]) => id), PER_ROW), cells('img/portraits-jeu.jpg', IN_GAME, IN_GAME.length)]);
  const own = await Promise.all(learned.map((l) => pixels(l.img).then((img) => ({ id: l.champ, img }), () => null)));
  return [...(await sheets).flat(), ...own.filter(Boolean)];
}

// faces : [{ x, y, r }] sur l'image. learned : portraits montrés par l'équipe, [{ champ, img: 'data:…' }].
// Rend pour chacun { sure: champion ou null, list: les plus ressemblants [{ id, score }], grey: portrait en noir et blanc }.
// Le cercle trouvé peut être un peu petit ou un peu grand : ceux qui restent incertains sont repris avec d'autres tailles.
export async function recognise(img, faces, learned = []) {
  const all = await icons(learned);
  const out = await compare(img, faces, all);
  for (const k of [1.1, 0.92]) {
    const left = out.map((o, i) => i).filter((i) => !out[i].sure);
    if (!left.length) break;
    const again = await compare(img, left.map((i) => ({ ...faces[i], r: faces[i].r * k })), all);
    left.forEach((i, n) => { if (again[n].sure || again[n].list[0].score > out[i].list[0].score) out[i] = again[n]; });
  }
  return out;
}

async function compare(img, faces, all) {
  const shots = faces.map((face) => {
    const rgb = sample(img, face.x, face.y, face.r, FINE);
    let color = 0;
    for (let i = 0; i < rgb.length; i += 3) color += Math.max(rgb[i], rgb[i + 1], rgb[i + 2]) - Math.min(rgb[i], rgb[i + 1], rgb[i + 2]);
    const grey = color / FINE.n < 9; // joueur parti : portrait en noir et blanc
    const fine = Float32Array.from(rgb);
    sample(img, face.x, face.y, face.r, COARSE);
    return { grey, fine, seen: VIEWS.map((w) => describe(COARSE.rgb, COARSE, w.on, grey)), best: [] };
  });
  const color = shots.some((s) => !s.grey);
  const greys = shots.some((s) => s.grey);

  // 1. Toutes les icônes, vite fait
  let pause = performance.now();
  for (const icon of all) {
    const top = shots.map(() => ({ icon, score: -1, v: null }));
    VIEWS.forEach((w, j) => {
      look(icon.img, w.v, COARSE);
      const c = color && describe(COARSE.rgb, COARSE, w.on, false);
      const n = greys && describe(COARSE.rgb, COARSE, w.on, true);
      shots.forEach((s, i) => { const score = dot(s.grey ? n : c, s.seen[j]); if (score > top[i].score) Object.assign(top[i], { score, v: w.v }); });
    });
    shots.forEach((s, i) => s.best.push(top[i]));
    if (performance.now() - pause > 40) { await new Promise((r) => { setTimeout(r); }); pause = performance.now(); } // laisse l'écran respirer
  }

  // 2. Les plus proches, en ajustant le cadre
  return shots.map((s) => {
    const list = [];
    const near = s.best.sort((x, y) => y.score - x.score).slice(0, 18);
    const refine = (tilt) => {
      for (const b of near) {
        let score = -1;
        let v = [...b.v, tilt];
        const test = (w) => {
          const on = visible(FINE, w);
          if (w[0] < 0.55 || w[0] > 1.6 || on.length < 0.55 * FINE.n) return;
          const n = dot(describe(look(b.icon.img, w, FINE), FINE, on, s.grey), describe(s.fine, FINE, on, s.grey));
          if (n > score) { score = n; v = w; }
        };
        test(v);
        for (const step of [0.06, 0.06, 0.03]) {
          const [z, x, y] = v;
          for (const dz of [-step, 0, step]) for (const dx of [-step, 0, step]) for (const dy of [-step, 0, step]) if (dz || dx || dy) test([z * (1 + dz), x + dx * z, y + dy * z, tilt]);
        }
        const same = list.find((o) => o.id === b.icon.id);
        if (!same) list.push({ id: b.icon.id, score }); else same.score = Math.max(same.score, score);
      }
    };
    refine(0);
    // Quelques portraits du jeu (Morgana) sont un peu penchés par rapport à l'icône officielle
    if (Math.max(...list.map((o) => o.score)) < SURE + 0.05) for (const tilt of [-0.17, 0.17, -0.34, 0.34]) refine(tilt);
    list.sort((x, y) => y.score - x.score);
    return { grey: s.grey, sure: list[0].score >= SURE && list[0].score - (list[1]?.score ?? 0) >= GAP ? list[0].id : null, list };
  });
}

// Découpe l'image : rend une fonction (x0, y0, x1, y1) -> petit canvas, deux fois plus grand pour rester net à l'écran
export function cutter(img) {
  const from = canvas(img.width, img.height);
  from.putImageData(img, 0, 0);
  return (x0, y0, x1, y1, w = Math.round((x1 - x0) * 2), h = Math.round((y1 - y0) * 2)) => {
    const to = canvas(w, h);
    to.imageSmoothingQuality = 'high';
    to.drawImage(from.canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, w, h);
    return to.canvas;
  };
}

// Petit portrait carré, à montrer et à retenir pour la prochaine fois
export const cutFace = (cut, { x, y, r }) => cut(x - r, y - r, x + r, y + r, 48, 48).toDataURL('image/jpeg', 0.85);
