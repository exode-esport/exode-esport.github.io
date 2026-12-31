// Envoi des vidéos depuis les fichiers de l'appareil : le choix, la barre qui suit l'envoi, et le réglage qu'un admin fait une seule fois.
import { h, mount } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, can } from '../core/store.js';
import { saveClub } from '../core/backend.js';
import { videosOf } from '../core/videos.js';
import { visit } from '../core/showcase.js';
import * as yt from '../core/youtube.js';
import * as f from '../core/format.js';
import * as web from '../core/web.js';
import { btn, iconBtn, chips, empty, field, input, area, row, sheet, ask, toast, toggle, chooseFiles, copyText, section, tag } from '../ui/kit.js';
import { go, ui } from '../app.js';
import { typeLabel, sideNames } from './common.js';
import { denied } from './admin.js';

const TERMS = 'https://www.youtube.com/t/terms';
const VERIFY = 'https://www.youtube.com/verify';
const size = (b) => (b < 1e9 ? `${f.int(Math.max(1, b / 1e6))} Mo` : `${f.dec(b / 1e9, 1)} Go`);
const out = (label, url) => h('a.link', { href: url, target: '_blank', rel: 'noopener' }, label);
const failed = (e) => toast(e.friendly || 'Une erreur est survenue. Réessaie.', { kind: 'bad', ms: 8000 });

/* ---------- Vidéos choisies, pas encore envoyées ---------- */

const SEEN_BY = [
  { id: 'unlisted', label: 'Non répertoriée', hint: 'Elle se regarde sur le site, ou avec son lien. Personne ne la trouve en cherchant sur YouTube.' },
  { id: 'public', label: 'Publique', hint: 'Tout le monde peut la trouver sur YouTube.' },
  { id: 'private', label: 'Privée', hint: 'Toi seul pourras la regarder : elle ne se lira pas sur le site pour les autres.' },
];
const plain = (text) => text.replace(/[<>]/g, ''); // YouTube refuse ces deux signes

// match : celui où elles iront. Dans le formulaire d'un nouveau match, il se remplit pendant qu'on les choisit.
export function basket(match) {
  const b = {
    match,
    all: [], // { file, secs, game : rang de la partie ou null pour tout le match, title : null tant qu'on n'y a pas touché }
    privacy: 'unlisted', text: '', kids: false, show: false,
    several: () => b.match.games?.length > 1,
    title(x) {
      const m = b.match;
      return x.title ?? plain([sideNames(m).join(m.watch ? ' – ' : ' contre '), typeLabel(m.type), new Date(m.at).toLocaleDateString('fr-FR'), b.several() && x.game !== null && `Partie ${x.game + 1}`].filter(Boolean).join(' · ')).slice(0, 100);
    },
    named() {
      const all = b.all.every((x) => b.title(x).trim());
      if (!all) toast('Il manque un titre', { kind: 'bad' });
      return all;
    },
    // game : partie qu'on regarde, pour le premier fichier ; les autres vont aux suivantes. changed : appelé quand une durée est connue
    add(files, game, changed) {
      const good = files.filter(yt.isVideo).sort((x, y) => x.lastModified - y.lastModified); // la partie 1 a été filmée avant la 2
      if (good.length < files.length) toast(files.length > 1 ? 'Seules les vidéos sont gardées' : 'Ce fichier n’est pas une vidéo', { kind: 'bad' });
      for (const file of good) {
        const taken = new Set([...videosOf(b.match), ...b.all].map((x) => x.game));
        const next = (b.match.games || []).findIndex((_, i) => !taken.has(i));
        const x = { file, secs: null, game: game !== null && !taken.has(game) ? game : next < 0 ? null : next, title: null };
        b.all.push(x);
        yt.lengthOf(file).then((secs) => { if (secs && b.all.includes(x)) { x.secs = secs; changed(); } });
      }
      if (good.length) yt.prepare().catch(() => {}); // la fenêtre de Google doit pouvoir s'ouvrir dès l'appui sur le bouton
    },
    without(x) { b.all.splice(b.all.indexOf(x), 1); },
    // Une partie du match vient d'être supprimée : sa vidéo part avec elle
    cut(i) { b.all = b.all.filter((x) => x.game !== i).map((x) => (x.game > i ? { ...x, game: x.game - 1 } : x)); },
    send(id) {
      const show = b.show && b.privacy !== 'private' && !b.match.watch;
      yt.send(b.all.map((x) => ({ file: x.file, title: b.title(x).trim(), text: b.text.trim(), privacy: b.privacy, kids: b.kids, to: { match: id, name: '', game: b.several() ? x.game : null, show } })));
      b.all = [];
    },
  };
  return b;
}

const info = (x) => [size(x.file.size), x.secs && f.duration(x.secs)].filter(Boolean).join(' · ');
const tooLong = (x) => x.secs > yt.LONG && h('p.hint', 'Plus de 15 minutes : YouTube la refuse si la chaîne n’a pas été confirmée. C’est à faire une seule fois, sur ', out('youtube.com/verify', VERIFY), '.');
const titleField = (b, x) => field('Titre sur YouTube', input({ value: b.title(x), maxlength: 100, oninput: (e) => { x.title = plain(e.target.value); } }));
const partOf = (b, x, draw) => b.several() && chips([{ id: null, label: 'Tout le match' }, ...b.match.games.map((_, i) => ({ id: i, label: `Partie ${i + 1}` }))], x.game, (v) => { x.game = v; draw(); }, { label: 'Partie filmée', wrap: true });
const fileLine = (b, x, draw) => h('div.spread', h('span.row-t.wrap', h('b', x.file.name), h('small', info(x))), iconBtn('x', `Enlever ${x.file.name}`, () => { b.without(x); draw(); }));

// Ce qui vaut pour toutes les vidéos choisies
function options(b) {
  const box = h('div.stack-l');
  const draw = () => mount(box,
    h('div.field', h('b.label', 'Sur YouTube, elle sera'), chips(SEEN_BY, b.privacy, (v) => { b.privacy = v; draw(); }, { label: 'Qui peut la voir', wrap: true }), h('p.hint', SEEN_BY.find((x) => x.id === b.privacy).hint)),
    visit().on && !b.match.watch && b.privacy !== 'private' && toggle('Montrer aux visiteurs', b.show, (v) => { b.show = v; }, { hint: 'Elle apparaîtra sur la page visiteurs, que tout le monde peut voir.' }),
    h('details.help', h('summary', 'Description et public'), h('div.stack',
      field('Description', area({ value: b.text, rows: 3, maxlength: 2000, placeholder: 'Facultatif', oninput: (e) => { b.text = plain(e.target.value); } })),
      toggle('Conçue pour les enfants', b.kids, (v) => { b.kids = v; }, { hint: 'YouTube le demande pour chaque vidéo.' }))));
  draw();
  return box;
}
const promise = () => h('p.hint', 'Google te demandera avec quel compte l’envoyer : elle ira sur la chaîne de ce compte. En l’envoyant, tu confirmes que tu as le droit de la publier et qu’elle respecte les ', out('conditions d’utilisation de YouTube', TERMS), '. ', out('Confidentialité', 'confidentialite.html'));

// Le choix des fichiers, avec la partie et le titre de chacun. game : partie qu'on regardait ; changed : appelé à chaque changement
function chooser(b, game, changed) {
  yt.prepare().catch(() => {});
  const list = h('div.stack');
  const more = h('div.stack-l', options(b), promise());
  const add = (files) => { b.add(files, game, draw); draw(); };
  function draw() {
    mount(list,
      b.all.map((x) => h('div.card.stack', fileLine(b, x, draw), partOf(b, x, draw), titleField(b, x), tooLong(x))),
      h('button.drop', { onclick: async () => add(await chooseFiles('video/*', true)) }, icon(b.all.length ? 'plus' : 'video', 26),
        h('b', b.all.length ? 'Ajouter une autre vidéo' : 'Choisir une vidéo'), !b.all.length && h('small', 'Dans la galerie ou les fichiers de cet appareil')));
    more.hidden = !b.all.length;
    changed();
  }
  // Sur un ordinateur, on peut aussi glisser les fichiers dans la fenêtre
  const body = h('div.stack-l', {
    ondragover: (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); body.classList.add('over'); } },
    ondragleave: () => body.classList.remove('over'),
    ondrop: (e) => { e.preventDefault(); body.classList.remove('over'); add([...e.dataTransfer.files]); },
  }, list, more);
  draw();
  return body;
}

/* ---------- Dans la fenêtre « Ajouter une vidéo » ---------- */

const linkFirst = (close) => ({
  body: empty('upload', 'Envoyer tes vidéos d’ici', 'Relie d’abord EXODE à YouTube : c’est gratuit, et à faire une seule fois.', btn('Relier à YouTube', { kind: 'red', onclick: () => { close(); go('admin/youtube'); } })),
  foot: btn('Fermer', { onclick: close }),
});

// game : partie affichée dans la page du match. Rend { body, foot }.
export function filePart(m, { game, close }) {
  if (!yt.linked()) return linkFirst(close);
  const b = basket(m);
  const send = btn('Envoyer sur YouTube', { kind: 'red', onclick: async () => {
    if (!b.named()) return;
    if (!yt.signed()) {
      send.disabled = true;
      try { await yt.signIn(); } catch (e) { failed(e); return; } finally { send.disabled = false; }
    }
    b.send(m.id);
    close();
    toast('C’est parti. Garde le site ouvert jusqu’à la fin de l’envoi.', { kind: 'good', ms: 6000 });
  } });
  return { body: chooser(b, game, () => { send.disabled = !b.all.length; }), foot: [btn('Annuler', { onclick: close }), send] };
}

/* ---------- Dans le formulaire d'un nouveau match ---------- */

// Un bouton pour la vidéo de la partie affichée (i). Elle part toute seule quand on enregistre le match.
export function filmOfGame(b, i, draw) {
  if (state.mode !== 'online' || !(yt.linked() || can('club'))) return null; // seul un admin peut relier YouTube
  const here = b.all.filter((x) => x.game === i || x.game === null);
  if (here.length) {
    return h('div.stack', here.map((x) => h('div.card.stack', fileLine(b, x, draw), tooLong(x),
      h('div.spread', h('p.hint', `${b.several() && x.game === null ? 'Tout le match. ' : ''}Elle partira sur YouTube quand tu enregistreras le match.`), btn('Réglages', { small: true, icon: 'settings', onclick: () => filmSheet(b, x, draw) })))));
  }
  return btn('Ajouter la vidéo', { icon: 'video', block: true, onclick: async () => {
    if (!yt.linked()) { const l = sheet({ title: 'Ajouter la vidéo', ...linkFirst(() => l.close()) }); return; }
    b.add(await chooseFiles('video/*', b.several()), i, draw);
    draw();
  } });
}

function filmSheet(b, x, done) {
  const box = h('div.stack-l');
  const draw = () => mount(box, partOf(b, x, draw), titleField(b, x), options(b), promise());
  draw();
  const l = sheet({ title: 'La vidéo sur YouTube', modal: true, onClose: done, body: box, foot: btn('Terminé', { kind: 'red', onclick: () => { if (b.named()) l.close(); } }) });
}

// Appelé pendant l'appui sur « Enregistrer ». Sans l'accord de Google, les vidéos attendent dans la barre du bas, avec « Réessayer ».
export async function sendFilms(b, id) {
  if (!yt.signed()) await yt.signIn().catch(failed);
  b.send(id);
}

/* ---------- Suivre l'envoi ---------- */

yt.onEnd((job, { url, channel, kept }) => {
  if (!kept) { toast('Vidéo en ligne, mais son match a été supprimé', { action: { label: 'Copier son lien', run: () => copyText(url, 'Lien copié') }, ms: 15000 }); return; }
  toast(`Vidéo en ligne${channel ? ` sur la chaîne ${channel}` : ''} et ajoutée au match. YouTube la prépare encore quelques minutes.`, { kind: 'good', action: { label: 'Voir', run: () => go(`video/${job.to.match}/${job.id}`) }, ms: 12000 });
});

const left = (s) => (s === null || s === undefined ? '' : s < 60 ? 'moins d’une minute' : s < 3600 ? `encore ${Math.round(s / 60)} min` : `encore ${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`);
const part = (j) => j.sent / j.file.size;
const words = (j) => (j.state === 'wait' ? 'En attente' : j.state === 'net' ? 'Réseau coupé : ça reprendra tout seul' : j.state === 'stop' ? j.why
  : j.sent >= j.file.size ? 'YouTube termine…' : [`${Math.floor(part(j) * 100)} %`, left(j.left)].filter(Boolean).join(' · '));

// Se redessine quand l'état d'un envoi change ; entre deux, seuls les chiffres bougent, pour ne pas enlever un bouton sous le doigt
function live(el, draw, light) {
  let last;
  const run = () => {
    const key = yt.uploads().map((j) => `${j.id} ${j.state}`).join();
    if (key !== last) { last = key; mount(el, draw(yt.uploads())); }
    light(yt.uploads());
  };
  run();
  const stop = yt.onUploads(() => { if (el.isConnected) run(); else stop(); });
  return el;
}

async function giveUp(j) {
  if (j.state === 'stop' || await ask({ title: 'Arrêter l’envoi ?', text: 'La vidéo ne sera pas mise sur YouTube.', ok: 'Arrêter', cancel: 'Continuer', danger: true })) yt.drop(j);
}
const resume = (j) => yt.again(j).catch(failed);

function details() {
  const texts = new Map();
  const l = sheet({
    title: 'Envoi sur YouTube',
    body: live(h('div.rows'), (jobs) => {
      texts.clear();
      if (!jobs.length) return h('p.muted', { style: { padding: '16px' } }, 'Tout est envoyé.');
      return jobs.map((j) => {
        const small = h('small');
        texts.set(j, small);
        return row({ lead: h('span.vlead', icon(j.state === 'stop' ? 'warn' : 'upload', 20)), title: j.title, sub: small, cls: 'tall-r',
          end: [j.state === 'stop' && btn('Réessayer', { small: true, onclick: () => resume(j) }), iconBtn('x', `Arrêter l’envoi de ${j.title}`, () => giveUp(j))] });
      });
    }, () => { for (const [j, small] of texts) small.textContent = [words(j), j.state !== 'stop' && size(j.file.size)].filter(Boolean).join(' · '); }),
    foot: btn('Fermer', { onclick: () => l.close() }),
  });
}

// Au-dessus des onglets, dans toutes les pages
export function uploadBar() {
  let line;
  let text;
  const current = (jobs) => jobs.find((j) => j.state === 'send' || j.state === 'net') || jobs[0];
  const el = h('div.ubar', { role: 'group', 'aria-label': 'Envoi sur YouTube' });
  live(el, (jobs) => {
    document.documentElement.classList.toggle('sending', jobs.length > 0);
    const j = current(jobs);
    if (!j) return null;
    line = h('i.ubar-l');
    text = h('small');
    return [line, h('button.vbar-t', { onclick: details }, h('span.vlead', icon(j.state === 'stop' ? 'warn' : 'upload', 20)), h('span.row-t', h('b', j.state === 'stop' ? 'Envoi arrêté' : 'Envoi sur YouTube'), text)),
      j.state === 'stop' && btn('Réessayer', { small: true, kind: 'red', onclick: () => resume(j) }),
      iconBtn('x', 'Arrêter l’envoi', () => giveUp(j))];
  }, (jobs) => {
    const j = current(jobs);
    if (!j) return;
    line.style.width = `${part(j) * 100}%`;
    text.textContent = [words(j), jobs.length > 1 && f.plural(jobs.length - 1, 'autre vidéo', 'autres vidéos')].filter(Boolean).join(' · ');
  });
  return el;
}

/* ---------- Administration > Envoi sur YouTube ---------- */

export function YouTube() {
  if (!can('club')) return denied;
  const title = 'Envoi sur YouTube';
  if (state.mode !== 'online') return { title, body: empty('video', 'Pas encore disponible', 'L’envoi des vidéos a besoin de la base de l’équipe.') };
  return { title, body: yt.linked() ? ready() : setup() };
}

const test = () => {
  const b = btn('Essayer', { kind: 'red', icon: 'check', onclick: async () => {
    b.disabled = true;
    try { await yt.check(); toast('Tout marche : tu peux envoyer des vidéos', { kind: 'good', ms: 6000 }); } catch (e) { failed(e); } finally { b.disabled = false; }
  } });
  return b;
};

function ready() {
  yt.prepare().catch(() => {});
  return [
    h('div.card.stack', h('div.inline', tag('Relié', 'good')), h('p', 'Pour envoyer une vidéo : ouvre un match, touche « Ajouter une vidéo », puis choisis le fichier.'),
      h('p.muted', '« Essayer » vérifie la connexion avec ton compte Google. Rien n’est mis sur ta chaîne.'),
      h('div.btns', test(), btn('Ne plus utiliser', { onclick: async () => {
        if (!(await ask({ title: 'Ne plus envoyer de vidéos d’ici ?', text: 'Les vidéos déjà en ligne restent. On pourra toujours ajouter une vidéo avec son lien.', ok: 'Ne plus utiliser', danger: true }))) return;
        saveClub({ google: '' });
        toast('Envoi sur YouTube arrêté');
        go('admin');
      } }))),
    section('Bon à savoir', null, h('div.card.stack',
      h('p', 'La première fois, Google prévient chaque personne qu’il n’a pas validé EXODE. C’est normal : le site est à toi, pas à une entreprise. Vérifie que le nom affiché est bien EXODE, touche « Paramètres avancés », puis « Accéder à EXODE ».'),
      h('p', 'La vidéo va sur la chaîne du compte choisi. Pour la chaîne de l’équipe, prends le compte Google de l’équipe.'),
      h('p', 'Pour des vidéos de plus de 15 minutes, confirme une fois la chaîne avec un numéro de téléphone, sur ', out('youtube.com/verify', VERIFY), '.'),
      h('p', 'Chacun peut retirer l’accès d’EXODE à son compte, dans ', out('son compte Google', 'https://myaccount.google.com/permissions'), '.'))),
  ];
}

function setup() {
  const open = (page) => btn('Ouvrir la page', { small: true, icon: 'external', onclick: () => web.openUrl(`https://console.cloud.google.com/${page}`) });
  const step = (what, ...kids) => h('li', h('div.stack', h('div', what), kids.length > 0 && h('div.btns', kids)));
  const copy = (label, text) => btn(label, { small: true, icon: 'copy', onclick: () => copyText(text, 'Copié') });
  const typed = ui('youtube', { id: '' });
  const save = () => {
    const id = yt.findClient(typed.id);
    if (/GOCSPX/.test(typed.id) && !id) { toast('Ça, c’est le code secret : ne le donne à personne. Il faut l’« ID client », qui finit par googleusercontent.com.', { kind: 'bad', ms: 9000 }); return; }
    if (!id) { toast('Il faut l’« ID client », qui finit par googleusercontent.com', { kind: 'bad', ms: 6000 }); return; }
    saveClub({ google: id });
    toast('Enregistré. Touche « Essayer » pour vérifier.', { kind: 'good', ms: 6000 });
  };
  return [
    h('p.lead', 'Après ça, on choisit une vidéo dans ses fichiers et elle part toute seule sur YouTube. C’est gratuit, à faire une seule fois, et plus facile sur un ordinateur. Garde le même compte Google du début à la fin.'),
    h('div.card', h('ol.steps',
      step('Ouvre cette page avec le compte Google de l’équipe, puis touche « Activer ». Pas d’adresse Gmail ? Un compte Google se crée avec n’importe quelle adresse.', open('apis/library/youtube.googleapis.com')),
      step('Présente le site à Google : touche « Premiers pas », écris EXODE comme nom d’application, choisis ton adresse email, puis « Externe ». Remets ton adresse, accepte les règles et touche « Créer ».', open('auth/overview')),
      step('Dans « Branding », ajoute le domaine tout en bas, dans « Domaines autorisés ». Colle ensuite la page d’accueil et les règles de confidentialité, puis touche « Enregistrer ». Sans ces adresses, Google refuse de publier.', open('auth/branding'), copy('Copier le domaine', location.hostname), copy('Copier la page d’accueil', new URL('./', location.href).href), copy('Copier les règles', new URL('confidentialite.html', location.href).href)),
      step('Dans « Audience », touche « Publier l’application », puis confirme. Le bouton reste gris ? Touche « Ajouter des utilisateurs » et mets l’adresse du compte : ça marche aussi, mais Google redemande l’accord tous les 7 jours.', open('auth/audience')),
      step('Dans « Clients », touche « Créer un client » et choisis « Application Web ». Dans « Origines JavaScript autorisées », ajoute l’adresse du site, sans barre à la fin, puis touche « Créer ».', open('auth/clients'), copy('Copier l’adresse du site', location.origin)),
      h('li', h('div.stack', field('Colle ici l’« ID client » que Google affiche', input({ value: typed.id, placeholder: '….apps.googleusercontent.com', autocapitalize: 'off', spellcheck: 'false', oninput: (e) => { typed.id = e.target.value; } }), { hint: 'Jamais le code secret : le site n’en a pas besoin.' }), h('div', btn('Enregistrer', { kind: 'red', onclick: save })))))),
  ];
}
