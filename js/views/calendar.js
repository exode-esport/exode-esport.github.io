import { h, uid } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, list, get, team, players, staff, can, teamsFor, isMe } from '../core/store.js';
import { save, remove, rsvp } from '../core/backend.js';
import { EVENT_TYPES, eventType, RSVP } from '../core/constants.js';
import { visit, versus } from '../core/showcase.js';
import * as f from '../core/format.js';
import * as web from '../core/web.js';
import { section, btn, iconBtn, sheet, field, input, area, select, menu, ask, toast, empty, tag, avatar, row, split, toggle } from '../ui/kit.js';
import { link, go, ui, back } from '../app.js';
import { teamBar, eventRow, rsvpButtons, safeUrl } from './common.js';
import { newMatch } from './match-edit.js';
import { slotHint } from './slots.js';
import { rivalTeamRow } from './rivals.js';

const DAY = 864e5;

/* ---------- Créer et modifier ---------- */

export function eventSheet(ev, preset = {}) {
  const free = can('calendar', '');
  const mine = teamsFor('calendar');
  const start = new Date();
  start.setHours(21, 0, 0, 0);
  const first = { title: '', type: 'scrim', teamId: state.team && can('calendar', state.team) ? state.team : free ? '' : mine[0]?.id || '', at: start.getTime(), end: null, place: '', opp: '', notes: '', ...preset, ...ev };
  const d = { ...first, date: f.toDateInput(first.at), from: f.toTimeInput(first.at), to: first.end ? f.toTimeInput(first.end) : '', weeks: 1 };
  const body = h('div');
  const set = (k) => (e) => { d[k] = e.target.value; };

  function draw() {
    const open = versus(d.type);
    body.replaceChildren(h('div.fields',
      field('Type', select(EVENT_TYPES, d.type, (v) => { d.type = v; draw(); }), { half: true }),
      field('Pour', select([...(free ? [{ id: '', label: 'Tout le club' }] : []), ...mine.map((t) => ({ id: t.id, label: t.name }))], d.teamId || '', (v) => { d.teamId = v; }), { half: true }),
      open && field('Adversaire', input({ value: d.opp, maxlength: 40, placeholder: 'Facultatif', oninput: set('opp') })),
      field('Titre', input({ value: d.title, maxlength: 80, placeholder: open ? 'Rempli tout seul avec l’adversaire' : eventType(d.type).label, oninput: set('title') })),
      field('Date', input({ type: 'date', value: d.date, oninput: set('date') })),
      field('Début', input({ type: 'time', value: d.from, oninput: set('from') }), { half: true }),
      field('Fin', input({ type: 'time', value: d.to, oninput: set('to') }), { half: true }),
      !ev && field('Répéter', select([{ id: 1, label: 'Une seule fois' }, { id: 4, label: 'Chaque semaine, 4 fois' }, { id: 8, label: 'Chaque semaine, 8 fois' }, { id: 12, label: 'Chaque semaine, 12 fois' }], d.weeks, (v) => { d.weeks = Number(v); })),
      field('Lieu ou lien', input({ value: d.place, maxlength: 200, placeholder: 'Vocal du site, code de partie, lien…', oninput: set('place') })),
      field('Infos', area({ value: d.notes, rows: 3, maxlength: 2000, placeholder: 'Facultatif', oninput: set('notes') })),
      open && visit().on && h('div.field', toggle('Cacher aux visiteurs', d.hide, (v) => { d.hide = v; }, { hint: 'Sinon, la page ouverte à tous montre l’adversaire, le jour et l’heure. Jamais le lieu ni les infos.' }))));
  }
  draw();
  const l = sheet({
    title: ev ? "Modifier l'évènement" : 'Nouvel évènement', body, tall: true, modal: true,
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', { kind: 'red', onclick: submit })],
  });

  function submit() {
    const at = f.fromInputs(d.date, d.from);
    if (!at) { toast('Il manque la date', { kind: 'bad' }); return; }
    let end = d.to ? f.fromInputs(d.date, d.to) : null;
    if (end && end <= at) end += DAY; // se termine après minuit
    const opp = versus(d.type) ? d.opp.trim() : '';
    const doc = {
      type: d.type, teamId: d.teamId || null, title: d.title.trim() || (opp ? `${eventType(d.type).label} contre ${opp}` : ''), opp, place: d.place.trim(), notes: d.notes.trim(), ...(typeof d.hide === 'boolean' && { hide: d.hide }),
    };
    if (ev) save('events', { id: ev.id, ...doc, at, end });
    else {
      const series = d.weeks > 1 ? uid() : null;
      for (let i = 0; i < d.weeks; i += 1) {
        // setDate plutôt qu'un ajout de 7 × 24 h : l'heure reste la même au changement d'heure
        const s = new Date(at);
        s.setDate(s.getDate() + 7 * i);
        const e = end ? new Date(end) : null;
        e?.setDate(e.getDate() + 7 * i);
        save('events', { ...doc, at: s.getTime(), end: e ? e.getTime() : null, series, rsvp: {} });
      }
    }
    l.close();
    toast(ev ? 'Évènement modifié' : d.weeks > 1 ? `${d.weeks} évènements créés` : 'Évènement créé', { kind: 'good' });
  }
}

/* ---------- Mois ---------- */

function monthGrid(st, events, refresh) {
  const first = new Date(st.month);
  const lead = (first.getDay() + 6) % 7; // la semaine commence le lundi
  const begin = new Date(first);
  begin.setDate(1 - lead);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((lead + days) / 7) * 7;
  const today = f.startOfDay(Date.now());
  const byDay = new Map();
  for (const e of events) {
    const k = f.startOfDay(e.at);
    byDay.set(k, [...(byDay.get(k) || []), e]);
  }
  const shift = (n) => { const m = new Date(st.month); m.setMonth(m.getMonth() + n); st.month = m.getTime(); st.day = null; refresh(); };
  return h('div.card.month', { style: { padding: '8px 10px 12px' } },
    h('div.spread', iconBtn('left', 'Mois précédent', () => shift(-1)), h('b.cond', { style: { fontSize: '18px' } }, f.month(st.month)), iconBtn('right', 'Mois suivant', () => shift(1))),
    h('div.cal', ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => h('span', { 'aria-hidden': 'true' }, d)),
      Array.from({ length: cells }, (_, i) => {
        const d = new Date(begin);
        d.setDate(begin.getDate() + i);
        const ts = d.getTime();
        const evs = byDay.get(ts) || [];
        return h('button', {
          class: [d.getMonth() !== first.getMonth() && 'out', ts === today && 'today', ts === st.day && 'sel'], 'aria-pressed': String(ts === st.day),
          'aria-label': `${f.dayLong(ts)}${evs.length ? `, ${f.plural(evs.length, 'évènement')}` : ''}`,
          onclick: (e) => {
            const id = e.target.closest('[data-ev]')?.dataset.ev;
            if (id) { go(`evenement/${id}`); return; }
            st.day = st.day === ts ? null : ts;
            refresh();
          },
        }, h('span.num-d', String(d.getDate())), evs.slice(0, 3).map((e) => h('em.only-w', { data: { ev: e.id }, style: { '--tc': team(e.teamId)?.color || 'var(--silver)' } }, h('b', f.time(e.at)), e.title || eventType(e.type).label)),
        evs.length > 3 && h('em.only-w.rest', `et ${evs.length - 3} de plus`), evs.length > 0 && h('u', evs.slice(0, 3).map((e) => h('i', { style: team(e.teamId) ? { background: team(e.teamId).color } : null }))));
      })));
}

export function Calendar(_, { refresh }) {
  const now = new Date();
  const st = ui('calendar', { month: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), day: null });
  const write = can('calendar');
  const all = list('events', (e) => !state.team || !e.teamId || e.teamId === state.team).sort((a, b) => a.at - b.at);
  const inDay = st.day ? all.filter((e) => f.startOfDay(e.at) === st.day) : [];
  const next = all.filter((e) => (e.end || e.at + 2 * 36e5) >= Date.now());
  const past = all.filter((e) => !next.includes(e)).reverse();
  const preset = st.day ? { at: new Date(st.day).setHours(21, 0, 0, 0) } : {};
  return {
    title: 'Calendrier', wide: true,
    fab: write ? { label: 'Évènement', run: () => eventSheet(null, preset) } : null,
    body: [
      teamBar(),
      split([['b', h('div.rows', row({ lead: h('span', { style: { color: 'var(--red-2)' } }, icon('users', 23)), title: 'Trouver un créneau', sub: slotHint(), href: link('creneaux'), end: icon('right', 18) }))],
      ['a', monthGrid(st, all, refresh)],
      ['b', st.day ? section(f.dayLong(st.day), h('button', { onclick: () => { st.day = null; refresh(); } }, 'Tout voir'),
        inDay.length ? h('div.rows', inDay.map(eventRow)) : h('p.muted', 'Rien de prévu ce jour-là.'))
        : [
          next.length ? section('À venir', null, h('div.rows', next.slice(0, 30).map(eventRow)))
            : empty('calendar', 'Rien de prévu', write ? 'Ajoute un entraînement ou un scrim : chacun pourra dire s’il est présent.' : 'Les prochains rendez-vous apparaîtront ici.'),
          past.length > 0 && section('Passés', null, h('div.rows', past.slice(0, 8).map(eventRow))),
        ]]]),
    ],
  };
}

/* ---------- Un évènement ---------- */

async function deleteEvent(ev) {
  const later = ev.series ? list('events', (e) => e.series === ev.series && e.at >= ev.at) : [];
  const one = () => { remove('events', ev.id); back('calendrier'); };
  if (later.length > 1) {
    menu('Supprimer', [
      { icon: 'trash', label: 'Seulement celui-ci', danger: true, run: one },
      { icon: 'trash', label: `Celui-ci et les ${later.length - 1} suivants`, danger: true, run: () => { later.forEach((e) => remove('events', e.id)); back('calendrier'); } },
    ]);
    return;
  }
  if (await ask({ title: 'Supprimer cet évènement ?', text: "Il disparaîtra du calendrier de toute l'équipe, avec les réponses.", ok: 'Supprimer', danger: true })) one();
}

// Le rendez-vous, au format que lisent les agendas (iPhone, Google, Outlook), avec un rappel une heure avant
function agenda(ev) {
  const at = (t) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
  const text = (s) => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EXODE//FR', 'BEGIN:VEVENT', `UID:${ev.id}@exode`, `DTSTAMP:${at(Date.now())}`, `DTSTART:${at(ev.at)}`, `DTEND:${at(ev.end || ev.at + 72e5)}`,
    `SUMMARY:${text(ev.title || `${eventType(ev.type).label} ${state.club?.name || 'EXODE'}`)}`, ev.place && `LOCATION:${text(ev.place)}`, ev.notes && `DESCRIPTION:${text(ev.notes)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:EXODE', 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].filter((x) => x !== undefined && x !== null && x !== false).join('\r\n');
}

export function EventView({ id }) {
  const ev = get('events', id);
  if (!ev) return { title: 'Évènement', body: empty('calendar', 'Évènement introuvable', 'Il a peut-être été supprimé.', btn('Voir le calendrier', { onclick: () => go('calendrier', { replace: true }) })) };
  const t = team(ev.teamId);
  const manage = can('calendar', ev.teamId || '');
  const squad = players(ev.teamId || undefined).filter((p) => p.status !== 'inactive');
  const crowd = [...squad, ...staff(ev.teamId || undefined).filter((p) => !squad.includes(p) && p.status !== 'inactive')];
  const answer = (p) => ev.rsvp?.[p.id]?.s;
  const groups = [...RSVP.map((r) => ({ ...r, people: crowd.filter((p) => answer(p) === r.id) })), { id: '', label: 'Sans réponse', people: crowd.filter((p) => !answer(p)) }];
  const url = /^https?:\/\//i.test(ev.place || '') ? safeUrl(ev.place) : '';
  const played = versus(ev.type) && ev.at < Date.now();

  const answerFor = (p) => menu(`Réponse de ${p.name}`, RSVP.map((o) => ({ icon: o.icon, label: o.label, run: () => rsvp(ev.id, p.id, { s: o.id, at: Date.now() }) })));
  const line = (p) => {
    const kids = [avatar(p, 34), h('span.row-t', h('b', p.name), h('small', !squad.includes(p) ? p.job || 'Staff' : isMe(p.id) ? 'Toi' : ''))];
    return manage ? h('button.row', { style: { minHeight: '52px' }, onclick: () => answerFor(p) }, kids) : h('div.row', { style: { minHeight: '52px' } }, kids);
  };

  return {
    title: eventType(ev.type).label, wide: true,
    actions: manage && [iconBtn('edit', 'Modifier', () => eventSheet(ev)), iconBtn('trash', 'Supprimer', () => deleteEvent(ev))],
    body: split([
      ['a', h('div.hero', h('div.stack', { style: { gap: '5px' } }, h('span.when', ev.at > Date.now() ? f.countdown(ev.at) : f.day(ev.at)), h('h2', ev.title || eventType(ev.type).label),
        h('p.lead', `${f.dayLong(ev.at)}, ${f.time(ev.at)}${ev.end ? ` à ${f.time(ev.end)}` : ''}`), h('div.inline', tag(t?.name || 'Tout le club'), visit().on && versus(ev.type) && ev.hide && tag([icon('lock', 14), 'Caché aux visiteurs']))),
      rsvpButtons(ev))],
      ['a', (ev.place || ev.notes) && h('div.card.stack', ev.place && h('div.inline', icon('pin', 20), url ? h('button.link', { onclick: () => web.openUrl(url) }, 'Ouvrir le lien') : h('span', ev.place)), ev.notes && h('p.prose', ev.notes))],
      ['a', ev.opp && rivalTeamRow(ev.opp) && h('div.rows', rivalTeamRow(ev.opp))],
      ['a', played && can('matches', ev.teamId || undefined) && btn('Enregistrer le résultat', { kind: 'red', icon: 'plus', block: true, onclick: () => newMatch({ teamId: ev.teamId || '', at: ev.at, opp: ev.opp, type: ev.type === 'match' ? 'official' : 'scrim' }) })],
      ['b', crowd.length > 0 && groups.filter((g) => g.people.length).map((g) => section(`${g.label} (${g.people.length})`, null, h('div.rows', g.people.map(line))))],
      ['b', manage && crowd.length > 0 && h('p.muted', 'Choisis une personne pour répondre à sa place.')],
      ['a', ev.at > Date.now() && btn('Ajouter à mon agenda', { icon: 'bell', block: true, title: 'Ton agenda te préviendra une heure avant', onclick: () => web.saveFile('exode-rendez-vous.ics', 'text/calendar', agenda(ev)) })],
      ['a', h('p.muted', h('a.link', { href: link('calendrier') }, 'Voir tout le calendrier'))],
    ]),
  };
}
