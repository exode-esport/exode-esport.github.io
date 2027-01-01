// Briques d'interface communes à tous les écrans.
import { h, mount } from '../core/dom.js';
import { icon, laneIcon } from '../core/icons.js';
import { champ, champName, headOf, searchChampions, CHAMP_TAGS } from '../core/champions.js';
import { itemCell, itemName } from '../core/game-data.js';
import { initials, fold, look } from '../core/format.js';
import { laneOf } from '../core/constants.js';
import * as web from '../core/web.js';
import { onlineConfig } from '../core/backend.js';

/* ---------- Boutons et champs ---------- */

export function btn(label, { icon: ic, kind = '', small, block, onclick, disabled, submit, title, cls } = {}) {
  const el = h('button.btn', { class: [kind && `btn-${kind}`, small && 'btn-s', block && 'btn-block', cls], onclick, disabled, title },
    ic && icon(ic, small ? 16 : 20), label && h('span', label));
  if (submit) el.type = 'submit';
  return el;
}

export function iconBtn(name, label, onclick, { badge, kind = '' } = {}) {
  return h('button.ibtn', { class: kind, onclick, 'aria-label': label, title: label }, icon(name), badge ? h('b.badge', badge > 9 ? '9+' : badge) : null);
}

export function chips(options, value, onChange, { label = 'Filtrer', wrap } = {}) {
  return h('div.chips', { class: wrap && 'chips-wrap', role: 'group', 'aria-label': label },
    options.map((o) => h('button.chip', {
      class: o.id === value && 'on', 'aria-pressed': String(o.id === value), onclick: () => onChange(o.id),
    }, o.icon, o.color && h('i.dot', { style: { background: o.color } }), h('span', o.label), o.count != null && h('small', String(o.count)))));
}

export function segment(options, value, onChange, label = 'Affichage') {
  return h('div.segment', { role: 'group', 'aria-label': label },
    options.map((o) => h('button', { class: o.id === value && 'on', 'aria-pressed': String(o.id === value), onclick: () => onChange(o.id) }, o.label)));
}

let fieldId = 0;
export function field(label, control, { hint, half } = {}) {
  const target = control.matches?.('input,select,textarea') ? control : control.querySelector?.('input,select,textarea');
  if (target && !target.id) { fieldId += 1; target.id = `f${fieldId}`; }
  return h('div.field', { class: half && 'half' }, h('label', { for: target?.id }, label), control, hint && h('p.hint', hint));
}

export const input = (props = {}) => h('input.input', { type: 'text', autocomplete: 'off', ...props });
// Case de texte avec des propositions en boutons dessous : la liste du navigateur ne suit pas le style du site
// Par défaut on propose ce qui ressemble à la saisie ; « all » montre toujours tout, avec le choix actuel en évidence
export function withHints(el, options, { max = 4, all } = {}) {
  const box = h('div.chips', { class: all && 'chips-wrap' });
  const draw = () => {
    const typed = fold(el.value);
    const known = options.some((o) => fold(o) === typed);
    const found = all ? options : known ? [] : options.filter((o) => fold(o).includes(typed)).slice(0, max);
    mount(box, found.map((o) => h('button.chip', { type: 'button', class: fold(o) === typed && 'on', onclick: () => { el.value = o; el.dispatchEvent(new Event('input', { bubbles: true })); } }, o)));
    box.hidden = !found.length;
  };
  el.addEventListener('input', draw);
  draw();
  return h('div', { style: { display: 'grid', gap: '9px' } }, el, box);
}
export const area = (props = {}) => h('textarea.input', { rows: 4, ...props });

export const select = (options, value, onChange, props = {}) => h('select.input', {
  ...props, value: value ?? '', onchange: (e) => onChange?.(e.target.value),
}, options.map((o) => h('option', { value: o.id }, o.label)));

export function toggle(label, value, onChange, { hint, disabled } = {}) {
  const box = h('input', { type: 'checkbox', role: 'switch', checked: !!value, disabled, onchange: (e) => onChange(e.target.checked, e.target) });
  return h('label.toggle', { class: disabled && 'off' }, h('span.toggle-txt', h('b', label), hint && h('small', hint)), box, h('i.switch', { 'aria-hidden': 'true' }));
}

// Champ numérique : rend null quand il est vide, jamais 0 par défaut
export function numInput(value, onChange, { label, max = 999999, dec, cls = '' } = {}) {
  return h('input.input.num', {
    class: cls, type: 'text', inputmode: dec ? 'decimal' : 'numeric', 'aria-label': label, title: label, autocomplete: 'off', enterkeyhint: 'next',
    value: value ?? '',
    onfocus: (e) => e.target.select(),
    oninput: (e) => {
      const t = e.target.value.replace(',', '.').replace(dec ? /[^\d.]/g : /\D/g, '');
      if (t !== e.target.value) e.target.value = t;
      const v = t === '' ? null : Number(t);
      onChange(v === null || Number.isNaN(v) ? null : Math.min(max, v));
    },
    onkeydown: (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const all = [...document.querySelectorAll('.num')].filter((x) => x.offsetParent);
      const nxt = all[all.indexOf(e.target) + 1];
      if (nxt) nxt.focus(); else e.target.blur();
    },
  });
}

/* ---------- Blocs ---------- */

export const section = (title, action, ...kids) => h('section.sec', title && h('header.sec-h', h('h2', title), action), ...kids);
export const card = (props, ...kids) => h('div.card', props, ...kids);

// Deux colonnes sur un grand écran. Sur un téléphone il n'y en a qu'une, et les blocs s'y suivent dans l'ordre où ils sont donnés.
// blocks : [['a' ou 'b', contenu]…], a étant la colonne large. flip : la colonne étroite passe à gauche.
export function split(blocks, { flip } = {}) {
  const a = h('div.split-a');
  const b = h('div.split-b');
  blocks.forEach(([col, content], i) => {
    for (const el of [content].flat(9)) {
      if (!(el instanceof Node)) continue;
      el.style.order = i;
      (col === 'a' ? a : b).append(el);
    }
  });
  return (a.firstChild || b.firstChild) && h('div.split', { class: [flip && 'flip', !(a.firstChild && b.firstChild) && 'one'] }, flip ? [b, a] : [a, b]);
}
// Fiches côte à côte, autant qu'il en tient dans la largeur
export const deck = (cards, wide = 430) => h('div.deck', { style: { '--card': `${wide}px` } }, cards);

export const empty = (ic, title, text, action) => h('div.empty', h('span.empty-i', icon(ic, 30)), h('h3', title), text && h('p', text), action);

export function row({ lead, title, sub, end, onclick, href, cls = '' }) {
  const kids = [lead, h('span.row-t', h('b', title), sub && h('small', sub)), end && h('span.row-e', end)];
  if (href) return h('a.row', { href, class: cls }, kids);
  return onclick ? h('button.row', { onclick, class: cls }, kids) : h('div.row', { class: cls }, kids);
}

export const tile = (label, value, { sub, tone } = {}) => h('div.tile', { class: tone }, h('span.tile-l', label), h('strong.tile-v', { class: String(value).length > 8 && 'long' }, value), sub && h('small', sub));

export function avatar(p, size = 40) {
  const st = { '--sz': `${size}px` };
  if (p?.photo) return h('span.ava', { style: st }, h('img', { src: p.photo, alt: '', width: size, height: size }));
  return h('span.ava', { style: st, 'aria-hidden': 'true' }, initials(p?.name));
}

// Logo d'une équipe, ou son tag à ses couleurs
export function teamLogo(t, size = 44) {
  if (t?.logo) return avatar({ photo: t.logo }, size);
  return h('span.ava.club', { style: { '--sz': `${size}px`, '--tc': t?.color || 'var(--ink-3)' }, 'aria-hidden': 'true' }, (t?.tag || initials(t?.name)).slice(0, 4));
}

export function champIcon(id, size = 36, { dim, add } = {}) {
  const box = h('span.champ', { class: [!id && 'none', dim && 'dim'], style: { '--sz': `${size}px` }, title: id ? champName(id) : 'Aucun champion' });
  if (!id) return mount(box, icon(add ? 'plus' : 'minus', Math.round(size * (add ? 0.5 : 0.35))));
  const head = headOf(id, size);
  return mount(box, head ? h('i', { style: head, role: 'img', 'aria-label': champName(id) }) : h('em', initials(champName(id)))); // pas encore de tête : ses initiales
}

// Objets d'un joueur à la fin d'une partie, lus sur la capture
export const gear = (p, size = 24) => p.items?.length > 0 && h('span.gear', { role: 'img', 'aria-label': `Objets : ${p.items.map(itemName).join(', ')}` }, p.items.map((id) => itemIcon(id, size)));

export function itemIcon(id, size = 32, { dim } = {}) {
  const at = itemCell(id, size);
  return h('span.item', { class: dim && 'dim', style: { '--sz': `${size}px` }, title: itemName(id) }, at ? h('i', { style: at, role: 'img', 'aria-label': itemName(id) }) : h('em', initials(itemName(id))));
}

export const lane = (id, size = 18) => (laneOf(id) ? h('span.lane', { title: laneOf(id).long }, laneIcon(id, size, laneOf(id).long)) : null);
export const tag = (text, tone = '') => h('span.tag', { class: tone }, text);

/* ---------- Fenêtres ---------- */

const layers = [];
const host = () => document.getElementById('layer');

export const hasLayer = () => layers.length > 0;
export function closeTop() {
  const l = layers[layers.length - 1];
  if (!l) return false;
  l.close();
  return true;
}
export function closeAllLayers() { while (closeTop()); }

document.addEventListener('keydown', (e) => {
  const l = layers[layers.length - 1];
  if (!l) return;
  if (e.key === 'Escape') { e.preventDefault(); l.close(); return; }
  if (e.key !== 'Tab') return;
  const f = [...l.el.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent);
  if (!f.length) return;
  const first = f[0];
  const last = f[f.length - 1];
  if (e.shiftKey && (document.activeElement === first || !l.el.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (document.activeElement === last || !l.el.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
});

// modal : toucher à côté ne ferme pas, pour ne pas perdre un formulaire rempli
export function sheet({ title, body, foot, tall, modal, onClose, cls = '' }) {
  const back = document.activeElement;
  const content = h('div.sheet-b', body);
  const footer = h('footer.sheet-f', foot);
  if (!foot) footer.hidden = true;
  const panel = h('div.sheet', { class: [tall && 'tall', cls], role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
    h('header.sheet-h', h('h2', title), iconBtn('x', 'Fermer', () => layer.close())), content, footer);
  const el = h('div.scrim', { onclick: (e) => { if (e.target === el && !modal) layer.close(); } }, panel);
  const layer = {
    el, content,
    foot(node) { mount(footer, node); footer.hidden = !node; },
    close(result) {
      const i = layers.indexOf(layer);
      if (i < 0) return;
      layers.splice(i, 1);
      watch?.destroy();
      el.remove();
      document.body.classList.toggle('locked', layers.length > 0);
      if (back?.isConnected) back.focus({ preventScroll: true });
      onClose?.(result);
    },
  };
  // Bouton retour d'Android : il ferme la fenêtre au lieu de quitter la page
  const watch = window.CloseWatcher ? new CloseWatcher() : null;
  if (watch) watch.onclose = () => layer.close();
  layers.push(layer);
  host().append(el);
  document.body.classList.add('locked');
  panel.focus({ preventScroll: true });
  return layer;
}

export const ask = ({ title, text, ok = 'Confirmer', cancel = 'Annuler', danger }) => new Promise((resolve) => {
  let answer = false;
  const l = sheet({
    title, cls: 'small', body: typeof text === 'string' ? h('p.lead', text) : text, onClose: () => resolve(answer),
    foot: [btn(cancel, { onclick: () => l.close() }), btn(ok, { kind: danger ? 'danger' : 'red', onclick: () => { answer = true; l.close(); } })],
  });
});

export const menu = (title, items) => {
  const l = sheet({
    title, cls: 'small',
    body: h('div.menu', items.filter(Boolean).map((it) => h('button.menu-i', { class: it.danger && 'danger', onclick: () => { l.close(); it.run(); } }, icon(it.icon), h('span', it.label)))),
  });
  return l;
};

export function toast(text, { kind = '', action, ms = 3800 } = {}) {
  const box = document.getElementById('toasts');
  while (box.children.length > 2) box.firstChild.remove();
  const el = h('div.toast', { class: kind }, icon(kind === 'bad' ? 'warn' : kind === 'good' ? 'check' : 'info', 20), h('span', text),
    action && h('button', { onclick: () => { el.remove(); action.run(); } }, action.label));
  box.append(el);
  setTimeout(() => el.remove(), action ? Math.max(ms, 6500) : ms);
  return el;
}

// L'envoyer à quelqu'un depuis un téléphone ; le copier depuis un ordinateur
export async function shareText(title, text) {
  if (!(await web.share(title, text))) copyText(text, 'Copié : colle-le où tu veux');
}

export async function copyText(text, what = 'Copié') {
  const done = await web.copy(text);
  toast(done ? what : 'Copie impossible', { kind: done ? 'good' : 'bad' });
}

// Publier les règles de la base se fait dans Firebase : le site donne le texte et ouvre la bonne page
export const rulesSteps = () => h('ol.steps',
  h('li', h('div.stack', 'Copie les règles de la base.', h('div', btn('Copier les règles', { icon: 'copy', small: true, onclick: async () => {
    const r = await fetch('firestore.rules').catch(() => null);
    if (r?.ok) copyText(await r.text(), 'Règles copiées');
    else toast('Copie impossible', { kind: 'bad' });
  } })))),
  h('li', h('div.stack', 'Ouvre la page des règles, avec le compte Google qui a créé la base.', h('div', btn('Ouvrir Firebase', { icon: 'external', small: true, onclick: () => web.openUrl(`https://console.firebase.google.com/project/${onlineConfig().projectId}/firestore/rules`) })))),
  h('li', h('div', 'Efface tout le texte de la page, colle celui que tu as copié, puis touche « Publier ».')));

/* ---------- Choix d'un champion ---------- */

// Rend une promesse : id choisi, liste d'ids (multi) ou undefined si fermé sans choisir
export const pickChampion = ({ title = 'Choisir un champion', multi, value, max = 10, suggest = [], suggestTitle = 'Souvent joués', taken = [] } = {}) => new Promise((resolve) => {
  let out;
  let q = '';
  let tagSel = '';
  const chosen = new Set(multi ? value || [] : []);
  const grid = h('div.champ-grid');
  const head = h('div');

  const cell = (c) => h('button.champ-c', {
    class: [(multi ? chosen.has(c.id) : value === c.id) && 'on', taken.includes(c.id) && 'taken'],
    'aria-pressed': String(multi ? chosen.has(c.id) : value === c.id),
    onclick: () => {
      if (!multi) { out = c.id; l.close(); return; }
      if (chosen.has(c.id)) chosen.delete(c.id);
      else if (chosen.size < max) chosen.add(c.id);
      else toast(`${max} champions maximum`);
      draw();
    },
  }, champIcon(c.id, 52), h('small', c.name));

  function draw() {
    const found = searchChampions(q, tagSel);
    const sug = !q && !tagSel ? suggest.map(champ).filter(Boolean) : [];
    mount(grid,
      sug.length ? [h('h4.grid-h', suggestTitle), ...sug.map(cell), h('h4.grid-h', 'Tous les champions')] : null,
      found.length ? found.map(cell) : h('p.muted.grid-h', `Aucun champion ne correspond à « ${q} ».`));
    mount(head, chips([{ id: '', label: 'Tous' }, ...CHAMP_TAGS], tagSel, (t) => { tagSel = t; draw(); }, { label: 'Classe' }));
    if (multi) l?.foot(foot()); // seulement le bas : reconstruire la fenêtre fermerait le clavier à chaque lettre
  }
  const search = input({ placeholder: 'Rechercher…', type: 'search', 'aria-label': 'Rechercher un champion', oninput: (e) => { q = e.target.value; draw(); } });
  const body = h('div', h('div.sticky', h('div.searchbox', icon('search', 18), search), head), grid);
  const foot = () => (multi ? [btn('Vider', { onclick: () => { chosen.clear(); draw(); } }), btn(`Valider (${chosen.size})`, { kind: 'red', onclick: () => { out = [...chosen]; l.close(); } })]
    : value ? btn('Retirer le champion', { icon: 'x', onclick: () => { out = null; l.close(); } }) : null);
  let l = null;
  l = sheet({ title, body, foot: foot(), tall: true, cls: 'mid', onClose: () => resolve(out) });
  draw();
});

/* ---------- Choix dans une liste ---------- */

export const pickFrom = ({ title, items, value, multi, search, none }) => new Promise((resolve) => {
  let out;
  let q = '';
  const chosen = new Set(multi ? value || [] : []);
  const box = h('div.menu');
  function draw() {
    const f = look(q);
    const list = items.filter((i) => !f || look(`${i.label} ${typeof i.sub === 'string' ? i.sub : ''}`).includes(f));
    mount(box, none && !f && !multi ? h('button.menu-i', { onclick: () => { out = null; l.close(); } }, icon('x'), h('span', none)) : null,
      list.map((i) => h('button.menu-i', {
        class: (multi ? chosen.has(i.id) : i.id === value) && 'on', 'aria-pressed': String(multi ? chosen.has(i.id) : i.id === value),
        onclick: () => {
          if (!multi) { out = i.id; l.close(); return; }
          if (chosen.has(i.id)) chosen.delete(i.id); else chosen.add(i.id);
          draw();
        },
      }, i.lead, h('span', i.label, i.sub && h('small', i.sub)), (multi ? chosen.has(i.id) : i.id === value) && icon('check', 20))),
      !list.length && h('p.muted', 'Rien à afficher.'));
  }
  const l = sheet({
    title, tall: items.length > 8, onClose: () => resolve(out),
    body: h('div', search && h('div.searchbox', icon('search', 18), input({ type: 'search', placeholder: 'Rechercher…', oninput: (e) => { q = e.target.value; draw(); } })), box),
    foot: multi ? btn('Valider', { kind: 'red', block: true, onclick: () => { out = [...chosen]; l.close(); } }) : null,
  });
  draw();
});

/* ---------- Images ---------- */

// Réduit une photo avant de l'enregistrer : quelques Ko suffisent pour une vignette
export async function shrinkImage(blob, { size = 192, square = true, quality = 0.82, type = 'image/webp' } = {}) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const side = Math.min(bmp.width, bmp.height);
  const [sx, sy, sw, sh] = square ? [(bmp.width - side) / 2, (bmp.height - side) / 2, side, side] : [0, 0, bmp.width, bmp.height];
  const k = Math.min(1, size / Math.max(sw, sh));
  const cv = document.createElement('canvas');
  cv.width = Math.round(sw * k);
  cv.height = Math.round(sh * k);
  const cx = cv.getContext('2d');
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(bmp, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  bmp.close();
  return cv.toDataURL(type, quality);
}

// Laisse choisir des fichiers. Le champ reste dans la page le temps du choix : sinon Safari peut l'oublier et ne jamais répondre.
export const chooseFiles = (accept, multiple = false) => new Promise((resolve) => {
  const end = (files) => { f.remove(); resolve(files); };
  const f = h('input', { type: 'file', accept, multiple, hidden: true, onchange: () => end([...f.files]), oncancel: () => end([]) });
  document.body.append(f);
  f.click();
});
export const chooseImages = () => chooseFiles('image/*', true);
export const chooseImage = async () => (await chooseFiles('image/*'))[0] || null;
