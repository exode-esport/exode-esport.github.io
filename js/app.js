// Navigation et cadre de l'app (barre du haut, contenu, onglets du bas).
import { h, mount } from './core/dom.js';
import { icon, emblem } from './core/icons.js';
import { state, subscribe, list, patch } from './core/store.js';
import { roleLabel } from './core/constants.js';
import { pref } from './core/kv.js';
import { plural } from './core/format.js';
import { available, unreadAll } from './core/chat.js';
import { btn, iconBtn, closeAllLayers, hasLayer } from './ui/kit.js';

export const TABS = [
  { id: 'accueil', label: 'Accueil', icon: 'home' },
  { id: 'equipes', label: 'Équipes', icon: 'team' },
  { id: 'matchs', label: 'Matchs', icon: 'swords' },
  { id: 'videos', label: 'Vidéos', icon: 'video' },
  { id: 'stats', label: 'Stats', icon: 'stats' },
  { id: 'moi', label: 'Moi', icon: 'user' },
  { id: 'plus', label: 'Plus', icon: 'more' },
];

let routes = [];
let gate = null;
let voiceBar = null;
let uploadBar = null;
let sideMenu = null;
let shell = null;
let current = null;
let idx = 0;
let replacing = false;
let lateRefresh = false;
const uiStates = new Map();
const scrolls = new Map();

export function setRoutes(r, gateView, bars, side) {
  routes = r.map(([pattern, view, tab]) => ({ parts: pattern.split('/'), view, tab, pattern }));
  gate = gateView;
  [voiceBar, uploadBar] = bars;
  sideMenu = side;
}

function match(path) {
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  for (const r of routes) {
    if (r.parts.length !== parts.length) continue;
    const params = {};
    if (r.parts.every((p, i) => (p.startsWith(':') ? ((params[p.slice(1)] = parts[i]), true) : p === parts[i]))) return { ...r, params };
  }
  return null;
}

const pathNow = () => location.hash.replace(/^#\/?/, '') || 'accueil';
export const link = (path) => `#/${path}`;

export function go(path, { replace } = {}) {
  if (pathNow() === path) { refresh(); return; }
  if (replace) { replacing = true; location.replace(link(path)); } else location.hash = link(path);
}
export function back(fallback = 'accueil') {
  if (idx > 0) history.back();
  else go(fallback, { replace: true });
}

// État d'un écran (filtre choisi, onglet…), gardé tant que l'app est ouverte
export function ui(key, initial) {
  if (!uiStates.has(key)) uiStates.set(key, { ...initial });
  return uiStates.get(key);
}

export const unreadNews = () => {
  const seen = pref.get('newsSeen', 0);
  return list('news', (n) => n.createdAt > seen && n.createdBy !== state.user?.uid).length;
};

// Retours des coachs que je n'ai pas encore marqués comme lus
export const unreadNotes = () => {
  const me = state.member?.personId;
  return me ? list('notes', (n) => n.personId === me && n.kind !== 'goal' && !n.seenAt).length : 0;
};

// Rubrique du menu de gauche à laquelle appartient chaque adresse
const HOME_OF = { equipe: 'equipes', fiche: 'equipes', match: 'matchs', video: 'videos', evenement: 'calendrier', adversaire: 'adversaires', 'equipe-adverse': 'adversaires' };
const sectionOf = (pattern) => HOME_OF[pattern.split('/')[0]] || pattern.split('/')[0];

function drawShell() {
  shell = {
    top: h('header.top'), note: h('div'), sub: h('div'), main: h('main.main', { id: 'contenu', tabindex: '-1' }),
    side: h('aside.side'), nav: h('nav.nav', { 'aria-label': 'Navigation principale' }), voice: voiceBar(() => current.pattern === 'vocal'), // cet écran a déjà ses propres boutons
  };
  shell.el = h('div.shell', shell.side, h('div.head', shell.top, shell.note, shell.sub), shell.main, uploadBar(), shell.voice, shell.nav);
  mount(document.getElementById('app'), shell.el);
}

// Dans l'onglet du navigateur et sur l'icône : le nombre de messages non lus, même quand la page est derrière une autre
let badge = 0;
function drawTitle() {
  const n = state.phase === 'app' ? unreadAll() + unreadNews() : 0;
  const here = state.phase === 'app' && current && current.pattern !== 'accueil' && current.view?.title;
  document.title = `${n ? `(${n}) ` : ''}${here ? `${here} · ` : ''}${state.club?.name || 'EXODE'}`;
  if (n === badge) return;
  badge = n;
  (n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.())?.catch(() => {});
}

function drawChrome() {
  const { view, tab } = current;
  const news = unreadNews();
  const chat = unreadAll();
  const club = state.club || {};
  const isHome = current.pattern === 'accueil';
  const root = TABS.some((t) => t.id === current.pattern);
  drawTitle();
  // Sur un grand écran, le menu de gauche porte déjà le nom du club, la discussion et les annonces, et mène droit à chaque rubrique
  const direct = sectionOf(current.pattern) === current.pattern.split('/:')[0];
  mount(shell.top,
    isHome ? [h('div.brand.only-s', club.logo ? h('img', { src: club.logo, alt: '' }) : emblem(), h('b', club.name || 'EXODE')), h('h1.only-l', 'Accueil')]
      : [!root && iconBtn('left', 'Retour', () => back(tab), { kind: direct ? 'only-s' : '' }), h('h1', view.title || '')],
    view.actions,
    view.fab && btn(view.fab.label, { kind: 'red', icon: view.fab.icon || 'plus', cls: 'only-l', onclick: view.fab.run }),
    root && available() && iconBtn('chat', chat ? `Discussion, ${plural(chat, 'message non lu', 'messages non lus')}` : 'Discussion', () => go('discussion'), { badge: chat, kind: 'only-s' }),
    root && iconBtn('bell', news ? `Annonces, ${news} non lues` : 'Annonces', () => go('annonces'), { badge: news, kind: 'only-s' }));
  shell.top.classList.toggle('inner', !root && !direct);
  shell.top.classList.toggle('sub-s', !root);
  shell.el.classList.toggle('wide', !!view.wide);
  mount(shell.side, sideMenu(sectionOf(current.pattern)));

  const note = state.preview
    ? [icon('eye', 16), `Aperçu : ce que voit un ${roleLabel(state.preview).toLowerCase()}`, h('button', { onclick: () => patch({ preview: null }) }, 'Quitter')]
    : !state.online && state.mode === 'online' ? [icon('offline', 16), 'Hors ligne : tes changements partiront plus tard']
      : null;
  mount(shell.note, note && h('div.bar-note', note));
  shell.voice.update();
  const words = unreadNotes();
  mount(shell.nav, TABS.map((t) => {
    const n = t.id === 'moi' ? words : 0;
    return h('a', { href: link(t.id), class: t.id === tab && 'on', 'aria-current': t.id === tab ? 'page' : null, 'aria-label': n ? `${t.label}, ${n} à lire` : null },
      icon(t.icon, 23), t.label, n > 0 && h('b.badge', n > 9 ? '9+' : n));
  }));
}

function build() {
  const ctx = { params: current.params, refresh, go, back };
  let view;
  try {
    view = current.make(current.params, ctx) || {};
  } catch (e) {
    console.error(e);
    view = { title: 'Oups', body: h('div.empty', h('h3', "Cet écran n'a pas pu s'afficher"), h('p', String(e.message || e))) };
  }
  current.view = view;
  mount(shell.sub, view.sub && h('div.top-sub', view.sub)); // reste sous le titre quand la page défile
  mount(shell.main, view.body, view.fab && h('button.fab.only-s', { onclick: view.fab.run }, icon(view.fab.icon || 'plus'), view.fab.label));
  drawChrome();
}

function refresh() {
  if (!current || !shell) return;
  const y = window.scrollY;
  build();
  window.scrollTo(0, y);
  current.view.shown?.();
}

function render() {
  if (state.phase !== 'app') { shell = null; current = null; mount(document.getElementById('app'), gate()); return; }
  const r = match(pathNow()) || match('accueil');
  current = { ...r, make: r.view };
  if (!shell) drawShell();
  build();
  window.scrollTo(0, scrolls.get(idx) || 0);
  shell.main.focus({ preventScroll: true });
  current.view.shown?.();
}

function onHash() {
  scrolls.set(idx, scrollMem);
  let i = history.state?.i;
  if (i === undefined || i === null) {
    i = replacing ? idx : idx + 1;
    scrolls.delete(i); // nouvel écran : on part du haut
    history.replaceState({ i }, '');
  }
  replacing = false;
  idx = i;
  if (hasLayer()) closeAllLayers();
  render();
}

let scrollMem = 0;
export function startRouter() {
  history.scrollRestoration = 'manual';
  if (!history.state) history.replaceState({ i: 0 }, '');
  idx = history.state.i;
  window.addEventListener('hashchange', onHash);
  window.addEventListener('scroll', () => { scrollMem = window.scrollY; }, { passive: true });
  let phase = null;
  let frame = 0;
  subscribe(() => {
    if (state.phase !== phase) { phase = state.phase; closeAllLayers(); render(); drawTitle(); return; }
    if (state.phase !== 'app') { if (gate.live) render(); return; }
    drawTitle();
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!current) return;
      // On ne redessine pas sous les doigts : ni un formulaire, ni un champ en cours de saisie
      const typing = shell.main.contains(document.activeElement) && document.activeElement.matches('input,select,textarea');
      if (current.view.live === false || typing) { lateRefresh = current.view.live !== false; drawChrome(); return; }
      refresh();
    });
  });
  document.addEventListener('focusout', () => {
    if (lateRefresh) { lateRefresh = false; setTimeout(() => { if (current?.view.live !== false) refresh(); }, 60); }
  });
  render();
}
