// Vidéos : l'onglet qui les réunit toutes, le lecteur de la page d'un match, et l'ajout d'une vidéo (fichier : voir upload.js, ou lien).
import { h, mount, uid } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, matches, watched, matchOf, team, can } from '../core/store.js';
import { readLink } from '../core/links.js';
import { videosOf, allVideos, writeVideos as write } from '../core/videos.js';
import { linked } from '../core/youtube.js';
import { visit } from '../core/showcase.js';
import * as f from '../core/format.js';
import * as web from '../core/web.js';
import { btn, iconBtn, chips, segment, deck, empty, field, input, withHints, champIcon, row, sheet, menu, ask, toast, pickFrom, toggle } from '../ui/kit.js';
import { go, link, ui } from '../app.js';
import { LANES } from '../core/constants.js';
import { teamBar, matchTypes, typeLabel, resultWord, sideNames } from './common.js';
import { filePart } from './upload.js';

const partName = (m, v) => (v.game !== null && m.games?.length > 1 ? `Partie ${v.game + 1}` : '');
const heading = (m) => (m.watch ? sideNames(m).join(' – ') : `${resultWord(m)} contre ${m.opp?.name || 'Adversaire inconnu'}`);
const mayEdit = (m) => can('matches', m.teamId || '');

// Image de la vidéo ; sinon, les champions de la partie
function poster(m, v) {
  const k = readLink(v.url);
  const five = LANES.flatMap((l) => (m.games?.[v.game ?? 0]?.p || []).filter((p) => p.lane === l.id && p.champ).slice(0, 1));
  return h('span.poster', h('span.champs', five.map((p) => champIcon(p.champ, 40))),
    // YouTube répond par une petite image grise quand la vidéo n'existe plus
    k?.thumb && h('img', { src: k.thumb, alt: '', loading: 'lazy', decoding: 'async', onerror: (e) => e.target.remove(), onload: (e) => { if (e.target.naturalWidth < 200) e.target.remove(); } }),
    h('i.play', icon(k?.src ? 'play' : 'external', 30)));
}

/* ---------- L'onglet ---------- */

export function Videos(_, { refresh }) {
  const st = ui('videos', { type: '', show: 24 });
  const all = allVideos(state.team);
  const used = matchTypes().filter((t) => all.some((x) => x.m.type === t.id));
  if (st.type && !used.some((t) => t.id === st.type)) st.type = '';
  const shown = all.filter((x) => !st.type || x.m.type === st.type);
  const write = can('matches');
  return {
    title: 'Vidéos', wide: true,
    actions: state.club?.youtube && btn('Notre chaîne', { small: true, icon: 'external', onclick: () => web.openUrl(state.club.youtube) }),
    fab: write ? { label: 'Vidéo', run: addTo } : null,
    body: [
      teamBar(),
      used.length > 1 && chips([{ id: '', label: 'Toutes' }, ...used], st.type, (v) => { st.type = v; refresh(); }, { label: 'Type de match' }),
      shown.length ? deck(shown.slice(0, st.show).map(({ m, v }) => h('a.film', { href: link(`video/${m.id}/${v.id}`) }, poster(m, v),
        h('b', heading(m)),
        h('small', [v.name, partName(m, v), typeLabel(m.type), f.day(m.at), !state.team && team(m.teamId)?.name].filter(Boolean).join(' · ')))), 330)
        : empty('video', 'Aucune vidéo', write ? 'Ajoute une vidéo : elle se regardera ici et dans la page de son match.' : 'Les vidéos des matchs apparaîtront ici.',
          write && btn('Ajouter une vidéo', { kind: 'red', icon: 'plus', onclick: addTo })),
      shown.length > st.show && btn('Afficher plus', { block: true, onclick: () => { st.show += 24; refresh(); } }),
    ],
  };
}

async function addTo() {
  const all = [...matches(state.team), ...(state.team ? [] : watched())].filter(mayEdit).sort((a, b) => (b.at || 0) - (a.at || 0));
  if (!all.length) { toast('Enregistre d’abord le match, puis ajoute sa vidéo'); return; }
  const id = await pickFrom({
    title: 'De quel match ?', search: all.length > 8,
    items: all.map((m) => ({ id: m.id, label: heading(m), sub: [typeLabel(m.type), f.day(m.at), team(m.teamId)?.name].filter(Boolean).join(' · ') })),
  });
  if (id) videoSheet(matchOf(id));
}

/* ---------- Dans la page d'un match ---------- */

// Lecteur et liste des vidéos du match. want : vidéo à lancer tout de suite. on.play : une vidéo démarre, il ne faut plus redessiner la page
// (elle repartirait du début) ; on.game : la vidéo choisie est celle d'une autre partie ; on.change : la liste a changé.
export function films(m, { want, game, on }) {
  const all = videosOf(m);
  const screen = h('div.screen');
  const list = h('div.rows');
  let cur = all.find((v) => v.id === want) || all.find((v) => v.game === game) || all.find((v) => v.game === null) || all[0];
  let playing = false;

  function show(play) {
    const k = readLink(cur.url);
    playing = !!(play && k?.src);
    screen.classList.toggle('tall', !!k?.tall);
    mount(screen, playing
      // YouTube refuse de lire une vidéo sans savoir quel site la montre : seule l'adresse du site lui est donnée, jamais la page
      ? h('iframe', { src: k.src, title: `Vidéo : ${heading(m)}`, allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' })
      : h('button', { 'aria-label': `Lire la vidéo${partName(m, cur) ? ` de la ${partName(m, cur).toLowerCase()}` : ''}`, onclick: () => choose(cur) }, poster(m, cur)));
    if (playing) on.play();
    mount(list, all.map((v) => {
      const x = readLink(v.url);
      return h('div.film-r', { class: v === cur && 'on' },
        row({ lead: h('span.vlead', icon(x?.src ? 'play' : 'external', 20)), title: v.name || partName(m, v) || 'Tout le match', sub: [v.name && partName(m, v), x?.name, x?.at && `à partir de ${f.duration(x.at)}`, visit().on && v.show && 'montrée aux visiteurs'].filter(Boolean).join(' · '), onclick: () => choose(v) }),
        iconBtn('more', `Options de la vidéo ${v.name || partName(m, v)}`.trim(), () => options(v)));
    }));
  }
  function choose(v) {
    const k = readLink(v.url);
    if (!k?.src) { if (k) web.openUrl(k.url); return; }
    cur = v;
    if (v.game !== null) on.game(v.game);
    show(true);
  }
  const options = (v) => menu(v.name || partName(m, v) || 'Vidéo du match', [
    { icon: 'external', label: `Ouvrir sur ${readLink(v.url)?.name || 'son site'}`, run: () => web.openUrl(readLink(v.url)?.url || '') },
    { icon: 'copy', label: 'Copier le lien', run: async () => { toast(await web.copy(v.url) ? 'Lien copié' : 'Copie impossible'); } },
    mayEdit(m) && visit().on && !m.watch && { icon: 'globe', label: v.show ? 'Ne plus montrer aux visiteurs' : 'Montrer aux visiteurs', run: () => { write(m, (l) => l.map((x) => (x.id === v.id ? { ...x, show: !v.show } : x))); toast(v.show ? 'Vidéo retirée de la page visiteurs' : 'Vidéo montrée sur la page visiteurs', { kind: 'good' }); on.change(); } },
    mayEdit(m) && { icon: 'edit', label: 'Modifier', run: () => videoSheet(m, { old: v, done: on.change }) },
    mayEdit(m) && { icon: 'trash', label: 'Retirer du match', danger: true, run: async () => {
      if (!(await ask({ title: 'Retirer cette vidéo ?', text: `Elle disparaîtra du site. Le fichier, lui, reste sur ${readLink(v.url)?.name || 'son site'}.`, ok: 'Retirer', danger: true }))) return;
      write(m, (l) => l.filter((x) => x.id !== v.id));
      on.change();
    } },
  ]);
  show(!!want && cur.id === want);
  return {
    el: h('div.stack', screen, list),
    // La personne regarde les chiffres d'une autre partie : sa vidéo s'affiche, sauf si celle du match entier est en route
    game(i) {
      const v = all.find((x) => x.game === i);
      if (!v || v === cur || (playing && cur.game === null)) return;
      cur = v;
      show(false);
    },
  };
}

export const addVideo = (m, game, done) => mayEdit(m) && btn('Ajouter une vidéo', { icon: 'video', block: true, onclick: () => videoSheet(m, { game, done }) });

/* ---------- Ajouter ou modifier ---------- */

// way : 'file', la vidéo est dans cet appareil et part d'ici sur YouTube ; 'link', elle est déjà en ligne
function videoSheet(m, { old, game = null, done } = {}) {
  const both = !old && state.mode === 'online' && (linked() || can('club')); // un admin peut relier YouTube depuis ici
  let way = both ? 'file' : 'link';
  const tabs = h('div');
  const zone = h('div');
  const l = sheet({ title: old ? 'Modifier la vidéo' : 'Ajouter une vidéo', modal: true, body: h('div.stack-l', h('p.muted', [heading(m), f.day(m.at)].join(' · ')), both && tabs, zone) });
  const close = () => l.close();
  const draw = () => {
    if (both) mount(tabs, segment([{ id: 'file', label: 'Depuis mes fichiers' }, { id: 'link', label: 'Avec un lien' }], way, (v) => { way = v; draw(); }, 'Où est la vidéo'));
    const { body, foot } = way === 'file' ? filePart(m, { game: m.games?.length > 1 ? game : null, close }) : linkPart(m, { old, game, done, close });
    mount(zone, body);
    l.foot(foot);
  };
  draw();
}

function linkPart(m, { old, game, done, close }) {
  const several = m.games?.length > 1;
  const d = { url: old?.url || '', name: old?.name || '', game: old ? old.game : several ? game : null, show: !!old?.show };
  const hint = h('p.hint');
  const url = input({ type: 'url', inputmode: 'url', value: d.url, placeholder: 'https://youtu.be/…', autocapitalize: 'off', spellcheck: 'false', oninput: (e) => { d.url = e.target.value; tell(); } });
  function tell() {
    const k = readLink(d.url);
    hint.textContent = !d.url.trim() ? 'YouTube, Google Drive, Twitch ou Streamable.' : !k ? 'Colle le lien entier de la vidéo.'
      : k.src ? `${k.name} : elle se lira dans le site${k.at ? `, à partir de ${f.duration(k.at)}` : ''}.` : 'Ce lien-là ne se lit pas dans le site : il s’ouvrira dans un autre onglet.';
  }
  tell();
  const part = h('div');
  const drawPart = () => mount(part, chips([{ id: null, label: 'Tout le match' }, ...m.games.map((_, i) => ({ id: i, label: `Partie ${i + 1}` }))], d.game, (v) => { d.game = v; drawPart(); }, { label: 'Partie filmée', wrap: true }));
  if (several) drawPart();
  const us = (m.games || []).flatMap((g) => g.p || []).map((p) => p.pid && state.data.people.get(p.pid)?.name).filter(Boolean);
  return {
    body: h('div.stack-l',
      h('div.stack', field('Lien de la vidéo', url), hint,
        h('div', btn('Coller', { small: true, icon: 'copy', onclick: async () => {
          const t = (await web.paste()).trim();
          if (!t) { toast('Colle le lien avec un appui long dans la case'); return; }
          url.value = d.url = t;
          tell();
        } }))),
      several && h('div.field', h('b.label', 'Elle montre'), part),
      field('Nom', withHints(input({ value: d.name, maxlength: 60, placeholder: 'Facultatif', oninput: (e) => { d.name = e.target.value; } }), [...new Set(us)].map((n) => `Vue de ${n}`), { max: 5 }), { hint: 'Utile s’il y a plusieurs vidéos du même match.' }),
      visit().on && !m.watch && toggle('Montrer aux visiteurs', d.show, (v) => { d.show = v; }, { hint: 'Elle apparaîtra sur la page visiteurs, que tout le monde peut voir.' }),
      !linked() && h('details.help', h('summary', 'Ma vidéo est encore sur mon téléphone ou mon PC'),
        h('ol.steps',
          h('li', h('div.stack', 'Envoie-la sur YouTube, avec l’app ou le site. Au-delà de 15 minutes, YouTube te demande une seule fois de confirmer ton compte.', h('div', btn('Ouvrir YouTube', { small: true, icon: 'external', onclick: () => web.openUrl('https://www.youtube.com/upload') })))),
          h('li', h('div', 'Dans « Visibilité », choisis « Non répertoriée » : seuls ceux qui ont le lien la verront.')),
          h('li', h('div', 'Copie son lien et colle-le ici.'))))),
    foot: [btn('Annuler', { onclick: close }), btn('Enregistrer', { kind: 'red', onclick: () => {
      const k = readLink(d.url);
      if (!k) { toast('Colle le lien entier de la vidéo', { kind: 'bad' }); url.focus(); return; }
      const v = { id: old?.id || uid(), url: k.url, name: d.name.trim(), game: d.game, show: d.show };
      write(m, (all) => (old ? all.map((x) => (x.id === old.id ? v : x)) : [...all, v]));
      close();
      toast(old ? 'Vidéo modifiée' : 'Vidéo ajoutée au match', { kind: 'good', action: old || done ? null : { label: 'Voir', run: () => go(`video/${m.id}/${v.id}`) } });
      done?.();
    } })],
  };
}
