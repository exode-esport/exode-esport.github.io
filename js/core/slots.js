// Soirs libres : chacun coche les siens, l'app cherche quand l'équipe est au complet.
import { state, get, list, players, staff } from './store.js';
import { backend } from './backend.js';
import { pref } from './kv.js';
import { startOfDay, toDateInput, fromInputs } from './format.js';

const HOUR = 36e5;
const NIGHT = 5 * HOUR; // jusqu'à 5 h du matin, c'est encore la soirée d'avant
const KEEP = 14 * 864e5;
export const FULL = 5; // joueurs dans une partie
export const WEEKS = 3;
export const SHORT = HOUR; // en dessous d'une heure ensemble, ce n'est pas un créneau

export const evening = (at) => startOfDay(at - NIGHT);
export const addDays = (day, n) => { const d = new Date(day); d.setDate(d.getDate() + n); return d.getTime(); };

// « 21:00 » et « 00:30 » un soir donné -> [début, fin], ou null si ces heures ne vont pas ensemble
export function range(day, from, to) {
  const at = (n, hour) => fromInputs(toDateInput(addDays(day, n)), hour);
  const late = at(0, from) - day < NIGHT;
  const a = at(late ? 1 : 0, from);
  const b = at(0, to) > a ? at(0, to) : at(1, to);
  return b - a >= SHORT && b - a <= 14 * HOUR ? [a, b] : null;
}

export const usual = () => pref.get('freeHours', ['21:00', '23:30']);
export const setUsual = (hours) => pref.set('freeHours', hours);

/* ---------- Une personne ---------- */

export const freeOf = (id) => Object.values(get('slots', id)?.days || {}).map(([from, to]) => ({ id, from, to, day: evening(from) }));
export const nextFree = (id, now = Date.now()) => freeOf(id).filter((x) => x.to > now);
// A répondu cette semaine, même pour dire qu'aucun soir ne va
export const answered = (id, now = Date.now()) => nextFree(id, now).length > 0 || get('slots', id)?.updatedAt > now - 7 * 864e5;

// changes : [[soir, [début, fin] ou null]]
export function setFree(id, changes, now = Date.now()) {
  const touched = new Set(changes.map(([day]) => day));
  const kept = freeOf(id).filter((x) => x.to > now - KEEP && !touched.has(x.day)).map((x) => [x.day, [x.from, x.to]]);
  backend().saveSlots(id, Object.fromEntries([...kept, ...changes.filter(([, v]) => v)].map(([day, v]) => [toDateInput(day), v])));
}

/* ---------- L'équipe ---------- */

export const crew = (teamId) => players(teamId).filter((p) => p.status !== 'inactive');

// La plus longue plage pendant laquelle au moins « need » personnes sont libres du début à la fin
export function together(free, need) {
  let best = null;
  for (const from of new Set(free.map((x) => x.from))) {
    for (const to of new Set(free.map((x) => x.to))) {
      if (to - from < SHORT) continue;
      const ids = free.filter((x) => x.from <= from && x.to >= to).map((x) => x.id);
      if (ids.length < need) continue;
      const gain = best ? (to - from) - (best.to - best.from) || ids.length - best.ids.length || best.from - from : 1;
      if (gain > 0) best = { from, to, ids };
    }
  }
  return best;
}

// Soirs à venir où quelqu'un est libre : [{ day, from, to, ids, staff }], ids = joueurs libres ensemble de from à to
export function evenings(teamId, now = Date.now()) {
  const soon = Math.ceil(now / 9e5) * 9e5; // ce soir : à partir du prochain quart d'heure
  const free = (people) => people.flatMap((p) => freeOf(p.id)).map((x) => ({ ...x, from: Math.max(x.from, soon) })).filter((x) => x.to - x.from >= SHORT);
  const squad = crew(teamId);
  const all = free(squad);
  const others = free(staff(teamId).filter((p) => !squad.includes(p) && p.status !== 'inactive'));
  return [...new Set(all.map((x) => x.day))].sort((a, b) => a - b).map((day) => {
    const here = all.filter((x) => x.day === day);
    let best = null;
    for (let n = Math.min(FULL, here.length); n && !best; n -= 1) best = together(here, n);
    return { day, ...best, staff: others.filter((x) => x.from <= best.from && x.to >= best.to).map((x) => x.id) };
  });
}

export const planned = (teamId, day) => list('events', (e) => (!e.teamId || e.teamId === teamId) && evening(e.at) === day).sort((a, b) => a.at - b.at);
// Soirs où l'équipe est au complet et où rien n'est encore prévu
export const openings = (teamId) => evenings(teamId).filter((x) => x.ids.length >= FULL && !planned(teamId, x.day).length);
export const used = (teamId) => !state.refused.slots && crew(teamId).some((p) => answered(p.id));
