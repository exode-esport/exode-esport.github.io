import { CHAMPIONS, DD_VERSION } from '../data/champions.js';
import { fold } from './format.js';

const base = CHAMPIONS.map(([id, name, dd, tags]) => ({ id, name, dd, tags }));
let all = base;
let byId = new Map(base.map((c) => [c.id, c]));

export const CHAMP_TAGS = [
  { id: 'C', label: 'Combattant' }, { id: 'K', label: 'Tank' }, { id: 'M', label: 'Mage' },
  { id: 'A', label: 'Assassin' }, { id: 'T', label: 'Tireur' }, { id: 'S', label: 'Support' },
];

// Champions ajoutés par l'admin quand Riot en sort un nouveau : [{ id, name }]
export function setExtraChampions(list) {
  const extra = (list || []).filter((c) => c?.id && c.name && !base.some((b) => b.id === c.id))
    .map((c) => ({ id: c.id, name: c.name, dd: c.dd || '', tags: c.tags || '', extra: true }));
  all = [...base, ...extra].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  byId = new Map(all.map((c) => [c.id, c]));
}

export const champ = (id) => byId.get(id) || null;
export const champName = (id) => byId.get(id)?.name || (id ? id : '–');
export const champIconUrl = (c) => (c?.dd ? `https://ddragon.leagueoflegends.com/cdn/${DD_VERSION}/img/champion/${c.dd}.png` : null);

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
  return all.find((c) => fold(c.id) === f || fold(c.name) === f || fold(c.dd) === f) || null;
}
