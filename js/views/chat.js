// Écran de discussion. Il se redessine lui-même à chaque message : le reste de l'app n'y touche pas, donc le clavier ne se ferme jamais.
import { h, mount } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, patch, subscribe, team, person, nameOf, roomName } from '../core/store.js';
import * as c from '../core/chat.js';
import * as f from '../core/format.js';
import * as web from '../core/web.js';
import { btn, iconBtn, chips, avatar, teamLogo, row, tag, menu, ask, toast, copyText, empty } from '../ui/kit.js';
import { go, link, ui } from '../app.js';
import { safeUrl, rulesNeeded } from './common.js';

const badge = (n) => (n > 9 ? '9+' : String(n));
const memory = () => ui('chat', { room: '', draft: {}, to: {} }); // brouillons gardés d'un écran à l'autre

/* ---------- Un message ---------- */

const ADDRESS = /(?:https?:\/\/|www\.)[^\s<>"«»]+/gi;
// Les adresses deviennent des liens, sans la ponctuation qui les suit
function withLinks(text) {
  const out = [];
  let i = 0;
  for (const m of text.matchAll(ADDRESS)) {
    const raw = m[0].replace(/[.,;:!?)\]}'’]+$/, '');
    const url = safeUrl(raw);
    if (!url) continue;
    out.push(text.slice(i, m.index), h('a.link', { href: url, onclick: (e) => { e.preventDefault(); e.stopPropagation(); web.openUrl(url); } }, raw));
    i = m.index + raw.length;
  }
  return [...out, text.slice(i)];
}

const mine = (m) => m.createdBy === state.user?.uid;

function bubble(m, { first, actions, jump }) {
  return h('div.msg', { class: [mine(m) && 'mine', first && 'first'], data: { id: m.id } },
    !mine(m) && (first ? avatar(person(m.person) || m, 34) : h('i')),
    h('div.bub', { onclick: () => actions(m), oncontextmenu: (e) => { e.preventDefault(); actions(m); } },
      first && !mine(m) && h('b.bub-n', nameOf(m)),
      m.reply && h('button.quote', { onclick: (e) => { e.stopPropagation(); jump(m.reply.id); } }, h('b', m.reply.name), h('span', m.reply.text)),
      h('p', withLinks(m.text)),
      h('small', m.pending ? icon('clock', 13, 'Pas encore envoyé') : f.time(m.createdAt))));
}

/* ---------- L'écran ---------- */

export function Chat({ room: asked }, { refresh }) {
  if (!c.available()) return { title: 'Discussion', body: empty('chat', 'La discussion a besoin de la base en ligne', 'Elle sera disponible une fois le club en ligne.') };
  if (state.refused.chat) return { title: 'Discussion', body: rulesNeeded('chat', 'la discussion') };
  const st = memory();
  const all = c.rooms();
  const has = (id) => all.some((r) => r.id === id);
  // App ouverte par une notification : on attend de connaître les équipes et les messages non lus avant de choisir le salon, 2,5 s au plus
  if (!has(asked) && !st.sure && state.online && !c.loaded()) {
    st.wait ||= setTimeout(() => { st.sure = true; patch({}); }, 2500);
    return { title: 'Discussion', body: h('p.muted.center', 'Chargement…') };
  }
  st.sure = true;
  // Sans salon demandé : celui où un message attend, sinon le dernier ouvert, sinon mon équipe
  const room = has(asked) ? asked : c.followed().find((r) => c.unread(r.id))?.id || (has(st.room) ? st.room : c.followed()[0].id);
  st.room = room;

  const since = c.seen(room);
  let until = 0; // au-delà, les messages sont arrivés sous mes yeux
  let shown = 0; // nombre de messages arrivés pendant que je relisais plus haut
  let stuck = true; // l'écran suit le bas de la conversation
  let settled = false; // déjà placé à l'ouverture, ou bougé par la personne
  let known = c.top(room);
  let touched = false;
  const offer = all.map((r) => r.id).join();

  const list = h('div.talk');
  const box = h('div.stack', list);
  const tabs = h('div');
  const down = h('button.down', { hidden: true, onclick: () => bottom(page().scrollHeight - window.scrollY < 4 * window.innerHeight) }); // de loin, défiler serait long
  const bar = h('div.composer');
  const page = () => document.documentElement;
  const head = () => list.closest('.shell').querySelector('.head').getBoundingClientRect().bottom + 8;
  const shape = () => `${window.innerHeight}/${page().scrollHeight}`;
  let sure = ''; // taille de l'écran et de la page la dernière fois qu'on était en bas
  const bottom = (smooth) => { sure = shape(); window.scrollTo({ top: page().scrollHeight, behavior: smooth ? 'smooth' : 'instant' }); };

  /* ----- Messages ----- */

  const find = (id) => list.querySelector(`[data-id="${CSS.escape(id)}"]`);
  function jump(id) {
    const el = find(id);
    if (!el) { toast('Ce message est plus haut ou a été effacé'); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('lit');
    requestAnimationFrame(() => el.classList.add('lit'));
  }

  const actions = (m) => menu(nameOf(m), [
    c.canWrite() && !m.pending && { icon: 'reply', label: 'Répondre', run: () => { st.to[room] = { id: m.id, name: nameOf(m), text: m.text }; drawBar(); bar.querySelector('textarea').focus(); } },
    { icon: 'copy', label: 'Copier', run: () => copyText(m.text, 'Message copié') },
    c.canErase(m) && !m.pending && { icon: 'trash', label: 'Effacer pour tout le monde', danger: true, run: async () => {
      if (await ask({ title: 'Effacer ce message ?', text: 'Il disparaîtra pour tout le monde.', ok: 'Effacer', danger: true })) c.erase(room, m.id);
    } },
  ]);

  function draw() {
    c.enter(room);
    until ||= c.ready(room) ? c.top(room) || 1 : 0;
    const msgs = c.messages(room);
    const firstNew = msgs.find((m) => m.createdAt > since && !mine(m) && (!until || m.createdAt <= until));
    // Quand on relit plus haut, le message sous les yeux ne doit pas bouger
    const held = stuck ? null : [...list.querySelectorAll('.msg')].find((x) => x.getBoundingClientRect().bottom > head());
    const y = held?.getBoundingClientRect().bottom;
    let prev = null;
    mount(list,
      c.more(room) && h('div.day', btn('Messages plus anciens', { small: true, onclick: older })),
      msgs.map((m) => {
        const day = !prev || f.startOfDay(prev.createdAt) !== f.startOfDay(m.createdAt);
        const first = day || m === firstNew || prev.createdBy !== m.createdBy || m.createdAt - prev.createdAt > 5 * 60000;
        prev = m;
        return [day && h('div.day', h('span', f.day(m.createdAt))), m === firstNew && h('div.day.new', h('span', 'Nouveaux messages')), bubble(m, { first, actions, jump })];
      }),
      !msgs.length && (c.ready(room) || !state.online ? empty('chat', 'Aucun message', c.canWrite() ? `Écris le premier : ${room === 'club' ? 'tout le club' : 'toute l’équipe'} le verra.` : 'Les messages apparaîtront ici.') : h('p.muted.center', 'Chargement…')));

    if (!settled) place();
    else if (stuck) bottom();
    else if (held) {
      const el = find(held.dataset.id);
      if (el) window.scrollBy(0, el.getBoundingClientRect().bottom - y);
    }

    const newer = c.fresh(room, known).length;
    if (newer) shown = stuck ? 0 : shown + newer;
    known = Math.max(known, c.top(room));
    drawDown();
    if (!document.hidden) c.markRead(room);
  }

  // À l'ouverture : le premier message non lu en haut s'il y en a plus d'un écran, sinon le bas
  function place() {
    bottom();
    const el = list.querySelector('.new');
    stuck = !el || el.getBoundingClientRect().top >= head();
    if (!stuck) window.scrollBy(0, el.getBoundingClientRect().top - head());
    settled = c.ready(room);
  }

  function drawDown() {
    down.hidden = stuck;
    if (stuck) shown = 0;
    mount(down, icon('down', 22), shown > 0 && h('b.badge', badge(shown)));
    down.setAttribute('aria-label', shown ? `${f.plural(shown, 'nouveau message', 'nouveaux messages')}, aller en bas` : 'Aller en bas');
  }

  async function older(e) {
    e.currentTarget.disabled = true;
    settled = true;
    stuck = false;
    try { await c.older(room); } catch { toast('Pas de réseau : réessaie une fois connecté', { kind: 'bad' }); draw(); }
  }

  /* ----- Choix du salon ----- */

  let tabKey = '';
  function drawTabs() {
    const items = c.rooms().map((r) => ({ id: r.id, label: roomName(r.id), color: team(r.id)?.color, count: r.id !== room && c.unread(r.id) ? badge(c.unread(r.id)) : null }));
    const key = JSON.stringify(items);
    if (key === tabKey) return;
    tabKey = key;
    mount(tabs, items.length > 1 && chips(items, room, (id) => go(`discussion/${id}`, { replace: true }), { label: 'Salon' }));
  }

  /* ----- Écrire ----- */

  let barKey = '';
  function drawBar(force = true) {
    const key = String(c.canWrite());
    if (!force && key === barKey) return;
    barKey = key;
    if (!c.canWrite()) {
      mount(bar, h('p.muted', state.preview ? 'Quitte l’aperçu pour écrire.' : 'Un admin n’a pas donné à ton rôle le droit d’écrire ici.'));
      return;
    }
    const to = st.to[room];
    const text = h('textarea.input', {
      rows: 1, maxlength: c.MAX, placeholder: 'Écrire un message', 'aria-label': 'Message', value: st.draft[room] || '',
      oninput: (e) => { st.draft[room] = e.target.value; touched = true; grow(); },
      onkeydown: (e) => {
        // Clavier d'ordinateur : Entrée envoie. Sur un téléphone, elle va à la ligne.
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); submit(); }
      },
    });
    const send = h('button.send', { 'aria-label': 'Envoyer', onclick: submit, onpointerdown: hold, onmousedown: hold }, icon('send', 22));
    function hold(e) { e.preventDefault(); } // le champ garde le curseur, donc le clavier reste ouvert
    function grow() {
      text.style.height = 'auto';
      text.style.height = `${text.scrollHeight + 2}px`;
      send.disabled = !text.value.trim();
      if (stuck) bottom();
    }
    function submit() {
      if (!text.value.trim()) return;
      c.send(room, text.value, st.to[room]);
      st.draft[room] = '';
      text.value = '';
      if (st.to[room]) { st.to[room] = null; quote.remove(); }
      settled = stuck = true;
      grow();
    }
    const quote = to && h('div.reply', icon('reply', 18), h('span.row-t', h('b', `Réponse à ${to.name}`), h('small', to.text)), iconBtn('x', 'Ne plus répondre à ce message', () => { st.to[room] = null; quote.remove(); }));
    mount(bar, quote, h('div.write', text, send));
    requestAnimationFrame(grow);
  }

  /* ----- Vie de l'écran ----- */

  const body = [box, h('div.composer-w', down, bar)];
  const stops = [c.onChat(() => live(draw)), subscribe(() => live(follow))];
  function follow() {
    const now = c.rooms().map((r) => r.id);
    if (state.refused.chat || !now.includes(room)) { go('discussion', { replace: true }); return; }
    // App ouverte par une notification : l'écran arrive avant la liste des équipes, donc avant le bon salon
    if (!touched && now.join() !== offer) { refresh(); return; }
    drawTabs();
    drawBar(false);
  }
  function leave() {
    stops.forEach((x) => x());
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', keep);
    document.removeEventListener('visibilitychange', onVisible);
    size.disconnect();
  }
  let born = false;
  function live(fn) {
    if (list.isConnected) { born = true; fn(); } else if (born) leave();
  }
  const onScroll = () => live(() => {
    const now = window.innerHeight + window.scrollY >= page().scrollHeight - 60;
    if (now) sure = shape();
    if (now === stuck) return;
    // Le clavier s'ouvre ou se ferme : la page a changé de taille, la personne n'a rien fait défiler
    if (stuck && sure !== shape()) { bottom(); return; }
    stuck = now;
    drawDown();
  });
  const keep = () => live(() => { if (stuck) bottom(); }); // clavier qui s'ouvre, champ qui grandit
  const onVisible = () => live(() => { if (!document.hidden) c.markRead(room); });
  const onTouch = () => { settled = touched = true; };
  const size = new ResizeObserver(keep);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', keep);
  document.addEventListener('visibilitychange', onVisible);
  for (const e of ['touchmove', 'wheel']) box.addEventListener(e, onTouch, { passive: true });
  size.observe(document.body); // la liste, le champ, mais aussi la barre du bas et celle du vocal, qui partent et reviennent

  drawTabs();
  drawBar();
  return { title: 'Discussion', live: false, sub: tabs, body, shown: () => { born = true; draw(); } };
}

/* ---------- Ailleurs dans l'app ---------- */

const preview = (m) => (m ? `${mine(m) ? 'Toi' : nameOf(m)} : ${m.text.replace(/\s+/g, ' ')}` : '');

// Accueil : les salons où des messages attendent
export function chatCard() {
  const items = c.followed().map((r) => ({ ...r, n: c.unread(r.id) })).filter((r) => r.n);
  if (!items.length) return null;
  return h('div.rows', items.map((r) => row({
    lead: r.id === 'club' ? h('span.vlead', icon('chat')) : teamLogo(team(r.id), 42), title: `Discussion · ${roomName(r.id)}`, sub: preview(c.last(r.id)),
    href: link(`discussion/${r.id}`), end: [tag(badge(r.n), 'red'), icon('right', 18)],
  })));
}

export const chatLine = () => {
  const n = c.unreadAll();
  const latest = c.followed().map((r) => c.last(r.id)).filter(Boolean).sort((a, b) => b.createdAt - a.createdAt)[0];
  return { sub: n ? f.plural(n, 'nouveau message', 'nouveaux messages') : preview(latest) || 'Écrire à ton équipe ou à tout le club', n };
};
