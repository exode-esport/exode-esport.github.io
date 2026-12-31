// Rang classé d'un joueur, relevé sur WRstats par l'app Android 1.x (WRstats refuse les demandes d'un site), et lien vers sa page publique.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { canEditPerson, isMe } from '../core/store.js';
import * as f from '../core/format.js';
import * as web from '../core/web.js';
import { card, btn, tag } from '../ui/kit.js';
import { linkSheet, personSheet } from './person-edit.js';

const TIERS = {
  iron: 'Fer', bronze: 'Bronze', silver: 'Argent', gold: 'Or', platinum: 'Platine', emerald: 'Émeraude', diamond: 'Diamant',
  master: 'Maître', grandmaster: 'Grand Maître', challenger: 'Challenger', sovereign: 'Monarque',
};
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
const rankName = (r) => (r ? [TIERS[r.tier] || r.name, ROMAN[r.division]].filter(Boolean).join(' ') : '');

/* ---------- Sur la fiche du joueur ---------- */

export function soloCard(p, solo, url) {
  if (solo?.rank) {
    const r = solo.rank;
    const past = (solo.hist || []).slice(0, -1).reverse().slice(0, 4);
    return card({ class: 'stack' },
      h('div.spread', h('div', h('small', 'Classé en solo'), h('div', h('strong.cond', { style: { fontSize: '25px' } }, rankName(r))),
        h('small', [r.marks != null && f.plural(r.marks, 'marque'), r.points != null && `${f.int(r.points)} points`, r.max && `meilleur rang : ${rankName(r.max)}`].filter(Boolean).join(' · '))),
      url && btn('WRstats', { small: true, icon: 'external', onclick: () => web.openUrl(url) })),
      past.length > 0 && h('div.inline', { style: { gap: '6px' } }, h('small', 'Avant :'), past.map((x) => tag(`${x.n}${x.m != null ? `, ${f.plural(x.m, 'marque')}` : ''} (${f.tiny(x.t)})`))),
      h('small', `Source : WRstats, mis à jour ${f.since(solo.at)}`));
  }
  if (url) {
    return h('button.row.card', { style: { padding: '10px 14px' }, onclick: () => web.openUrl(url) }, h('span', { style: { color: 'var(--red-2)' } }, icon('stats')),
      h('span.row-t', h('b', 'Stats classées sur WRstats'), h('small', 'Ouvre la page publique du joueur')), h('span.row-e', icon('external', 18)));
  }
  if (!canEditPerson(p)) return null;
  const mine = isMe(p.id); // le lien de profil a déjà son bouton en haut de ma fiche
  return h('div.notice', icon('link', 20), h('div.stack', { style: { gap: '9px' } },
    h('p', mine ? 'Ajoute ton Riot ID pour ouvrir tes stats classées sur WRstats.' : 'Ajoute le Riot ID et le lien de profil pour ouvrir ce compte dans Wild Rift et sur WRstats.'),
    h('div.btns', btn(mine ? 'Ajouter mon Riot ID' : 'Ajouter le Riot ID', { small: true, onclick: () => personSheet(p) }), !mine && !p.wrLink && btn('Lier le profil', { small: true, onclick: () => linkSheet(p) }))));
}
