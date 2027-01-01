// Reconnaît les objets de chaque joueur sur le tableau des scores : six cases sous son KDA, les bottes dans la dernière.
// Chaque case est comparée aux images officielles des objets de Wild Rift.
import { loadGame, allItems, itemSheet } from './game-data.js';
import { sample } from './portraits.js';

const STEP = 0.798; // d'une case à la suivante ; l'unité est l'écart entre deux nombres du KDA
const DOWN = 0.94; // du KDA aux objets
const FROM = [0.16, 0.04]; // première case, à partir du premier nombre : équipe de gauche, de droite
const HALF = [0.29, 0.31]; // demi-côté d'une case
const ZOOM = [1, 0.92, 0.84]; // le jeu cadre parfois l'image un peu plus serré
const EMPTY = 20; // case vide : presque unie
const SURE = 0.62;
const GAP = 0.07;

// Points regardés dans une case, bandes comprises dans « rows » seulement
const square = (n, rows = () => true) => {
  const at = Array.from({ length: n }, (_, i) => (0.86 * (2 * i - n + 1)) / (n - 1));
  const down = at.filter(rows);
  return { n: n * down.length, u: down.flatMap(() => at), v: down.flatMap((y) => at.map(() => y)), rgb: new Float32Array(n * down.length * 3) };
};
const GRIDS = {
  coarse: square(7), // pour trouver la rangée
  fine: square(13),
  rim: square(13, (y) => y < -0.2 || y > 0.5), // sans le milieu, où le jeu écrit parfois un compteur
};

// Couleurs de chaque point, centrées et ramenées à 1 : le produit de deux descriptions donne leur ressemblance. Rend aussi le contraste.
function describe(rgb, { n }) {
  const out = new Float32Array(n * 3);
  let sum = 0;
  for (let c = 0; c < 3; c += 1) {
    let mean = 0;
    for (let i = 0; i < n; i += 1) mean += rgb[i * 3 + c] / n;
    for (let i = 0; i < n; i += 1) { const x = rgb[i * 3 + c] - mean; out[i * 3 + c] = x; sum += x * x; }
  }
  const k = 1 / Math.sqrt(sum + 1e-6);
  for (let i = 0; i < out.length; i += 1) out[i] *= k;
  return { d: out, spread: Math.sqrt(sum / (n * 3)) };
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 1) s += a[i] * b[i]; return s; };

let known = null; // { url, refs: [{ id, boots, coarse: [cadre], fine: [cadres], rim: [cadres] }] }
async function icons() {
  await loadGame();
  const { url, per, size } = itemSheet() || {};
  if (!url) throw new Error("pas d'images d'objets");
  if (known?.url === url) return known.refs;
  const im = new Image();
  im.src = url;
  await im.decode();
  // À la taille qu'ils ont à peu près sur une capture : les détails trop fins n'y sont pas
  const side = 40;
  const c = document.createElement('canvas');
  c.width = (im.naturalWidth / size) * side;
  c.height = (im.naturalHeight / size) * side;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, 0, 0, c.width, c.height);
  const all = g.getImageData(0, 0, c.width, c.height);
  const see = (o, kind, zooms = ZOOM) => zooms.map((z) => describe(sample(all, ((o.x % per) + 0.5) * side - 0.5, (Math.floor(o.x / per) + 0.5) * side - 0.5, (z * side) / 2, GRIDS[kind]), GRIDS[kind]).d);
  const refs = allItems().filter((o) => o.x != null && !o.m && !o.parti).map((o) => ({ id: o.i, boots: o.k === 'b', coarse: see(o, 'coarse', [0.92]), fine: see(o, 'fine'), rim: see(o, 'rim') }));
  known = { url, refs };
  return refs;
}

// Ajoute à chaque ligne « items » : les objets reconnus, ou null s'il n'y en a aucun. Rend le détail de chaque case, pour les essais.
export async function readItems(img, sides, grid) {
  const refs = await icons();
  const log = [];
  sides.forEach((rows, i) => {
    const { cols } = grid[i] || {};
    if (!cols || !rows.length) return;
    const unit = (cols[2] - cols[0]) / 2;
    const at = (r, k, dx, dy) => [cols[0] + (FROM[i] + k * STEP + dx) * unit, r.y + (DOWN + dy) * unit];
    const look = (r, k, [dx, dy, half], kind) => { const [x, y] = at(r, k, dx, dy); return describe(sample(img, x, y, half * unit, GRIDS[kind]), GRIDS[kind]); };

    // 1. Où est la rangée ? Le même décalage pour toute l'équipe : celui où les cases ressemblent le plus à des objets
    let spot = { s: -1 };
    for (let dx = -0.15; dx <= 0.151; dx += 0.05) for (let dy = -0.15; dy <= 0.151; dy += 0.05) {
      let s = 0;
      for (const r of rows) for (const k of [0, 1, 2]) { const { d, spread } = look(r, k, [dx, dy, 0.3], 'coarse'); if (spread > EMPTY) s += refs.reduce((m, ref) => Math.max(m, dot(d, ref.coarse[0])), 0); }
      if (s > spot.s) spot = { s, dx, dy };
    }

    // 2. Chaque case, de près : toutes les images, puis les plus proches en ajustant le cadre
    for (const r of rows) {
      const items = [];
      for (let k = 0; k < 6; k += 1) {
        const here = [spot.dx, spot.dy, 0.3];
        const first = look(r, k, here, 'fine');
        if (first.spread < EMPTY) { log.push({ i, r, k, empty: true, spread: first.spread }); continue; }
        const views = [];
        for (const dx of [-0.08, -0.04, 0, 0.04, 0.08]) for (const dy of [-0.04, 0, 0.04]) for (const half of HALF) views.push([spot.dx + dx, spot.dy + dy, half]);
        const judge = (kind) => {
          const wide = [-0.05, 0.03].map((dx) => look(r, k, [spot.dx + dx, spot.dy, 0.3], kind).d);
          const near = refs.map((ref) => ({ ref, s: Math.max(...wide.flatMap((d) => ref[kind].map((x) => dot(d, x)))) })).sort((a, b) => b.s - a.s).slice(0, 12);
          for (const v of views) { const { d } = look(r, k, v, kind); for (const o of near) for (const x of o.ref[kind]) { const s = dot(d, x); if (s > o.s) { o.s = s; o.v = v; } } }
          near.sort((a, b) => b.s - a.s);
          return { v: near[0].v, id: near[0].ref.id, boots: near[0].ref.boots, s: near[0].s, gap: near[0].s - near[1].s, next: near[1].ref.id };
        };
        let got = judge('fine');
        if (got.s < 0.75) { const rim = judge('rim'); if (rim.s > got.s + 0.05 && rim.gap > Math.max(got.gap, 0.12)) got = { ...rim, rim: true }; }
        const sure = got.s >= (k === 5 && got.boots ? SURE - 0.12 : SURE) && got.gap >= GAP; // la dernière case est celle des bottes : peu de choix
        if (sure) items.push(got.id);
        log.push({ i, r, k, ...got, sure, spot, at: at(r, k, spot.dx, spot.dy), unit });
      }
      r.items = items.length ? items : null;
    }
  });
  return log;
}
