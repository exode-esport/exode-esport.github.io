// Base des adversaires. Elle se remplit toute seule avec les matchs enregistrés ;
// les fiches (note, Riot ID, champions connus…) écrites par le staff viennent s'y ajouter.
import { nameKey, look } from './format.js';
import { foeRows } from './stats.js';
import { likeness } from './ocr-words.js';

// Caractères que la lecture d'une capture confond : « Drex l » et « DREX1 » sont le même joueur
const LOOK = { o: '0', i: '1', l: '1', s: '5', b: '8', z: '2', g: '6' };
const seen = (t) => look(t) || nameKey(t);
export const rivalKey = (name) => seen(String(name || '').split('#')[0]).replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/[oilsbzg]/g, (c) => LOOK[c]);
// Les clés enregistrées avant gardent les lettres décorées (« vλ1λr »)
const has = (r, key) => r.keys.has(key) || r.keys.has(rivalKey(key));

// Élément le plus fréquent ; à égalité, le plus récent (les parties sont rangées de l'ancienne à la récente)
function usual(list) {
  const n = new Map();
  let best = null;
  for (const x of list) {
    if (!x) continue;
    n.set(x, (n.get(x) || 0) + 1);
    if (!best || n.get(x) >= n.get(best)) best = x;
  }
  return best;
}

// Un élément par adversaire : { key, keys, name, spellings, rows, teams, team, lane, last, card }
// rows : ses parties, vues de son côté (« win » = il a gagné) ; celles jouées contre nous ont « vs ».
// matches : nos matchs ; seen : les matchs observés entre d'autres équipes
export function rivalIndex(matches, cards = [], seen = []) {
  // Pseudos réunis à la main : ils mènent tous à la même fiche
  const owner = new Map();
  for (const c of cards) for (const k of c.also || []) if (k !== c.id) owner.set(k, c.id);
  const ids = new Set(cards.map((c) => c.id));
  for (const c of cards) for (const k of [c.id, ...(c.also || [])].map(rivalKey)) if (!ids.has(k) && !owner.has(k)) owner.set(k, c.id);
  const main = (key) => {
    let k = key;
    for (let i = 0; i < 5 && owner.has(k); i += 1) k = owner.get(k);
    return k;
  };
  const map = new Map();
  const at = (key) => {
    const k = main(key);
    if (!map.has(k)) map.set(k, { key: k, keys: new Set([k]), rows: [], card: null });
    map.get(k).keys.add(key);
    return map.get(k);
  };
  for (const r of foeRows(matches, seen)) {
    const key = rivalKey(r.p.name);
    if (key) at(key).rows.push(r);
  }
  for (const c of cards) {
    const x = at(c.id);
    if (x.key === c.id) x.card = c;
  }
  return [...map.values()].map((x) => {
    const names = x.rows.map((r) => r.p.name.trim());
    const teams = [...new Set(x.rows.map((r) => r.team).filter(Boolean).reverse())];
    const last = x.rows.length ? x.rows[x.rows.length - 1].m.at || 0 : 0;
    const name = x.card?.name || usual(names) || '?';
    return {
      ...x, name, last, teams,
      spellings: [...new Set(names)].filter((n) => n !== name),
      // L'équipe écrite sur la fiche vaut jusqu'au prochain match, où on voit pour qui il joue
      team: (x.card?.team && (x.card.updatedAt || 0) >= last ? x.card.team : teams[0]) || x.card?.team || '',
      lane: x.card?.lane || usual(x.rows.map((r) => r.p.lane)),
    };
  });
}

export const findRival = (index, name) => { const k = rivalKey(name); return (k && index.find((x) => x.keys.has(k))) || null; };

// Pseudo long coupé par le jeu (« Dancer Of Bla… »), pas au même endroit sur téléphone et sur tablette :
// c'est l'adversaire déjà connu dont le pseudo commence pareil
export function fullName(index, name) {
  const k = rivalKey(name);
  if (k.length < 6) return name;
  return index.find((x) => [...x.keys].some((y) => y.length >= 6 && (y.startsWith(k) || k.startsWith(y))))?.name || name;
}

// Champions à proposer pour ce joueur : ceux qu'il a joués, puis ceux notés sur sa fiche
export function rivalChampions(r) {
  if (!r) return [];
  const n = new Map();
  for (const { p } of r.rows) if (p.champ) n.set(p.champ, (n.get(p.champ) || 0) + 1);
  return [...new Set([...[...n].sort((a, b) => b[1] - a[1]).map(([id]) => id), ...(r.card?.champs || [])])];
}

export function searchRivals(index, text) {
  const q = seen(String(text || '').split('#')[0]);
  const key = rivalKey(text);
  if (!q) return index;
  const rank = (r) => {
    const names = [r.name, ...r.spellings].map(seen);
    if (names.includes(q)) return 0;
    if (names.some((n) => n.startsWith(q))) return 1;
    if (names.some((n) => n.includes(q)) || [...r.keys].some((k) => k.includes(key))) return 2;
    return [r.team, ...r.teams].some((t) => seen(t).includes(q)) ? 3 : 9;
  };
  return index.map((r) => ({ r, k: rank(r) })).filter((x) => x.k < 9).sort((a, b) => a.k - b.k || b.r.rows.length - a.r.rows.length).map((x) => x.r);
}

/* ---------- À qui est ce pseudo ? ---------- */

// Largeur d'un pseudo à l'écran, à peu près. Le jeu ne coupe que ceux qui dépassent sa colonne : « VALAR MOR… » en fait presque 6, « Training » moins de 4.
const width = (t) => [...String(t || '')].reduce((n, c) => n + (/[\s.'|iljI]/.test(c) ? 0.25 : /[frt]/.test(c) ? 0.35 : /[MWmw]/.test(c) ? 0.9 : /[\u2e80-\uffff]/.test(c) ? 1 : /\p{Lu}/u.test(c) ? 0.64 : 0.55), 0);

// Donne la fiche de quelqu'un du club d'après un pseudo vu en jeu : c'est le sien, ou le seul qui commence ainsi quand le jeu l'a coupé
export function whoIs(people) {
  const owners = new Map();
  for (const p of people) for (const k of namesOf(p).map(rivalKey)) if (k && (!owners.has(k) || owners.get(k).status === 'inactive')) owners.set(k, p);
  const find = (name) => {
    const k = rivalKey(name);
    if (!k || owners.has(k) || width(name) < 4.8) return owners.get(k);
    const near = new Set([...owners].filter(([x]) => x.startsWith(k)).map(([, p]) => p));
    return near.size === 1 ? [...near][0] : undefined;
  };
  const known = new Map();
  return (name) => {
    if (!known.has(name)) known.set(name, find(name));
    return known.get(name);
  };
}

// D'un pseudo écrit en coréen, en japonais, en thaï…, la lecture rapide ne tire que des bouts (« 10|M ») : rien qui ressemble à un mot, et un signe au milieu.
// « MN0 » ou « T1 » sont de vrais pseudos.
const AWAY = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Arabic}]{2}/u;
export const scrap = (name) => !!name && !/\p{L}{3}/u.test(name) && (/[^\p{L}\p{N}\s]/u.test(name) || !/\p{L}/u.test(name));

// Le joueur caché derrière : celui de l'équipe qui tient cette voie, s'il a justement un pseudo pareil et n'est pas ailleurs dans la partie
export function hidden(name, lane, people, taken = []) {
  if (!lane || !scrap(name)) return null;
  const all = people.filter((p) => p.lane === lane && !taken.includes(p.id) && namesOf(p).some((n) => AWAY.test(n) && !/\p{Script=Latin}{3}/u.test(n)));
  const here = all.filter((p) => p.status !== 'inactive');
  return all.length === 1 ? all[0] : here.length === 1 ? here[0] : null;
}

/* ---------- Un adversaire entré au club ---------- */

export const namesOf = (p) => [String(p.riotId || '').split('#')[0], p.name, ...(p.names || [])].map((n) => String(n || '').trim()).filter(Boolean);
const refused = (p, r) => (p.profile?.not || []).some((k) => has(r, k));

// Quelqu'un du club qu'on a croisé en face : la fiche qu'on tenait sur lui, retrouvée par son Riot ID ou ses pseudos.
// people.profile garde les corrections faites à la main : { foe : la bonne fiche, not : [celles qui sont à quelqu'un d'autre] }
// whose : à qui est un pseudo, dans tout le club (whoIs)
export function foeOf(p, index, whose = whoIs([p])) {
  if (p.profile?.foe) return index.find((r) => has(r, p.profile.foe)) || null;
  const his = (name) => { const x = whose(name); return !!x && x.id === p.id; };
  return index.filter((r) => [...r.keys, r.name, ...r.spellings].some(his) && !refused(p, r)).sort((a, b) => b.rows.length - a.rows.length)[0] || null;
}

// Clé de l'adversaire -> membre du club
export function clubMates(index, people) {
  const out = new Map();
  const whose = whoIs(people);
  for (const p of people) {
    const key = foeOf(p, index, whose)?.key;
    if (key && (!out.has(key) || out.get(key).status === 'inactive')) out.set(key, p);
  }
  return out;
}

// Pseudo très proche, une lettre mal lue ou un nom coupé : c'est à la personne de le dire. mates : ceux qui sont déjà à quelqu'un
export function maybeFoe(p, index, mates) {
  const mine = namesOf(p);
  const near = (r) => Math.max(...[r.name, ...r.spellings].flatMap((a) => mine.map((b) => likeness(a, b))));
  return index.filter((r) => r.rows.length && !mates.has(r.key) && !refused(p, r)).map((r) => ({ r, s: near(r) })).filter((x) => x.s >= 0.8).sort((a, b) => b.s - a.s)[0]?.r || null;
}

// Pseudos très proches : sans doute une lettre mal lue ou un nom coupé
export const lookalikes = (index, r) => index.filter((x) => x !== r && likeness(x.name, r.name) >= 0.8).slice(0, 3);
