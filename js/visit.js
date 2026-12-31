// Page visiteurs : ce que l'équipe montre à tout le monde, sans compte.
// Elle ne lit qu'un document de la base (public/site), que l'espace membres tient à jour (voir core/showcase.js).
import { FIREBASE } from './config.js';
import { h, mount } from './core/dom.js';
import { icon, emblem, banner } from './core/icons.js';
import { LANES, laneOf } from './core/constants.js';
import { readLink } from './core/links.js';
import { pref } from './core/kv.js';
import * as f from './core/format.js';

const FIRST = 6; // résultats montrés d'emblée, par équipe
const LONG = 3 * 36e5; // un match commencé reste annoncé le temps d'être joué
const app = document.getElementById('app');

/* ---------- Lecture ---------- */

// Valeur telle que la base l'écrit → valeur simple
const plain = (v) => (v.mapValue ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, plain(x)]))
  : v.arrayValue ? (v.arrayValue.values || []).map(plain)
    : 'integerValue' in v ? Number(v.integerValue) : v.stringValue ?? v.doubleValue ?? v.booleanValue ?? v.timestampValue ?? null);

// Rend la page, ou null si elle n'est pas ouverte
async function read() {
  if (!FIREBASE) return null;
  const { projectId, apiKey, emulator } = FIREBASE;
  const at = emulator ? `http://${emulator.host}:${emulator.port}` : 'https://firestore.googleapis.com';
  const r = await fetch(`${at}/v1/projects/${projectId}/databases/(default)/documents/public/site?key=${apiKey}`, { cache: 'no-store', signal: AbortSignal.timeout(9000) });
  if (r.status === 403 || r.status === 404) return null; // règles pas encore publiées, ou page jamais ouverte
  if (!r.ok) throw new Error(`Base : ${r.status}`);
  const d = plain({ mapValue: await r.json() });
  return d.on && d.page?.club ? d.page : null;
}

/* ---------- Morceaux ---------- */

const SITES = { 'youtube.com': 'YouTube', 'youtu.be': 'YouTube', 'discord.gg': 'Discord', 'discord.com': 'Discord', 'tiktok.com': 'TikTok', 'instagram.com': 'Instagram', 'x.com': 'X', 'twitter.com': 'X', 'twitch.tv': 'Twitch' };
function site(url) {
  try { const u = new URL(url); const host = u.hostname.replace(/^(www|m)\./, ''); return u.protocol === 'https:' ? { url: u.href, name: SITES[host] || host } : null; } catch { return null; }
}
const tint = (c) => ({ '--tc': /^#[0-9a-f]{6}$/i.test(c || '') ? c : 'var(--silver)' });
const inside = () => h('a.cut.in', { href: './#/accueil' }, 'Espace membres');
const part = (id, title, ...kids) => h('section.v-part', { id, 'aria-label': title }, h('h2', title), kids);
const WORD = { win: 'Victoire', loss: 'Défaite', draw: 'Égalité' };
const points = (r) => r.score?.join('–') || ''; // parties gagnées par chacun, nous d'abord

function draw(page) {
  const club = page.club;
  const teams = page.teams || [];
  const nameOf = (id) => teams.find((t) => t.id === id)?.name || club.name;
  const colorOf = (id) => teams.find((t) => t.id === id)?.color;
  const next = (page.next || []).filter((e) => e.at > Date.now() - LONG);
  const results = page.results || [];
  const soon = (e) => h('span.soon', { data: { at: String(e.at) } }, f.countdown(e.at));

  /* Prochains matchs : le premier en grand, sur une plaque de métal ; les autres en liste */
  const [first, ...others] = next;
  const names = (e) => [h('span', nameOf(e.team)), e.opp ? [h('i', 'contre'), h('span', e.opp)] : h('i', e.title || e.type)];
  const what = (e) => (e.opp || e.title ? e.type : '');
  const day = (e) => { const d = new Date(e.at); return [h('b', String(d.getDate())), h('span', d.toLocaleDateString('fr-FR', { month: 'short' }))]; };
  const plate = first && h('article.plate',
    h('div.plate-d', day(first)),
    h('div.plate-m', h('h3', names(first)), h('p', [f.dayLong(first.at), f.time(first.at), what(first)].filter(Boolean).join(' · '))),
    h('div.plate-c', soon(first)));
  const agenda = others.length > 0 && h('ul.v-next', others.map((e) => h('li', { style: tint(colorOf(e.team)) },
    h('div.date', day(e)), h('div', h('b', names(e)), h('small', [f.dayLong(e.at), f.time(e.at), what(e)].filter(Boolean).join(' · '))), soon(e))));

  /* Vidéos choisies par l'équipe */
  const films = results.flatMap((r) => (r.films || []).map((v) => ({ ...v, r, k: readLink(v.url) }))).filter((v) => v.k);
  function play(v) {
    if (!v.k.src) { window.open(v.k.url, '_blank', 'noopener'); return; }
    // YouTube refuse de lire une vidéo sans savoir quel site la montre : seule l'adresse du site lui est donnée
    mount(v.box, h('div.screen', { class: v.k.tall && 'tall' }, h('iframe', { src: v.k.src, title: v.label, allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' })));
    v.box.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  const versus = (r) => [nameOf(r.team), r.opp].filter(Boolean).join(' contre ');
  for (const v of films) {
    v.label = v.name || versus(v.r);
    v.box = h('div', h('button', { 'aria-label': `Lire la vidéo : ${v.label}`, onclick: () => play(v) },
      h('span.poster', h('span.v-ghost', WORD[v.r.r]), v.k.thumb && h('img', { src: v.k.thumb, alt: '', loading: 'lazy', decoding: 'async', onerror: (e) => e.target.remove(), onload: (e) => { if (e.target.naturalWidth < 200) e.target.remove(); } }),
        h('i.play', icon(v.k.src ? 'play' : 'external', 28)))));
  }

  /* Résultats : une colonne par équipe */
  const line = (r) => {
    const film = films.find((v) => v.r === r);
    return h('li.res', { class: r.r },
      h('b', WORD[r.r]), r.score && h('em', points(r)),
      h('div', h('strong', r.opp ? `contre ${r.opp}` : r.type), h('small', [r.opp && r.type, r.comp, f.day(r.at)].filter(Boolean).join(' · '))),
      film && h('button', { 'aria-label': `Voir la vidéo : ${versus(r)}`, onclick: () => play(film) }, icon('play', 20)));
  };
  const columns = [...teams.map((t) => t.id), ''].map((id) => [id, results.filter((r) => (r.team || '') === id)]).filter(([, l]) => l.length).map(([id, l]) => {
    const all = l.map(line);
    const rest = all.slice(FIRST);
    rest.forEach((x) => { x.hidden = true; });
    return h('div.v-col', { style: tint(colorOf(id)) }, h('h3', nameOf(id)), h('ol', all),
      rest.length > 0 && h('button.cut', { onclick: (e) => { rest.forEach((x) => { x.hidden = false; }); e.currentTarget.remove(); } }, `Voir les ${rest.length} précédents`));
  });

  /* Équipes : les titulaires par voie, puis les remplaçants et le staff */
  const roster = teams.filter((t) => t.players?.length || t.staff?.length).map((t) => {
    const main = t.players.filter((p) => !p.sub);
    const subs = t.players.filter((p) => p.sub);
    const order = (p) => LANES.findIndex((l) => l.id === p.lane) + (p.lane ? 0 : 9);
    const people = (title, l) => l.length > 0 && h('p', h('b', title), l.join(', '));
    return h('article.v-team', { style: tint(t.color) }, h('h3', t.name, t.info && h('small', t.info)),
      main.length > 0 && h('ol.five', main.sort((a, b) => order(a) - order(b)).map((p) => h('li',
        /^data:image\//.test(p.photo) ? h('img', { src: p.photo, alt: '' }) : icon(laneOf(p.lane) ? `lane-${p.lane}` : 'user', 150),
        h('div', h('b', p.name), laneOf(p.lane) && h('small', icon(`lane-${p.lane}`, 17), laneOf(p.lane).label))))),
      h('div.v-more', people(subs.length > 1 ? 'Remplaçants' : 'Remplaçant', subs.map((p) => p.name)), people('Staff', (t.staff || []).map((p) => (p.job && p.job !== 'Staff' ? `${p.name} (${p.job.toLowerCase()})` : p.name)))));
  });

  const parts = [
    next.length > 0 && part('matchs', next.length > 1 ? 'Prochains matchs' : 'Prochain match', plate, agenda),
    columns.length > 0 && part('resultats', 'Résultats', h('div.v-cols', columns)),
    films.length > 0 && part('videos', 'Vidéos', h('ul.v-films', films.map((v) => h('li', v.box, h('b', v.label), h('small', [v.name && versus(v.r), `${WORD[v.r.r]} ${points(v.r)}`.trim(), f.day(v.r.at)].filter(Boolean).join(' · ')))))),
    roster.length > 0 && part('equipes', roster.length > 1 ? 'Les équipes' : 'L’équipe', roster),
  ].filter(Boolean);

  mount(app, h('div.visit',
    h('header.v-top', h('a.v-brand', { href: '#haut' }, /^data:image\//.test(club.logo) ? h('img', { src: club.logo, alt: '' }) : emblem(), h('b', club.name)),
      h('nav', { 'aria-label': 'Dans cette page' }, parts.map((x) => h('a', { href: `#${x.id}` }, x.querySelector('h2').textContent))), inside()),
    h('main',
      h('section.v-hero', { id: 'haut', 'aria-label': club.name }, h('h1', banner()), h('p', page.about || 'Équipe Wild Rift'),
        page.links?.length > 0 && h('div.v-links', page.links.map(site).filter(Boolean).map((l) => h('a.cut', { href: l.url, target: '_blank', rel: 'noopener' }, l.name)))),
      parts, !parts.length && h('p.lead.center', 'Les résultats et les prochains matchs arrivent bientôt.')),
    h('footer.v-foot', emblem(), h('p', 'EXODE n’est pas approuvée par Riot Games et ne reflète pas les opinions de Riot Games ni de toute personne impliquée dans la production ou la gestion des propriétés de Riot Games. Riot Games et toutes les propriétés associées sont des marques commerciales ou déposées de Riot Games, Inc.'), h('a.link', { href: 'confidentialite.html' }, 'Confidentialité'), inside())));
  document.title = club.name;
}

function closed() {
  mount(app, h('div.gate', h('div.gate-l', h('h1', banner()), h('h2', 'Page fermée'), h('p', 'Un admin peut l’ouvrir dans Administration, « Page visiteurs ».')), h('a.btn.btn-red', { href: './#/accueil' }, 'Espace membres')));
}

/* ---------- Affichage ---------- */

// Rend faux si la page n'est pas ouverte : le site montre alors la connexion. forced : la dire fermée, au lieu de s'en aller
export async function visit(forced) {
  let kept = pref.get('visite'); // la dernière lue s'affiche tout de suite, puis la base dit si elle a changé
  if (kept) draw(kept); else mount(app, h('div.boot', banner()));
  async function update() {
    const page = await read();
    if (!page) { pref.set('visite', null); return false; }
    if (JSON.stringify(page) !== JSON.stringify(kept) && !app.querySelector('iframe')) { kept = page; pref.set('visite', page); draw(page); }
    return true;
  }
  let open = !!kept;
  try { open = await update(); } catch (e) { console.warn('Page visiteurs', e); }
  if (!open && forced) closed();
  if (!open) return forced;
  let last = Date.now();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 12e4) { last = Date.now(); update().catch(() => {}); } });
  setInterval(() => app.querySelectorAll('.soon').forEach((x) => { x.textContent = f.countdown(Number(x.dataset.at)); }), 3e4);
  return true;
}
