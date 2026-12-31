import { h } from '../core/dom.js';
import { banner, icon } from '../core/icons.js';
import { state, list, matches, players, teams, team, can, isAdmin, myPerson } from '../core/store.js';
import { gamesOf, teamSummary, leaderboard, goalProgress } from '../core/stats.js';
import { eventType } from '../core/constants.js';
import * as f from '../core/format.js';
import { section, btn, row, avatar, empty, tag, split } from '../ui/kit.js';
import { formStrip, barList } from '../ui/charts.js';
import { link, go } from '../app.js';
import { teamBar, matchRow, rsvpButtons } from './common.js';
import { newsCard } from './news.js';
import { voiceCard } from './voice.js';
import { chatCard } from './chat.js';
import { slotTodo } from './slots.js';
import { rulesCard } from './rules.js';
import { installCard } from './settings.js';
import { openMe } from './me.js';
import { foundCard } from './past.js';

const DAY = 864e5;

export function upcoming(teamId, now = Date.now()) {
  return list('events', (e) => (e.end || e.at + 2 * 36e5) >= now && (!teamId || !e.teamId || e.teamId === teamId)).sort((a, b) => a.at - b.at);
}

function nextEvent(ev) {
  const t = team(ev.teamId);
  return h('div.hero',
    h('a.stack', { href: link(`evenement/${ev.id}`), style: { gap: '5px' } },
      h('span.when', f.countdown(ev.at)),
      h('h2', ev.title || eventType(ev.type).label),
      h('p.lead', [f.dayTime(ev.at), t?.name || 'Tout le club', ev.place].filter(Boolean).join(' · '))),
    rsvpButtons(ev));
}

function formCard(games) {
  const recent = games.slice(-20);
  const s = teamSummary(recent);
  const { win, n } = s.streak;
  return h('a.hero', { href: link('stats') },
    h('div.spread',
      h('div', h('span.hero-n', f.pct(s.wr)), h('p.lead', `de victoires sur ${f.plural(recent.length, 'partie')}`)),
      n > 1 && tag(win ? `${n} victoires de suite` : `${n} défaites de suite`, win ? 'good' : 'bad')),
    formStrip(games));
}

// Premiers pas : la liste disparaît d'elle-même quand tout est fait
function firstSteps() {
  if (!isAdmin()) return null;
  const steps = [
    { done: teams().length > 0, label: 'Créer ta première équipe', go: 'equipes' },
    { done: players().length > 0, label: 'Ajouter tes joueurs', go: 'equipes' },
    state.mode === 'online' && { done: list('members').length > 1 || list('invites').length > 0, label: 'Inviter les membres', go: 'admin/membres' },
    { done: list('matches').length > 0, label: 'Enregistrer un premier match', go: 'match/nouveau' },
  ].filter(Boolean);
  if (steps.every((x) => x.done)) return null;
  return section('Pour bien démarrer', null, h('div.rows', steps.map((x) => h('a.row', { href: link(x.go) },
    h('span', { style: { color: x.done ? 'var(--win)' : 'var(--ink-3)' } }, icon(x.done ? 'check' : 'right', 20)),
    h('span.row-t', h('b', { style: x.done ? { color: 'var(--ink-3)', fontWeight: 500 } : null }, x.label)),
    x.done && h('span.row-e', 'Fait')))));
}

function myTodo(events) {
  const me = myPerson() || {};
  const items = slotTodo();
  const waiting = me.id && can('rsvp') ? events.slice(1).filter((e) => e.at < Date.now() + 14 * DAY && (!e.teamId || (me.teamIds || []).includes(e.teamId)) && !e.rsvp?.[me.id]) : [];
  if (waiting.length) items.push({ icon: 'calendar', title: `${f.plural(waiting.length, 'évènement')} sans réponse de ta part`, to: 'calendrier' });
  const unread = !me.id ? [] : list('notes', (n) => n.personId === me.id && n.kind !== 'goal' && !n.seenAt);
  if (unread.length) items.push({ icon: 'note', title: unread.length > 1 ? `${unread.length} nouveaux retours du coach` : 'Un nouveau retour du coach', run: () => openMe('coach') });
  const games = gamesOf(matches());
  const goals = !me.id ? [] : list('notes', (n) => n.kind === 'goal' && n.personId === me.id && !n.done);
  for (const g of goals.slice(0, 2)) {
    const p = goalProgress(g, games, state.settings);
    items.push({ icon: 'target', title: g.title, sub: p?.v != null ? `Actuellement ${f.byFormat[p.metric.fmt](p.v)}` : 'Objectif en cours', run: () => openMe('coach') });
  }
  if (!items.length) return null;
  return section('Pour toi', null, h('div.rows', items.map((i) => row({
    lead: h('span', { style: { color: 'var(--red-2)' } }, icon(i.icon)), title: i.title, sub: i.sub, href: i.to && link(i.to), onclick: i.run, end: icon('right', 18),
  }))));
}

export function Home() {
  const all = matches(state.team);
  const games = gamesOf(all);
  const events = upcoming(state.team);
  const news = list('news', (n) => !n.teamId || !state.team || n.teamId === state.team)
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.createdAt - a.createdAt).slice(0, 1);
  const monthGames = games.filter((x) => x.at > Date.now() - 30 * DAY);
  const pool = monthGames.length >= 5 ? monthGames : games;
  const top = leaderboard(pool, players(state.team), 'kda', state.settings, Math.min(3, pool.length)).slice(0, 3);

  return {
    title: 'Accueil', wide: true,
    body: [
      h('div.cover', banner()),
      installCard(),
      rulesCard(),
      foundCard(),
      teamBar(),
      split([
        ['b', voiceCard()],
        ['b', chatCard()],
        ['a', events[0] && nextEvent(events[0])],
        ['a', firstSteps()],
        ['a', myTodo(events)],
        ['b', games.length > 0 && section('Forme', null, formCard(games))],
        ['b', news.length > 0 && section('Dernière annonce', h('a', { href: link('annonces') }, 'Tout voir'), news.map((n) => newsCard(n)))],
        // Trois matchs sur un téléphone, six quand la colonne est large
        ['a', all.length > 0 && section('Derniers matchs', h('a', { href: link('matchs') }, 'Tout voir'), h('div.rows.few', all.slice(0, 6).map((m) => matchRow(m, { showTeam: !state.team, comp: true }))))],
        ['b', top.length > 0 && section(pool === monthGames ? 'Meilleurs KDA sur 30 jours' : 'Meilleurs KDA', h('a', { href: link('stats') }, 'Classements'),
          h('div.rows', barList(top.map((x, i) => ({ lead: avatar(x.person, 38), label: x.person.name, sub: f.plural(x.games, 'partie'), v: x.v, text: f.dec(x.v, 2), href: link(`fiche/${x.person.id}`), strong: i === 0 })))))],
        ['a', !all.length && !events.length && !isAdmin() && empty('swords', 'Rien pour le moment', 'Les matchs et les évènements de ton équipe apparaîtront ici.',
          btn('Voir les équipes', { onclick: () => go('equipes') }))],
      ]),
    ],
  };
}
