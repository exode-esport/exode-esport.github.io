// Lit le texte d'une capture dans l'appareil : l'image n'est envoyée nulle part. Le gros du travail se fait à part, dans
// reader-worker.js, pour que la page reste vive. Les fichiers du lecteur se téléchargent à la première capture, puis restent.

// L'appareil sait-il exécuter le lecteur ? (tous depuis 2021, et depuis iOS 16.4)
export const ready = typeof Worker === 'function' && typeof WebAssembly === 'object'
  && WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));

/* ---------- Le travailleur ---------- */

let worker = null;
let last = 0;
let rest = 0;
let loading = () => {};
const asked = new Map(); // numéro -> [réussi, raté]

// Il garde les modèles en mémoire : on ne le laisse pas en place quand il ne sert plus
function stop(why) {
  clearTimeout(rest);
  worker?.terminate();
  worker = null;
  for (const [, no] of asked.values()) no(new Error(why));
  asked.clear();
}

function hire() {
  worker = new Worker(new URL('./reader-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.load) { loading(...data.load); return; }
    const [ok, no] = asked.get(data.id) || [];
    asked.delete(data.id);
    if (!asked.size) rest = setTimeout(stop, 60000);
    if (data.error) { no?.(new Error(data.error)); stop(data.error); } else ok?.(data.got); // une panne de mémoire le laisse inutilisable
  };
  worker.onerror = (e) => { e.preventDefault(); stop(e.message || 'lecteur en panne'); };
}

function ask(job, data, moved = []) {
  clearTimeout(rest);
  if (!worker) hire();
  last += 1;
  return new Promise((ok, no) => { asked.set(last, [ok, no]); worker.postMessage({ id: last, job, ...data }, moved); });
}

// fn(reçu, total), en octets, pendant que les fichiers du lecteur se téléchargent
export const onLoad = (fn) => { loading = fn; };

/* ---------- L'image ---------- */

const MOST = 3200; // grand côté au-delà duquel l'image est réduite
const VIEW = 1600; // largeur de l'aperçu, où les nombres, les portraits et les symboles sont comparés

async function open(file) {
  let from;
  try { from = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
    from = new Image();
    from.src = URL.createObjectURL(file);
    try { await from.decode(); } finally { URL.revokeObjectURL(from.src); }
  }
  const [w, h] = [from.naturalWidth || from.width, from.naturalHeight || from.height];
  const at = (k) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(from, 0, 0, c.width, c.height);
    return g;
  };
  return { w, h, at };
}

const pixels = (g, x = 0, y = 0, w = g.canvas.width, h = g.canvas.height) => { const { data, width, height } = g.getImageData(x, y, w, h); return { data, width, height }; };

// Quand la capture a été prise : d'après son nom, sinon ce que l'appareil a noté dans l'image, sinon la date du fichier
async function taken(file) {
  const valid = (m) => { const t = m && new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime(); return t > Date.UTC(2020) && t < Date.now() + 864e5 ? t : 0; };
  const name = valid(file.name.match(/(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)(?:[-_ .T]|à|at)*(\d\d)[-_.:hH]?(\d\d)(?:[-_.:mM]?(\d\d))?/));
  if (name) return name;
  const head = new TextDecoder('latin1').decode(await file.slice(0, 2e5).arrayBuffer());
  const inside = /Exif\0\0|eXIf|CreateDate/.test(head) ? [...head.matchAll(/(20\d\d)[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d):(\d\d)/g)].map(valid).filter(Boolean) : [];
  return inside.length ? Math.min(...inside) : file.lastModified || Date.now();
}

/* ---------- Lire ---------- */

const PLAIN = '[ -~À-ž’…·]'; // les écritures d'ailleurs sont pour readNames : ici, elles prendraient la place d'un chiffre

// Tous les mots de l'image, avec leur place : { file, width, height, words: [{ t, x, y, w, h, c, m }], preview, at }
// file : une copie, à donner à readNames. Un téléphone peut refuser de rouvrir une image de sa galerie.
export async function readImage(from) {
  const file = new File([await from.arrayBuffer()], from.name, { type: from.type, lastModified: from.lastModified });
  const { w, h, at } = await open(file);
  const img = pixels(at(Math.min(1, MOST / Math.max(w, h))));
  const { width, height } = img;
  const { words } = await ask('page', { img, side: VIEW, find: 'lignes-tiny', read: 'texte-tiny', filter: PLAIN }, [img.data.buffer]);
  return { file, width, height, words, preview: at(Math.min(1, VIEW / w)).canvas.toDataURL('image/jpeg', 0.92), at: await taken(file) };
}

// Relit de près ces endroits de l'image : [[x, y, largeur, hauteur]…], en parts de l'image. scripts : lecteurs à essayer.
// Rend { lecteur: [ pour chaque endroit, [[signe, début, fin, confiance]…] ] }, début et fin en parts de sa largeur.
export async function readNames(file, boxes, scripts) {
  const { w, h, at } = await open(file);
  const g = at(Math.min(1, MOST / Math.max(w, h)));
  const { width: W, height: H } = g.canvas;
  const job = { parts: boxes.map(([x, y, a, b]) => pixels(g, Math.round(x * W), Math.round(y * H), Math.max(2, Math.round(a * W)), Math.max(2, Math.round(b * H)))), scripts };
  // Connexion coupée un instant, mémoire pleine : le travailleur s'est arrêté, un neuf qui ne charge que ce lecteur y arrive souvent
  return ask('names', job).catch((e) => { console.warn('le lecteur recommence', e); return ask('names', job); });
}
