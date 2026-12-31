// Outils communs à la lecture des captures : ranger des mots d'après leur place sur l'image. Un mot : { t, x, y, w, h, cx, cy }.
import { fold, look } from './format.js';

const WINS = ['victoire', 'victory', 'victoria', 'vittoria', 'vitoria', 'sieg', 'zafer', 'zwyciestwo', 'победа'];
const LOSSES = ['defaite', 'defeat', 'derrota', 'sconfitta', 'niederlage', 'verloren', 'yenilgi', 'bozgun', 'porazka', 'поражение'];

export const LINES = 5;
export const num = (t) => Number(t.replace(/\D/g, ''));
export const median = (list) => { const s = [...list].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

// Regroupe ce qui est à peu près à la même place
export function groups(list, at, gap) {
  const out = [];
  for (const w of [...list].sort((a, b) => a[at] - b[at])) {
    const g = out[out.length - 1];
    if (g && w[at] - g.at <= gap) { g.items.push(w); g.at = median(g.items.map((x) => x[at])); } else out.push({ at: w[at], items: [w] });
  }
  return out;
}

// Mots voisins -> texte. L'espace n'est mis que s'il se voit sur l'image.
export const join = (list) => [...list].sort((a, b) => a.x - b.x).reduce((s, w, i, all) => {
  const before = all[i - 1];
  return s + (before && w.x - before.x - before.w > 0.22 * Math.max(w.h, before.h) ? ' ' : '') + w.t;
}, '').trim();
export const DOTS = /\s*(\.+|…)$/; // pseudo trop long, coupé par le jeu

// Durée de la partie, écrite après le mode de jeu (« Wild Rift·18:20 »). L'heure du téléphone, tout en haut, lui ressemble.
function duration(above, height) {
  const found = above.map((w) => ({ w, m: w.t.match(/^(.*?)(\d{1,2}):(\d{2})$/) })).filter(({ m }) => m && +m[3] < 60 && +m[2] >= 3 && +m[2] < 75)
    .map(({ w, m }) => ({ w, s: +m[2] * 60 + +m[3], mode: m[1] !== '' || above.some((v) => /\p{L}{2}/u.test(v.t) && Math.abs(v.cy - w.cy) < 0.6 * w.h && w.x >= v.x + v.w && w.x - v.x - v.w < 1.2 * w.h) }))
    .filter((c) => c.mode || c.w.cy > 0.045 * height);
  return found.sort((a, b) => b.mode - a.mode || b.w.cy - a.w.cy)[0]?.s ?? null;
}

// Au-dessus du tableau. digits : hauteur des petits nombres. win : l'équipe de gauche a-t-elle gagné ? title : place du grand titre,
// guess : ce qu'il ressemble à dire quand il est mal lu (« VIC7 RL »).
export function header(words, top, height, digits) {
  const above = words.filter((w) => w.cy < top);
  const text = fold(groups(above, 'cy', 12).map((g) => join(g.items)).join(' '));
  const said = (list) => list.some((x) => text.includes(x));
  const big = above.filter((w) => w.h > 1.35 * digits);
  const title = big.length ? { y: median(big.map((w) => w.cy)), h: median(big.map((w) => w.h)) } : null;
  const word = fold(big.filter((w) => !/^\d+$/.test(w.t)).sort((a, b) => a.x - b.x).map((w) => w.t).join('')).replace(/[^\p{L}\d]/gu, '');
  const [good, bad] = [WINS, LOSSES].map((l) => Math.max(...l.map((x) => likeness(word, x))));
  return { win: said(WINS) ? true : said(LOSSES) ? false : null, guess: Math.max(good, bad) >= 0.45 && Math.abs(good - bad) >= 0.2 ? good > bad : null, title, dur: duration(above, height), above };
}

/* ---------- Pseudos ---------- */

function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

// Même pseudo lu plusieurs fois (deux lectures du tableau, une par page de stats) : les lettres les plus fréquentes l'emportent. Pour les
// accents et les espaces, c'est la version la plus complète, si elle a été vue au moins une fois sur quatre : la lecture en oublie bien
// plus souvent qu'elle n'en invente.
export function agreed(names) {
  const votes = new Map();
  for (const n of names) if (n) votes.set(fold(n), [...(votes.get(fold(n)) || []), n]);
  const best = [...votes.values()].sort((a, b) => b.length - a.length)[0];
  if (!best) return '';
  const count = (n) => best.filter((x) => x === n).length;
  return [...new Set(best)].filter((n) => count(n) >= best.length / 4).sort((a, b) => b.normalize('NFD').length - a.normalize('NFD').length || count(b) - count(a))[0] || best[0];
}

// Ressemblance entre deux pseudos, de 0 à 1 ; tolère les fautes de lecture et les noms coupés
const shape = (t) => look(t).replace(/0/g, 'o'); // zéro ou O : la lecture ne sait pas, « MN0 » devient « MNO »
export function likeness(a, b) {
  const x = shape(a);
  const y = shape(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const short = Math.min(x.length, y.length);
  if (short >= 4 && (x.startsWith(y) || y.startsWith(x))) return 0.92;
  return 1 - distance(x, y) / Math.max(x.length, y.length);
}
