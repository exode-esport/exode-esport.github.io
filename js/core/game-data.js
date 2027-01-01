// Champions et objets de Wild Rift, et parties des équipes pros. Une tâche les relit chaque jour sur GitHub et refait ces fichiers si quelque
// chose a changé : un nouveau champion ou un nouvel objet arrive donc sans nouvelle version du site. L'appareil garde la dernière copie.
import { setChampions, cell } from './champions.js';
import { patch } from './store.js';

const BOX = 'donnees'; // cache à part : sw.js vide celui du site à chaque version
const here = (path) => new URL(path, document.baseURI).href;

// Donne la copie de l'appareil tout de suite, puis celle du réseau si elle est différente. Rend la dernière connue, ou null.
async function latest(path, valid, use) {
  const url = here(path);
  const box = await globalThis.caches?.open(BOX).catch(() => null);
  let text = await box?.match(url).then((r) => r?.text()).catch(() => null);
  let got = null;
  const take = (t) => { const d = JSON.parse(t); if (!valid(d)) throw new Error(`${path} : contenu inattendu`); got = d; use(d); };
  if (text) try { take(text); } catch (e) { console.warn(e); text = null; }
  try {
    const r = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(text ? 12000 : 30000) });
    if (!r.ok) throw new Error(`${path} : ${r.status}`);
    const fresh = await r.text();
    if (fresh !== text) { take(fresh); await box?.put(url, new Response(fresh, { headers: { 'Content-Type': 'application/json' } })).catch(() => {}); }
  } catch (e) { console.warn(`${path} : pas de nouvelle copie`, e); } // hors ligne : celle de l'appareil suffit
  return got;
}

/* ---------- Champions et objets ---------- */

let items = new Map();
let sheet = null;
let version = ''; // version du jeu, comme « 7.3 »
let since = ''; // jour où elle est sortie

const sheetOf = (d, name) => { const p = d.planches[name]; return { url: here(`img/${name}.webp?${p.v}`), per: d.planches.parLigne, size: p.cote }; };

let game = null;
export function loadGame() {
  game ||= latest('data/jeu.json', (d) => d.champions?.length > 100 && d.objets?.length > 50 && d.planches?.parLigne, (d) => {
    setChampions(d.champions, sheetOf(d, 'champions'));
    items = new Map(d.objets.map((o) => [o.i, o]));
    sheet = sheetOf(d, 'objets');
    version = d.jeu;
    since = d.quand || '';
    patch({}); // les écrans affichés se redessinent
  }).then((d) => { if (!d) game = null; return d; }); // rien du tout : on redemandera
  return game;
}

// Un objet : { i, n: nom, k: 'f' fini, 'b' bottes, 'c' composant, p: prix, s: ce qu'il donne, t: ce qu'il fait, x: case, m: autre mode de jeu, parti: date }
export const item = (id) => items.get(id) || null;
export const allItems = () => [...items.values()];
export const itemName = (id) => items.get(id)?.n || 'Objet';
export const itemSheet = () => sheet;
export const itemCell = (id, size) => { const x = items.get(id)?.x; return sheet && x != null ? cell(sheet, x, size) : null; };
export const gameVersion = () => version;
export const gameDate = () => since;

/* ---------- Parties des équipes pros ---------- */

let pros = null;
let asked = null;
let askedAt = 0;
let ready = null;
// Rend { vu, source, lien, ligue, saisons, parties }. Lu seulement quand l'aide de draft s'ouvre, au plus toutes les 3 heures.
// « then » est rappelé à chaque nouvelle copie : seul compte celui du dernier écran ouvert.
export function loadPros(then) {
  ready = then;
  if (asked && Date.now() - askedAt > 3 * 36e5) asked = null;
  if (!asked) {
    askedAt = Date.now();
    asked = latest('data/pro.json', (d) => d.parties?.length, (d) => { pros = d; ready?.(); }).then((d) => { if (!d) asked = null; return d; });
  }
  return asked;
}
export const prosNow = () => pros;
