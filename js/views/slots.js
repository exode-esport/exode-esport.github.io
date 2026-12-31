import { h, mount } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, teams, team, person, myPerson, can, get, playsIn } from '../core/store.js';
import { save } from '../core/backend.js';
import { eventType } from '../core/constants.js';
import * as s from '../core/slots.js';
import * as f from '../core/format.js';
import { btn, chips, section, row, avatar, tag, sheet, input, toast, empty, split } from '../ui/kit.js';
import { go, link, ui } from '../app.js';
import { eventRow, rulesNeeded } from './common.js';
import { eventSheet } from './calendar.js';

const span = (x) => `${f.time(x.from)} – ${f.time(x.to)}`;
const names = (ids) => ids.map((id) => person(id)?.name).filter(Boolean).join(', ');

/* ---------- Cocher ses soirs ---------- */

// Trois semaines à cocher, du lundi au dimanche
function grid(id, draw) {
  const today = s.evening(Date.now());
  const first = s.addDays(today, -((new Date(today).getDay() + 6) % 7));
  const free = new Map(s.freeOf(id).map((x) => [x.day, x]));
  return h('div.cal.free', ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => h('span', { 'aria-hidden': 'true' }, d)),
    Array.from({ length: s.WEEKS * 7 }, (_, i) => {
      const day = s.addDays(first, i);
      const x = free.get(day);
      const date = new Date(day);
      return h('button', {
        class: [day === today && 'today', x && 'on'], disabled: day < today, 'aria-pressed': String(!!x), 'aria-label': `${f.dayLong(day)}, ${x ? `libre de ${f.time(x.from)} à ${f.time(x.to)}` : 'pas coché'}`,
        onclick: () => {
          s.setFree(id, [[day, x ? null : s.range(day, ...s.usual()) || s.range(day, '21:00', '23:30')]]);
          draw();
        },
      }, String(date.getDate()), h('small', x ? f.time(x.from) : date.getDate() === 1 ? date.toLocaleDateString('fr-FR', { month: 'short' }) : ''));
    }));
}

// Heures habituelles, et celles d'un soir différent des autres
function hoursSheet(id, draw) {
  let [from, to] = s.usual();
  const days = s.nextFree(id).sort((a, b) => a.from - b.from).map((x) => ({ day: x.day, from: f.toTimeInput(x.from), to: f.toTimeInput(x.to) }));
  const same = (d) => d.from === from && d.to === to;
  const time = (value, label, set) => input({ type: 'time', value, 'aria-label': label, oninput: (e) => set(e.target.value) });
  const box = h('div.stack');
  // Les soirs qui suivaient les heures habituelles les suivent encore
  const change = (part) => (v) => {
    const follow = days.filter(same);
    if (part === 'from') from = v; else to = v;
    for (const d of follow) d[part] = v;
    list();
  };
  const list = () => mount(box, days.map((d) => h('div.hours', h('b', f.day(d.day)),
    time(d.from, `Début, ${f.day(d.day)}`, (v) => { d.from = v; }), time(d.to, `Fin, ${f.day(d.day)}`, (v) => { d.to = v; }))));
  list();
  const l = sheet({
    title: 'Mes heures', modal: true, tall: days.length > 4,
    body: h('div.stack', h('div.hours', h('b', 'D’habitude'), time(from, 'Début habituel', change('from')), time(to, 'Fin habituelle', change('to'))),
      days.length > 0 && section('Un soir différent ?', null, box)),
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', { kind: 'red', onclick: () => {
      const wrong = 'Il faut au moins une heure entre le début et la fin';
      if (!s.range(s.evening(Date.now()), from, to)) { toast(wrong, { kind: 'bad' }); return; }
      const changes = days.map((d) => [d.day, s.range(d.day, d.from, d.to)]);
      const bad = changes.find(([, v]) => !v);
      if (bad) { toast(`${f.day(bad[0])} : ${wrong.toLowerCase()}`, { kind: 'bad' }); return; }
      s.setUsual([from, to]);
      if (changes.length) s.setFree(id, changes);
      l.close();
      draw();
    } })],
  });
}

function picker(id, draw) {
  const [from, to] = s.usual();
  return h('div.card', { style: { padding: '8px 10px 10px' } }, grid(id, draw),
    h('div.spread', { style: { padding: '6px 6px 0' } }, h('p.muted', `De ${from} à ${to}`), h('button.link', { onclick: () => hoursSheet(id, draw) }, 'Changer les heures')));
}

// Le coach coche à la place d'un joueur
function pickFor(p) {
  const box = h('div');
  const draw = () => mount(box, picker(p.id, draw));
  draw();
  sheet({ title: `Soirs libres de ${p.name}`, body: box });
}

/* ---------- Ce que l'app a trouvé ---------- */

function create(x, t, type) {
  const now = Date.now();
  const id = save('events', {
    type, teamId: t.id, title: '', opp: '', place: '', notes: '', at: x.from, end: Math.min(x.to, x.from + 3 * 36e5), series: null,
    rsvp: Object.fromEntries([...x.ids, ...x.staff].map((pid) => [pid, { s: 'yes', at: now }])),
  });
  toast(`${eventType(type).label} créé, ${f.dayTime(x.from).toLowerCase()}`, { kind: 'good', action: { label: 'Modifier', run: () => eventSheet(get('events', id)) } });
}

function found(x, t, manage) {
  const missing = s.crew(t.id).filter((p) => !x.ids.includes(p.id));
  const events = s.planned(t.id, x.day);
  return h('article.card.stack',
    h('div.spread', h('div', h('h3.cond', { style: { fontSize: '19px' } }, f.dayLong(x.day)), h('p.lead', span(x))), tag(f.plural(x.ids.length, 'libre'), 'good')),
    h('div.faces', x.ids.map((id) => h('span', avatar(person(id), 38), h('small', person(id).name)))),
    (missing.length > 0 || x.staff.length > 0) && h('p.muted', [missing.length > 0 && `Sans ${names(missing.map((p) => p.id))}`, x.staff.length > 0 && `Staff libre : ${names(x.staff)}`].filter(Boolean).join(' · ')),
    events.length > 0 ? h('div.rows', events.map(eventRow))
      : manage && h('div.btns', btn('Entraînement', { icon: 'target', kind: 'red', onclick: () => create(x, t, 'training') }), btn('Scrim', { icon: 'swords', kind: 'red', onclick: () => create(x, t, 'scrim') })));
}

const almost = (x, t) => {
  const n = s.FULL - x.ids.length;
  const missing = s.crew(t.id).filter((p) => !x.ids.includes(p.id));
  const d = new Date(x.day);
  return row({
    lead: h('span.datebox', h('b', String(d.getDate())), h('small', d.toLocaleDateString('fr-FR', { month: 'short' }))),
    title: `Il manque ${n > 1 ? `${n} joueurs` : 'un joueur'}`, sub: `${span(x)} · sans ${names(missing.map((p) => p.id))}`, cls: 'tall',
  });
};

function answers(t, manage) {
  const all = s.crew(t.id);
  if (!all.length) return null;
  return section('Réponses', null, h('div.rows', all.map((p) => {
    const n = s.nextFree(p.id).length;
    return row({
      lead: avatar(p, 38), title: p.name, sub: n ? f.plural(n, 'soir libre', 'soirs libres') : s.answered(p.id) ? 'Aucun soir libre' : 'N’a pas encore coché',
      onclick: manage && (() => pickFor(p)), end: n || s.answered(p.id) ? icon('check', 18) : tag('En attente'),
    });
  })), manage && h('p.muted', 'Choisis un joueur pour cocher à sa place.'));
}

/* ---------- L'écran ---------- */

export function Slots(_, { refresh }) {
  const title = 'Trouver un créneau';
  if (state.refused.slots) return { title, body: rulesNeeded('calendar', 'les soirs libres') };
  const me = myPerson();
  const mine = (t) => (me?.teamIds || []).includes(t.id);
  const some = teams().filter((t) => mine(t) || can('calendar', t.id));
  const choice = some.length ? some : teams();
  const st = ui('slots', { team: state.team });
  const t = choice.find((x) => x.id === st.team) || choice.find(mine) || choice[0];
  if (!t) return { title, body: empty('calendar', 'Aucune équipe', 'Il faut une équipe et ses joueurs pour chercher un créneau.', can('teams', '') && btn('Voir les équipes', { kind: 'red', onclick: () => go('equipes') })) };
  const manage = can('calendar', t.id);
  const all = s.evenings(t.id);
  const full = all.filter((x) => x.ids.length >= s.FULL);
  const near = all.filter((x) => x.ids.length < s.FULL && x.ids.length >= s.FULL - 2 && !s.planned(t.id, x.day).length);
  const player = me?.kind === 'player';
  const own = me && can('rsvp') && section('Tes soirs libres', null, h('p.muted', player ? 'Coche tous les soirs où tu peux jouer.' : 'Le staff ne compte pas dans les cinq, mais l’équipe voit quand tu es là.'), picker(me.id, refresh));
  return {
    title, wide: true,
    body: split([
      ['b', player && own],
      ['a', choice.length > 1 && chips(choice.map((x) => ({ id: x.id, label: x.name, color: x.color })), t.id, (id) => { st.team = id; refresh(); }, { label: 'Équipe' })],
      ['a', section(choice.length > 1 ? `Quand ${t.name} est à cinq` : 'Quand vous êtes cinq', null,
        full.length ? [full.map((x) => found(x, t, manage)), manage && h('p.muted', 'Un appui suffit pour créer l’évènement. Les personnes libres y sont déjà notées présentes ; chacun peut changer sa réponse.')]
          : empty('users', 'Pas encore de soir à cinq', s.crew(t.id).length < s.FULL ? `${t.name} n’a que ${f.plural(s.crew(t.id).length, 'joueur')} pour l’instant.` : 'Dès que cinq joueurs sont libres le même soir, il s’affiche ici.'))],
      ['a', near.length > 0 && section('Presque', null, h('div.rows', near.map((x) => almost(x, t))))],
      ['b', answers(t, manage)],
      ['b', !player && own],
      ['a', h('p.muted', h('a.link', { href: link('calendrier') }, 'Voir le calendrier'))],
    ]),
  };
}

/* ---------- Ailleurs dans l'app ---------- */

// Première équipe concernée : l'équipe affichée, sinon la mienne
const myTeam = () => team(state.team) || teams().find((t) => (myPerson()?.teamIds || []).includes(t.id)) || teams()[0];

export function slotHint() {
  const t = myTeam();
  const x = t && !state.refused.slots && s.openings(t.id)[0];
  return x ? `${t.name} : cinq joueurs libres ${f.day(x.day).toLowerCase()}` : 'Chacun coche ses soirs libres';
}

// Pour l'accueil : ce qu'il me reste à faire
export function slotTodo() {
  const me = myPerson();
  const out = [];
  for (const t of teams()) {
    if (!s.used(t.id)) continue;
    const inside = (me?.teamIds || []).includes(t.id);
    const open = (inside || state.team === t.id || !me?.teamIds?.length) && can('calendar', t.id) ? s.openings(t.id) : [];
    if (open.length) out.push({ icon: 'calendar', title: open.length > 1 ? `${open.length} soirs où ${t.name} est à cinq` : `${t.name} est à cinq ${f.day(open[0].day).toLowerCase()}`, sub: 'Crée l’entraînement ou le scrim', to: 'creneaux' });
    if (inside && playsIn(me, t.id) && me.status !== 'inactive' && can('rsvp') && !s.answered(me.id) && !out.some((x) => x.mine)) out.push({ mine: true, icon: 'calendar', title: 'Coche tes soirs libres', sub: 'Tes coéquipiers ont commencé', to: 'creneaux' });
  }
  return out;
}
