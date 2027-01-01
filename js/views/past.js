// À qui sont les parties jouées sous un pseudo : avec nous avant d'avoir une fiche, ou en face comme adversaire.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, patch, list, matches, person, players, myPerson, canEditPerson, whose } from '../core/store.js';
import { save } from '../core/backend.js';
import { pref } from '../core/kv.js';
import { foeOf, maybeFoe, clubMates, rivalKey, rivalChampions, scrap } from '../core/rivals.js';
import { likeness } from '../core/ocr-words.js';
import { laneOf } from '../core/constants.js';
import { gamesOf, rowsOf, measure, gradeSummary, isNum } from '../core/stats.js';
import * as f from '../core/format.js';
import { section, btn, iconBtn, tile, avatar, champIcon, pickFrom, toast } from '../ui/kit.js';
import { link } from '../app.js';
import { everyone, gameRows } from './rivals.js';
import { sideNames } from './common.js';
import { openMe } from './me.js';

const club = () => state.club?.name || 'EXODE';
const total = (rows) => f.plural(rows.length, 'partie');

/* ---------- Avec nous ---------- */

// Pseudo en jeu, avec ses symboles, quand le club l'appelle autrement
export const inGame = (p) => { const n = String(p?.riotId || '').split('#')[0].trim(); return n && f.fold(n) !== f.fold(p.name) ? n : ''; };

// Gens du club à proposer, ceux de l'équipe d'abord
export function clubChoices(teamId, not = []) {
  const team = players(teamId || undefined);
  return [...team, ...players().filter((p) => !team.includes(p))].filter((p) => !not.includes(p.id))
    .map((p) => ({ id: p.id, label: p.name, sub: [laneOf(p.lane)?.label, inGame(p)].filter(Boolean).join(' · '), lead: avatar(p, 36) }));
}

// Ce pseudo vu en jeu est à cette personne. S'il est déjà le nom ou le Riot ID de quelqu'un d'autre, ce n'était qu'un compte prêté.
export function giveName(pid, name) {
  const p = person(pid);
  const owner = name && whose(name);
  const own = (x) => (x.names || []).filter((n) => rivalKey(n) === rivalKey(name));
  if (!p || !canEditPerson(p) || owner?.id === pid || (owner && !own(owner).length) || f.nameKey(name).length < 3 || scrap(name) || f.fold(name) === 'invite') return;
  for (const x of players()) if (x.id !== pid && own(x).length && canEditPerson(x)) save('people', { id: x.id, names: x.names.filter((n) => !own(x).includes(n)) });
  save('people', { id: pid, names: [...(p.names || []), name].slice(-4) });
}

// Un joueur de chez nous que le site n'a pas reconnu : on dit qui c'est, pour tout le match
export async function identify(m, at, row) {
  const pid = await pickFrom({ title: row.name ? `Qui est ${row.name} ?` : 'Qui jouait ici ?', search: true, items: clubChoices(m.teamId, m.games[at].p.map((x) => x.pid)) });
  if (!pid) return;
  let n = 0;
  // Dans les autres parties, c'est encore lui si la même voie n'a pas été reconnue non plus : pseudo proche, ou illisible
  const his = (x, g, i) => (i === at ? x === row : !x.pid && x.lane === row.lane && !g.p.some((y) => y.pid === pid) && (!x.name || !row.name || likeness(x.name, row.name) >= 0.6));
  const games = m.games.map((g, i) => ({ ...g, p: (g.p || []).map((x) => {
    if (!his(x, g, i)) return x;
    n += 1;
    const { guest, ...rest } = x;
    return { ...rest, pid };
  }) }));
  save('matches', { id: m.id, games });
  giveName(pid, row.name);
  toast(`C’est noté : ${person(pid).name}${n > 1 ? `, dans ${n} parties` : ''}`, { kind: 'good' });
}

/* ---------- En face : relier, séparer ---------- */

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
  const r = foeOf(p, index, whose);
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

// Dans le menu d'un adversaire
export function memberAction(r) {
  const items = clubChoices().filter((x) => canEditPerson(person(x.id)));
  return items.length > 0 && { icon: 'user', label: 'C’est quelqu’un du club', run: async () => {
    const p = person(await pickFrom({ title: `Qui est ${r.name} ?`, search: true, items }));
    if (!p) return;
    isFoe(p, r);
    toast(`${p.name} est relié à l’adversaire ${r.name}`, { kind: 'good' });
  } };
}

/* ---------- Sur sa fiche ---------- */

// mine : c'est l'onglet « Moi », on s'adresse à la personne
export function pastSection(p, mine) {
  const r = foeOf(p, everyone(), whose);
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
  const r = foeOf(me, index, whose);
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
