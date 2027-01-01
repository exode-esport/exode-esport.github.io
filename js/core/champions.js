// Les champions de Wild Rift. La liste de base est dans le site ; data/jeu.json, refait chaque jour (voir game-data.js), y ajoute
// les nouveaux, met de côté ceux qui partent et donne à chacun sa tête, ses voies et ce qu'il fait.
import { CHAMPIONS } from '../data/champions.js';
import { fold } from './format.js';

let base = CHAMPIONS.map(([id, name, dd, tags]) => ({ id, name, dd, tags }));
let added = [];
let sheet = null; // planche des têtes : { url, per, n } (têtes par ligne, nombre de lignes connues)
let all = base;
let byId = new Map(base.map((c) => [c.id, c]));

export const CHAMP_TAGS = [
  { id: 'C', label: 'Combattant' }, { id: 'K', label: 'Tank' }, { id: 'M', label: 'Mage' },
  { id: 'A', label: 'Assassin' }, { id: 'T', label: 'Tireur' }, { id: 'S', label: 'Support' },
];

function build() {
  const names = new Map(base.map((c) => [fold(c.name), c]));
  const known = new Set(base.map((c) => c.id));
  const extra = added.filter((c) => !known.has(c.id) && !names.has(fold(c.name)));
  all = [...base.filter((c) => !c.gone), ...extra].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  byId = new Map([...base, ...extra].map((c) => [c.id, c]));
  for (const c of added) if (!byId.has(c.id)) byId.set(c.id, names.get(fold(c.name))); // ajouté à la main avant que le jeu le donne : c'est le même
}

// Champions ajoutés par l'admin sans attendre la mise à jour : [{ id, name }]
export function setExtraChampions(list) {
  added = (list || []).filter((c) => c?.id && c.name).map((c) => ({ id: c.id, name: c.name, dd: c.dd || '', tags: c.tags || '', extra: true }));
  build();
}

// Ce que dit data/jeu.json. Un champion retiré du jeu (gone) ne se choisit plus, mais garde son nom et sa tête dans les vieux matchs.
export function setChampions(list, heads) {
  const tags = (c) => [...new Set([c.t || '', c.l?.includes('support') ? 'S' : ''])].join('');
  const fresh = list.map((c) => ({ id: c.i, name: c.n, dd: c.dd || '', tags: tags(c), gone: !!c.parti, lanes: c.l || [], head: c.x ?? null, is: c.f ? c : null }));
  const here = new Set(fresh.map((c) => c.id));
  base = [...fresh, ...base.filter((c) => !here.has(c.id))];
  sheet = heads;
  build();
}

export const champ = (id) => byId.get(id) || null;
export const champName = (id) => byId.get(id)?.name || (id ? id : '–');
export const champions = () => all;
export const headSheet = () => sheet;
// Place de sa tête sur la planche, pour un carré de « size » pixels ; null tant qu'on ne l'a pas
export const headOf = (id, size) => { const x = byId.get(id)?.head; return sheet && x != null ? cell(sheet, x, size) : null; };
export const cell = ({ url, per }, x, size) => ({ backgroundImage: `url("${url}")`, backgroundSize: `${per * size}px auto`, backgroundPosition: `${-(x % per) * size}px ${-Math.floor(x / per) * size}px` });

export function searchChampions(q, tag = '') {
  const f = fold(q);
  const list = tag ? all.filter((c) => c.tags.includes(tag)) : all;
  if (!f) return list;
  const starts = [];
  const contains = [];
  for (const c of list) {
    const n = fold(c.name);
    if (n.startsWith(f)) starts.push(c);
    else if (n.includes(f)) contains.push(c);
  }
  return [...starts, ...contains];
}

// Nom lu ailleurs (WRstats, capture…) -> champion connu
export function matchChampion(name) {
  const f = fold(name);
  if (!f) return null;
  return [...byId.values()].find((c) => fold(c.id) === f || fold(c.name) === f || fold(c.dd) === f) || null;
}
