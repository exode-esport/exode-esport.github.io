// Quelqu'un entre au club : on lui rend ce qu'on savait déjà de lui, ses parties avec nous d'avant sa fiche et celles où il était adversaire.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, patch, list, matches, person, myPerson, canEditPerson } from '../core/store.js';
import { save } from '../core/backend.js';
import { pref } from '../core/kv.js';
import { foeOf, maybeFoe, clubMates, rivalKey, rivalChampions } from '../core/rivals.js';
import { gamesOf, rowsOf, measure, gradeSummary, isNum } from '../core/stats.js';
import * as f from '../core/format.js';
import { section, btn, iconBtn, tile, avatar, champIcon, pickFrom, toast } from '../ui/kit.js';
import { link } from '../app.js';
import { everyone, gameRows } from './rivals.js';
import { sideNames } from './common.js';
import { openMe } from './me.js';

const club = () => state.club?.name || 'EXODE';
const total = (rows) => f.plural(rows.length, 'partie');

/* ---------- Relier, séparer ---------- */

// foe : la fiche d'adversaire choisie à la main ; not : celles qui sont à quelqu'un d'autre (voir foeOf)
const relate = (p, profile) => save('people', { id: p.id, profile });
const isFoe = (p, r) => relate(p, { foe: r.key, not: (p.profile?.not || []).filter((k) => !r.keys.has(k)) });
const notFoe = (p, r) => relate(p, { foe: '', not: [...new Set([...(p.profile?.not || []), r.key])] });

function part(p, r) {
  const before = p.profile || { foe: '', not: [] };
  notFoe(p, r);
  toast(`${p.name} n’est plus relié à l’adversaire ${r.name}`, { action: { label: 'Annuler', run: () => relate(p, before) } });
}

// Dans le menu d'une fiche
export function pastAction(p) {
  const index = everyone();
  const r = foeOf(p, index);
  if (r) return { icon: 'transfer', label: `Séparer de l’adversaire ${r.name}`, run: () => part(p, r) };
  return index.length > 0 && { icon: 'eye', label: 'Relier à un adversaire connu', run: async () => {
    const key = await pickFrom({
      title: `${p.name} jouait sous…`, search: true,
      items: [...index].sort((a, b) => b.last - a.last).map((x) => ({ id: x.key, label: x.name, sub: [x.team, total(x.rows)].filter(Boolean).join(' · '), lead: avatar(x, 36) })),
    });
    const x = index.find((y) => y.key === key);
    if (!x) return;
    isFoe(p, x);
    toast(`${p.name} est relié à l’adversaire ${x.name}`, { kind: 'good' });
  } };
}

/* ---------- Sur sa fiche ---------- */

// mine : c'est l'onglet « Moi », on s'adresse à la personne
export function pastSection(p, mine) {
  const r = foeOf(p, everyone());
  if (!r?.rows.length) return null;
  const v = (k) => measure(r.rows, k, state.settings).v;
  const wins = r.rows.filter((x) => x.g.win).length;
  const grades = gradeSummary(r.rows);
  const champs = rivalChampions(r).slice(0, 8);
  const other = rivalKey(r.name) === rivalKey(p.name) ? '' : `, sous le pseudo ${r.name}`;
  return section('Comme adversaire', h('a', { href: link(`adversaire/${r.key}`) }, 'Tout voir'),
    h('div.tiles',
      tile('KDA', f.dec(v('kda'), 2), { sub: `${f.dec(v('k'))} / ${f.dec(v('d'))} / ${f.dec(v('a'))}` }),
      tile('Victoires', f.pct(v('wr')), { sub: `${wins} V – ${r.rows.length - wins} D` }),
      isNum(v('kp')) && tile('Participation', f.pct(v('kp')), { sub: 'aux kills' }),
      grades && tile('Note moyenne', grades.avg, { sub: f.plural(grades.n, 'note') })),
    champs.length > 0 && h('div.champs', champs.map((c) => champIcon(c, 40))),
    gameRows(r.rows.slice(-3), (x) => (x.vs ? [x.team || 'Équipe inconnue', club()] : sideNames(x.m)).join(' – '), true),
    h('p.muted', `${total(r.rows)} avec une autre équipe${other}, d’après les matchs enregistrés. ${r.rows.length > 1 ? 'Elles ne comptent' : 'Elle ne compte'} pas dans ${mine ? 'tes' : 'ses'} stats avec le club.`),
    canEditPerson(p) && h('div', btn(mine ? 'Ce n’est pas moi' : 'Ce n’est pas la même personne', { small: true, onclick: () => part(p, r) })));
}

/* ---------- Accueil, les deux premières semaines d'un compte ---------- */

const NEW = 14 * 864e5;
const done = () => { pref.set('found', state.member.personId); patch({}); };

export function foundCard() {
  const me = myPerson();
  const since = state.member?.joinedAt;
  if (!me || !since || state.preview || Date.now() - since > NEW || pref.get('found') === me.id) return null;
  const index = everyone();
  const before = (rows) => rows.filter((x) => (x.m.at || 0) < since);
  const r = foeOf(me, index);
  const maybe = !r && maybeFoe(me, index, clubMates(index, list('people')));
  if (maybe && before(maybe.rows).length) {
    return card('C’était toi ?', `« ${maybe.name} » a joué ${total(maybe.rows)} dans une équipe adverse. Ce pseudo ressemble beaucoup au tien.`,
      btn('Oui, c’est moi', { kind: 'red', onclick: () => { isFoe(me, maybe); toast('Ces parties sont sur ta fiche', { kind: 'good' }); } }),
      btn('Non', { onclick: () => notFoe(me, maybe) }));
  }
  const foe = before(r?.rows || []);
  const ours = before(rowsOf(gamesOf(matches()), me.id));
  if (!foe.length && !ours.length) return null;
  return card('On te connaît déjà !', `Retrouvé dans les matchs enregistrés : ${[ours.length && `${total(ours)} avec le club`, foe.length && `${total(foe)} avec une autre équipe`].filter(Boolean).join(', ')}.`,
    btn('Voir mes stats', { kind: 'red', onclick: () => { done(); openMe('stats'); } }),
    foe.length > 0 && btn('Ce n’est pas moi', { onclick: () => { if (!ours.length) done(); part(person(me.id), r); } }));
}

const card = (title, text, ...buttons) => h('div.card.stack',
  h('div.spread', { style: { alignItems: 'flex-start' } }, h('span', { style: { color: 'var(--red-2)' } }, icon('user')), h('div.grow', h('h3', title), h('p.muted', text)), iconBtn('x', 'Fermer', done)),
  h('div.btns', buttons));
