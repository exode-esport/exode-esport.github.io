// Lit le texte d'une image dans l'appareil : repère les lignes de texte, puis lit chacune. Travaille à part (voir reader.js).
// Modèles PP-OCRv6 et v5 (PaddleOCR), exécutés par ONNX Runtime Web. Licences dans vendor/lecteur/.
import * as ort from '../../vendor/lecteur/ort.wasm.min.mjs';

const HOME = new URL('../../vendor/lecteur/', import.meta.url).href;
ort.env.wasm.wasmPaths = HOME;
ort.env.wasm.numThreads = 1; // plusieurs fils demandent des en-têtes que l'hébergeur du site n'envoie pas
ort.env.logLevel = 'error';

/* ---------- Fichiers du lecteur ---------- */

// Trop gros pour être gardés avec le site : téléchargés quand on en a besoin, puis gardés à part. Leur taille dit où en est le téléchargement.
const KEEP = 'lecteur-1'; // à changer si l'un de ces fichiers change
const SIZES = { 'ort-wasm-simd-threaded.wasm': 14848852, 'lignes-tiny.onnx': 1829618, 'texte-tiny.onnx': 4489813, 'texte.onnx': 21234383, 'coreen.onnx': 13488748, 'thai.onnx': 7915294, 'cyrillique.onnx': 7911802, 'grec.onnx': 7832350, 'arabe.onnx': 8023828 };
const going = new Map(); // téléchargements en cours : [reçu, total]
const tell = () => { const all = [...going.values()]; postMessage({ load: [all.reduce((s, x) => s + x[0], 0), all.reduce((s, x) => s + x[1], 0)] }); };

async function file(name) {
  const box = await self.caches?.open(KEEP).catch(() => null); // absent en navigation privée, sur certains appareils
  const had = await box?.match(HOME + name).catch(() => null);
  if (had) return had.arrayBuffer();
  const size = SIZES[name] || 0;
  if (size) { going.set(name, [0, size]); tell(); }
  try {
    const r = await fetch(HOME + name, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${name} : ${r.status}`);
    const parts = [];
    let got = 0; let told = 0;
    for (const from = r.body.getReader(); ;) {
      const { done, value } = await from.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      if (size) { going.get(name)[0] = got; if (got - told > 3e5) { told = got; tell(); } }
    }
    if (size && got !== size) throw new Error(`${name} : ${got} octets sur ${size}`);
    const all = new Blob(parts);
    await box?.put(HOME + name, new Response(all)).catch(() => {}); // plus de place : on le retéléchargera
    return all.arrayBuffer();
  } catch (e) { throw new Error(`réseau : ${name}, ${e.message}`); } finally { going.delete(name); }
}
self.caches?.keys().then((all) => { for (const n of all) if (n.startsWith('lecteur-') && n !== KEEP) caches.delete(n); }, () => {});

const once = (make) => { const got = new Map(); return (key) => { if (!got.has(key)) got.set(key, make(key).catch((e) => { got.delete(key); throw e; })); return got.get(key); }; };
const engine = once(async (name) => { ort.env.wasm.wasmBinary = await file(name); });
const model = once(async (name) => {
  const [data] = await Promise.all([file(`${name}.onnx`), engine('ort-wasm-simd-threaded.wasm')]);
  return ort.InferenceSession.create(data, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
});
const signs = once(async (name) => ['', ...new TextDecoder().decode(await file(`${name}.txt`)).split('\n'), ' ']); // 0 : rien ; le dernier : une espace
async function run(name, data, dims) {
  const m = await model(name);
  const out = await m.run({ [m.inputNames[0]]: new ort.Tensor('float32', data, dims) });
  return out[m.outputNames[0]];
}

/* ---------- Agrandir, réduire ---------- */

// Poids de chaque point de départ dans chaque point d'arrivée ; en réduisant, tous les points comptent
function weights(from, size, n) {
  const step = size / n;
  const reach = Math.max(1, step);
  return Array.from({ length: n }, (_, i) => {
    const at = from + (i + 0.5) * step - 0.5;
    const a = Math.ceil(at - reach); const b = Math.floor(at + reach);
    const w = [];
    let sum = 0;
    for (let k = a; k <= b; k += 1) { const v = Math.max(0, 1 - Math.abs(k - at) / reach); w.push(v); sum += v; }
    return { a, w: w.map((v) => v / sum) };
  });
}

// Un morceau de l'image, à la taille voulue, comme les modèles l'attendent : bleu, vert, rouge, chacun d'un bloc. wide : largeur avec la marge à droite
function piece({ data, width, height }, x, y, w, h, W, H, { mean, std }, wide = W) {
  const cols = weights(x, w, W);
  const rows = weights(y, h, H);
  const top = Math.max(0, rows[0].a); const low = Math.min(height - 1, rows[H - 1].a + rows[H - 1].w.length - 1);
  const mid = new Float32Array((low - top + 1) * W * 3);
  for (let j = top; j <= low; j += 1) for (let i = 0, o = (j - top) * W * 3; i < W; i += 1, o += 3) {
    const { a, w: ws } = cols[i];
    let r = 0; let g = 0; let b = 0;
    for (let k = 0; k < ws.length; k += 1) { const p = (j * width + Math.min(width - 1, Math.max(0, a + k))) * 4; r += data[p] * ws[k]; g += data[p + 1] * ws[k]; b += data[p + 2] * ws[k]; }
    mid[o] = r; mid[o + 1] = g; mid[o + 2] = b;
  }
  const out = new Float32Array(3 * H * wide);
  for (let j = 0; j < H; j += 1) {
    const { a, w: ws } = rows[j];
    for (let c = 0; c < 3; c += 1) { // rangés bleu, vert, rouge
      const k1 = 1 / (255 * std[c]); const k0 = mean[c] / std[c];
      for (let i = 0, o = (c * H + j) * wide; i < W; i += 1, o += 1) {
        let v = 0;
        for (let k = 0; k < ws.length; k += 1) v += mid[((Math.min(low, Math.max(top, a + k)) - top) * W + i) * 3 + 2 - c] * ws[k];
        out[o] = v * k1 - k0;
      }
    }
  }
  return out;
}

/* ---------- Repérer les lignes de texte ---------- */

const PHOTO = { mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] };
const HALF = { mean: [0.5, 0.5, 0.5], std: [0.5, 0.5, 0.5] };

// Rend les boîtes trouvées { x, y, w, h, c }, en points de l'image. side : grand côté de l'image donnée au modèle
async function find(img, side, name) {
  const k = side / Math.max(img.width, img.height);
  const W = Math.max(32, Math.round((img.width * k) / 32) * 32);
  const H = Math.max(32, Math.round((img.height * k) / 32) * 32);
  const { data: p } = await run(name, piece(img, 0, 0, img.width, img.height, W, H, PHOTO), [1, 3, H, W]);
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  const kx = img.width / W; const ky = img.height / H;
  const out = [];
  for (let s = 0; s < p.length; s += 1) {
    if (seen[s] || p[s] <= 0.3) continue;
    let n = 1; let size = 0; let sum = 0;
    let x0 = W; let x1 = 0; let y0 = H; let y1 = 0;
    stack[0] = s; seen[s] = 1;
    while (n) {
      n -= 1;
      const q = stack[n]; const x = q % W; const y = (q - x) / W;
      size += 1; sum += p[q];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let b = y ? -1 : 0; b <= (y < H - 1 ? 1 : 0); b += 1) for (let a = x ? -1 : 0; a <= (x < W - 1 ? 1 : 0); a += 1) {
        const t = q + b * W + a;
        if (!seen[t] && p[t] > 0.3) { seen[t] = 1; stack[n] = t; n += 1; }
      }
    }
    const w = x1 - x0 + 1; const h = y1 - y0 + 1;
    if (w < 3 || h < 3 || sum / size < 0.5) continue;
    const d = (size * 1.6) / (2 * (w + h)); // le modèle ne rend que le cœur de chaque ligne
    out.push({ x: (x0 - d) * kx, y: (y0 - d) * ky, w: (w + 2 * d) * kx, h: (h + 2 * d) * ky, c: sum / size });
  }
  return out;
}

/* ---------- Lire une ligne ---------- */

const TALL = 48; // hauteur de ligne attendue par les modèles
const allow = new Map(); // signes permis, par modèle et par filtre
async function allowed(name, filter) {
  const key = `${name}|${filter}`;
  if (!allow.has(key)) { const re = new RegExp(filter, 'u'); allow.set(key, Uint8Array.from(await signs(name), (s, i) => (!i || re.test(s) ? 1 : 0))); }
  return allow.get(key);
}

// Signes d'une boîte, de gauche à droite : { t, at, c } ; at : milieu du signe, en points de l'image
async function read(img, box, name, filter) {
  const x = Math.max(0, box.x); const y = Math.max(0, box.y);
  const w = Math.min(img.width, box.x + box.w) - x; const h = Math.min(img.height, box.y + box.h) - y;
  if (w < 2 || h < 2) return [];
  const W = Math.max(8, Math.round((w * TALL) / h));
  const wide = Math.max(64, Math.ceil(W / 32) * 32);
  const { data: p, dims: [, T, N] } = await run(name, piece(img, x, y, w, h, W, TALL, HALF, wide), [1, 3, TALL, wide]);
  const list = await signs(name);
  const may = filter ? await allowed(name, filter) : null;
  const out = [];
  let last = 0;
  for (let t = 0; t < T; t += 1) {
    let best = 0; let c = -1;
    for (let i = 0, q = t * N; i < N; i += 1, q += 1) if (p[q] > c && (!may || may[i])) { c = p[q]; best = i; }
    if (best && best === last) { const s = out[out.length - 1]; s.sum += c; s.mid += c * t; s.c = Math.max(s.c, c); } else if (best) out.push({ t: list[best], c, sum: c, mid: c * t });
    last = best;
  }
  const step = ((wide / T) * w) / W;
  return out.map((s) => ({ t: s.t, c: s.c, at: x + (s.mid / s.sum + 0.5) * step }));
}

/* ---------- Une ligne -> des mots ---------- */

// Encre d'une boîte : ce qui est nettement plus clair que le fond. Rend, pour chaque colonne, le haut et le bas de l'encre, ou null.
function inked({ data, width, height }, box) {
  const x0 = Math.max(0, Math.floor(box.x)); const y0 = Math.max(0, Math.floor(box.y));
  const W = Math.min(width, Math.ceil(box.x + box.w)) - x0; const H = Math.min(height, Math.ceil(box.y + box.h)) - y0;
  const v = new Uint8Array(Math.max(0, W * H));
  const many = new Uint32Array(256);
  for (let j = 0, o = 0; j < H; j += 1) for (let i = 0, q = ((y0 + j) * width + x0) * 4; i < W; i += 1, q += 4, o += 1) { v[o] = Math.max(data[q], data[q + 1], data[q + 2]); many[v[o]] += 1; }
  const rank = (share) => { let left = v.length * share; let k = 0; while (k < 255 && (left -= many[k]) > 0) k += 1; return k; };
  const dark = rank(0.35); const lit = rank(0.99);
  const min = dark + 0.45 * (lit - dark);
  const cols = Array.from({ length: Math.max(0, W) }, (_, i) => {
    if (lit - dark < 30) return null;
    let a = -1; let b = -1;
    for (let j = 0; j < H; j += 1) if (v[j * W + i] > min) { if (a < 0) a = j; b = j; }
    return a < 0 ? null : [y0 + a, y0 + b + 1];
  });
  const at = (x) => cols[Math.round(x) - x0] || null;
  return {
    // Le plus grand vide entre deux abscisses : [largeur, milieu]
    hole(a, b) { let best = [0, (a + b) / 2]; let n = 0; for (let x = Math.ceil(a); x <= b; x += 1) { if (at(x)) n = 0; else { n += 1; if (n > best[0]) best = [n, x - (n - 1) / 2]; } } return best; },
    // Bords de l'encre entre deux abscisses
    edges(a, b) {
      const e = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (let x = Math.ceil(a); x < b; x += 1) { const c = at(x); if (c) { e.x0 = Math.min(e.x0, x); e.x1 = Math.max(e.x1, x + 1); e.y0 = Math.min(e.y0, c[0]); e.y1 = Math.max(e.y1, c[1]); } }
      return e.x1 > e.x0 ? e : null;
    },
  };
}

// Coupe aux espaces et là où il y a un vide (une icône et un chiffre) ; les barres de « 7 / 1 / 11 » sont mises à part
function split(img, box, signs) {
  const k = inked(img, box);
  const tall = 0.66 * box.h; // la boîte dépasse un peu les lettres
  const out = [];
  let cur = []; let from = box.x;
  const flush = (to) => {
    if (cur.length) {
      const e = k.edges(from, to) || { x0: Math.max(from, cur[0].at - 0.3 * tall), x1: Math.min(to, cur[cur.length - 1].at + 0.3 * tall), y0: box.y + 0.17 * box.h, y1: box.y + 0.83 * box.h };
      const sum = cur.reduce((s, x) => s + x.c, 0);
      out.push({ t: cur.map((s) => s.t).join(''), x: e.x0, y: e.y0, w: e.x1 - e.x0, h: e.y1 - e.y0, c: +(sum / cur.length).toFixed(2), m: +Math.min(...cur.map((s) => s.c)).toFixed(2) });
    }
    cur = []; from = to;
  };
  signs.forEach((s, i) => {
    const before = signs[i - 1];
    if (s.t === ' ') { flush(s.at); return; }
    if (before && before.t !== ' ') {
      const [wide, mid] = k.hole(before.at, s.at);
      if (wide > 0.6 * tall || s.t === '/' || before.t === '/') flush(mid);
    }
    cur.push(s);
  });
  flush(box.x + box.w);
  return out;
}

// « 21 718 » (l'or, selon la langue du jeu) reste un seul nombre, et « 25 % » un seul pourcentage
function together(words) {
  const out = [];
  for (const w of [...words].sort((a, b) => a.x - b.x)) {
    const next = (p) => { const gap = w.x - p.x - p.w; return gap > -2 && gap < 1.1 * Math.max(p.h, w.h) && Math.abs(p.y + p.h / 2 - w.y - w.h / 2) < Math.max(p.h, w.h) / 2; };
    const last = (/^\d{3}\D?$/.test(w.t) && out.find((p) => /^\d{1,2}$/.test(p.t) && next(p))) || (/^%$/.test(w.t) && out.find((p) => /^\d{1,3}$/.test(p.t) && next(p)));
    if (!last) { out.push(w); continue; }
    const y1 = Math.max(last.y + last.h, w.y + w.h);
    Object.assign(last, { t: w.t === '%' ? `${last.t}%` : `${last.t} ${w.t}`, w: w.x + w.w - last.x, y: Math.min(last.y, w.y), c: Math.min(last.c, w.c), m: Math.min(last.m, w.m) });
    last.h = y1 - last.y;
  }
  return out;
}

// Le lecteur va de gauche à droite : l'arabe se remet à l'endroit, sans retourner les chiffres ni les lettres latines
const RTL = /\p{Script=Arabic}/u;
const straighten = (t) => (RTL.test(t) ? [...t].reverse().join('').replace(/[\p{Script=Latin}\p{Nd}.,_-]{2,}/gu, (x) => [...x].reverse().join('')) : t);

/* ---------- Demandes de la page ---------- */

const jobs = {
  // Tout ce qui est écrit sur l'image : { t, x, y, w, h, c, m } ; c : confiance moyenne, m : celle du signe le moins sûr
  async page({ img, side, find: finder, read: name, filter }) {
    const boxes = await find(img, side, finder);
    const out = [];
    for (const b of boxes) out.push(...split(img, b, await read(img, b, name, filter)));
    return { words: together(out), boxes: boxes.length };
  },
  // Pseudos découpés : [signe, début, fin, confiance, espace avant], en parts de la largeur. Mot par mot dans les écritures où les signes se lient.
  async names({ parts, scripts }) {
    const out = {};
    for (const name of scripts) {
      out[name] = [];
      for (const img of parts) {
        const box = { x: 0, y: 0, w: img.width, h: img.height };
        const got = await read(img, box, name);
        const near = 0.3 * img.height;
        const put = (t, a, b, c) => [t, +(Math.max(0, a) / img.width).toFixed(4), +(Math.min(img.width, b) / img.width).toFixed(4), +c.toFixed(2)];
        out[name].push(name === 'texte' || name === 'coreen'
          ? got.map((s, i) => [...put(s.t, Math.max(s.at - near, i ? (got[i - 1].at + s.at) / 2 : 0), Math.min(s.at + near, i < got.length - 1 ? (got[i + 1].at + s.at) / 2 : Infinity), s.c), i > 0 && got[i - 1].t === ' ']).filter((s) => s[0] !== ' ')
          : split(img, box, got).map((w) => put(straighten(w.t), w.x, w.x + w.w, w.c)));
      }
    }
    return out;
  },
  async find({ img, side, name }) { return find(img, side, name); },
  async read({ img, boxes, name, filter }) { const out = []; for (const b of boxes) out.push(await read(img, b, name, filter)); return out; },
  async warm({ names }) { await Promise.all(names.map(model)); },
};
onmessage = async ({ data: { id, job, ...ask } }) => {
  const t = performance.now();
  try { postMessage({ id, got: await jobs[job](ask), ms: performance.now() - t }); } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
};
