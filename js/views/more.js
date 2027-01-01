// Toutes les rubriques : l'onglet « Plus » d'un téléphone, et le menu de gauche d'un grand écran.
import { h } from '../core/dom.js';
import { icon, emblem } from '../core/icons.js';
import { state, list, can, isAdmin, myPerson } from '../core/store.js';
import { rooms, seatsIn } from '../core/voice.js';
import { roleName } from './person-edit.js';
import * as f from '../core/format.js';
import { section, row, avatar, tag, empty } from '../ui/kit.js';
import { TABS, link, unreadNews, unreadNotes } from '../app.js';
import { upcoming } from './home.js';
import { chatLine } from './chat.js';
import { slotHint } from './slots.js';
import { visit } from '../core/showcase.js';
import { linked } from '../core/youtube.js';

const few = (n) => (n > 9 ? '9+' : String(n));

// { to, icon, label, short : nom dans le menu de gauche, sub, n : nombre à signaler, tone }
function clubPages() {
  const next = upcoming(state.team)[0];
  const goals = list('notes', (n) => n.kind === 'goal' && !n.done).length;
  const chat = chatLine();
  const talking = rooms().reduce((n, r) => n + seatsIn(r.id).length, 0);
  return [
    { to: 'discussion', icon: 'chat', label: 'Discussion', sub: chat.sub, n: chat.n },
    can('voice') && { to: 'vocal', icon: 'headset', label: 'Vocal', sub: talking ? `${f.plural(talking, 'personne')} en ce moment` : 'Parler ensemble', n: talking, tone: 'good' },
    { to: 'calendrier', icon: 'calendar', label: 'Calendrier', sub: next ? `Prochain : ${f.dayTime(next.at)}` : 'Entraînements, scrims, présences' },
    { to: 'creneaux', icon: 'users', label: 'Trouver un créneau', short: 'Créneaux', sub: slotHint() },
    { to: 'draft', icon: 'bolt', label: 'Aide de draft', sub: 'Qui prendre, qui bannir, quoi acheter' },
    { to: 'drafts', icon: 'draft', label: 'Champions et drafts', short: 'Drafts', sub: 'Compositions et champions de chacun' },
    { to: 'adversaires', icon: 'eye', label: 'Adversaires', sub: 'Chercher un joueur, voir ses stats' },
    { to: 'suivi', icon: 'target', label: 'Suivi', sub: goals ? f.plural(goals, 'objectif en cours', 'objectifs en cours') : 'Retours du coach et objectifs' },
    { to: 'annonces', icon: 'news', label: 'Annonces', sub: 'Messages du staff', n: unreadNews() },
  ].filter(Boolean);
}

function adminPages() {
  const online = state.mode === 'online';
  return [
    can('club') && { to: 'admin/club', icon: 'crown', label: 'Le club', sub: 'Nom, logo et propriétaire' },
    can('club') && { to: 'admin/visiteurs', icon: 'globe', label: 'Page visiteurs', sub: visit().on ? 'Ouverte à tous, sans compte' : 'Fermée : résultats et équipes, sans compte' },
    can('club') && { to: 'admin/youtube', icon: 'video', label: 'Envoi sur YouTube', sub: linked() ? 'Relié : les vidéos partent du site' : 'À relier une fois pour envoyer tes fichiers' },
    (isAdmin() || can('invites')) && { to: 'admin/membres', icon: 'key', label: 'Membres et invitations', sub: online ? 'Inviter, changer un rôle, déconnecter' : 'Disponible une fois la base en ligne' },
    isAdmin() && { to: 'admin/droits', icon: 'lock', label: 'Droits de chaque rôle', sub: 'Ce que peuvent faire coachs et joueurs' },
    can('club') && { to: 'admin/stats', icon: 'stats', label: 'Stats suivies', sub: 'En masquer, en créer' },
    can('club') && { to: 'admin/listes', icon: 'swords', label: 'Types de matchs et champions', sub: 'Listes proposées dans les formulaires' },
    isAdmin() && { to: 'admin/sauvegarde', icon: 'database', label: 'Sauvegarde et export', sub: 'Copie complète, tableau pour Excel' },
  ].filter(Boolean);
}

const line = (x) => row({ lead: h('span', { style: { color: 'var(--red-2)' } }, icon(x.icon, 23)), title: x.label, sub: x.sub, href: link(x.to), end: [x.n > 0 && tag(few(x.n), x.tone || 'red'), icon('right', 18)] });

export function More() {
  const me = myPerson();
  const admin = adminPages();
  return {
    title: 'Plus',
    body: [
      h('div.rows', row({
        lead: avatar(me || { name: state.member?.name }, 48), title: me?.name || state.member?.name || 'Moi',
        sub: state.mode === 'online' ? state.user?.email : 'Club pas encore en ligne', href: link(me ? 'moi' : 'reglages'), end: [tag(roleName(state.member), 'red'), icon('right', 18)],
      })),
      section('Équipe', null, h('div.rows', clubPages().map(line))),
      admin.length > 0 && section('Administration', null, h('div.rows', admin.map(line))),
      h('div.rows', line({ icon: 'settings', label: 'Réglages', sub: 'Compte et connexion', to: 'reglages' })),
    ],
  };
}

export function Admin() {
  const pages = adminPages();
  return { title: 'Administration', body: pages.length ? h('div.rows', pages.map(line)) : empty('lock', 'Accès réservé', 'Ces pages sont pour les admins du club.') };
}

/* ---------- Menu de gauche, sur un grand écran ---------- */

// on : rubrique affichée
export function sideMenu(on) {
  const me = myPerson();
  const club = state.club || {};
  const item = (x) => h('a', { href: link(x.to), class: x.to === on && 'on', 'aria-current': x.to === on ? 'page' : null, 'aria-label': x.n > 0 ? `${x.label}, ${x.n}` : null },
    icon(x.icon, 21), h('span', x.short || x.label), x.n > 0 && h('b.count', { class: x.tone }, few(x.n)));
  const words = unreadNotes();
  return [
    h('a.side-b', { href: link('accueil') }, club.logo ? h('img', { src: club.logo, alt: '' }) : emblem(), h('b', club.name || 'EXODE')),
    h('nav', { 'aria-label': 'Toutes les rubriques' },
      TABS.filter((t) => t.id !== 'plus').map((t) => item({ to: t.id, icon: t.icon, label: t.label, n: t.id === 'moi' ? words : 0 })),
      h('small', 'Équipe'), clubPages().map(item),
      h('small', 'Club'), adminPages().length > 0 && item({ to: 'admin', icon: 'crown', label: 'Administration' }), item({ to: 'reglages', icon: 'settings', label: 'Réglages' })),
    h('a.side-me', { href: link(me ? 'moi' : 'reglages') }, avatar(me || { name: state.member?.name }, 38), h('span.row-t', h('b', me?.name || state.member?.name || 'Moi'), h('small', roleName(state.member)))),
  ];
}
