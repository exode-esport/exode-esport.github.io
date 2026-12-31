// Règles de la base : quand le site a besoin de nouvelles règles, l'admin les publie dans Firebase.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, isAdmin } from '../core/store.js';
import { row, empty } from '../ui/kit.js';
import { link } from '../app.js';
import { rulesNeeded } from './common.js';

// Ce que la base ne connaît pas encore
const unknown = () => [state.refused.chat && 'la discussion', state.refused.slots && 'les soirs libres', state.refused.coachOf && 'les joueurs qui coachent une autre équipe', state.refused.visit && 'la page visiteurs'].filter(Boolean);
const listed = (l) => l.join(', ').replace(/, ([^,]+)$/, ' et $1');
export function Rules() {
  const missing = unknown();
  return { title: 'Règles de la base', body: missing.length ? rulesNeeded('lock', listed(missing)) : empty('check', 'Tout est à jour', 'Ta base connaît déjà tout ce que fait le site.') };
}
export function rulesCard() {
  const missing = unknown();
  if (!missing.length || !isAdmin() || state.preview) return null;
  return h('div.rows', row({
    lead: h('span', { style: { color: 'var(--red-2)' } }, icon('warn')), title: 'Il reste les règles à publier', sub: `Il manque ${listed(missing)}`, cls: 'tall',
    href: link('admin/regles'), end: icon('right', 18),
  }));
}
