// Lecture des captures d'une partie : le tableau des scores et, si on veut, la première page de l'onglet Stats (« Général »). Les images
// sont lues dans le navigateur et ne sont envoyées nulle part.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, subscribe, get, list, players, person, matches, watched, can, teamsFor } from '../core/store.js';
import { save, remove } from '../core/backend.js';
import * as reader from '../core/reader.js';
import { parseCapture, matchPlayers, clubSide, settle, likeness } from '../core/ocr-parse.js';
import { pageOf, pairUp, fill } from '../core/ocr-pages.js';
import { recheck, recheckPage } from '../core/digits.js';
import { spell } from '../core/names.js';
import { pixels, recognise, locate, cutter, cutFace } from '../core/portraits.js';
import { readMarks, verdict, crown } from '../core/marks.js';
import { readItems } from '../core/gear.js';
import { rivalIndex, findRival, rivalKey, fullName, hidden } from '../core/rivals.js';
import { champName } from '../core/champions.js';
import { LANES, PLAYER_STATS, TEAM_FLAGS } from '../core/constants.js';
import * as f from '../core/format.js';
import { btn, sheet, menu, segment, field, select, numInput, input, tag, toast, copyText, chooseImages, champIcon, gear, pickChampion } from '../ui/kit.js';
import { phone, android, installed } from '../core/device.js';
import { go } from '../app.js';
import { favourites } from './common.js';
import { suggestFor } from './rivals.js';
import { giveName } from './past.js';
import { newMatch, draftMatch, saveDraft } from './match-edit.js';

let pending = []; // tableaux des scores reçus, à ouvrir dans le formulaire : [{ data, res, ready }] ; ready : déjà passé par analyse()
let spot = null; // numéro de la partie que le premier complète, si elle est déjà enregistrée
let loose = []; // pages de stats lues qui attendent leur tableau des scores : [{ data, res }]
let strays = []; // parmi elles, celles choisies avec les derniers tableaux et qui n'y ont pas encore trouvé leur place
let form = null; // formulaire de match à l'écran : { el, read(images) }

const everyMatch = () => [...matches(), ...watched()];
const rivalsNow = () => rivalIndex(matches(), list('rivals'), watched());

/* ---------- Lire les images ---------- */

const reading = (i = 0, n = 1) => {
  const t = toast(n > 1 ? `Lecture des captures : ${i + 1} sur ${n}…` : 'Lecture de la capture…', { ms: 180000 });
  const say = t.querySelector('span');
  const plain = say.textContent;
  // La première fois, le lecteur se télécharge : on dit où il en est
  reader.onLoad((got, all) => { say.textContent = got < all ? `Le lecteur se télécharge, une seule fois : ${Math.round(got / 1e6)} Mo sur ${Math.round(all / 1e6)}` : plain; });
  return t;
};

// Images choisies, collées, déposées ou partagées : lues l'une après l'autre
async function readAll(files) {
  const n = files.length;
  const out = [];
  let lost = 0;
  for (const [i, file] of files.entries()) {
    const t = reading(i, n);
    try { out.push({ file, ...(await reader.readImage(file)) }); } catch (e) {
      console.warn('image non lue', e);
      if (/^réseau/.test(e.message)) { t.remove(); toast('Le lecteur n’a pas pu se télécharger. Vérifie ta connexion, puis recommence.', { kind: 'bad', ms: 6000 }); return out; }
      lost += 1;
    }
    t.remove();
  }
  if (lost) toast(n === 1 ? "L'image n'a pas pu être lue" : `${f.plural(lost, 'image')} sur ${n} n’${lost > 1 ? 'ont' : 'a'} pas pu être lue${lost > 1 ? 's' : ''}`, { kind: 'bad' });
  return out;
}

// Les places trouvées par le lecteur sont celles d'une image agrandie : on les ramène à l'aperçu
async function image(data, res) {
  const img = await pixels(data.preview);
  const k = img.width / data.width;
  for (const r of res.sides.flat()) {
    r.y *= k;
    if (r.py) r.py *= k;
    for (const at of [r.face, r.medal]) for (const c of Object.keys(at || {})) at[c] *= k;
  }
  if (res.title) for (const c of ['y', 'h']) res.title[c] *= k;
  for (const g of res.grid) for (const [c, v] of Object.entries(g || {})) g[c] = Array.isArray(v) ? v.map((x) => x * k) : v === null ? null : v * k;
  return img;
}

// Le nombre tel qu'il est sur l'image, avec un peu de marge
const around = (cut, [from, to], y, pitch, half = 0.13) => cut(from - 0.05 * pitch, y - half * pitch, to + 0.05 * pitch, y + half * pitch);

// Un nombre lu de deux façons différentes : le lecteur le regarde de tout près, et s'il confirme, il n'y a plus rien à vérifier
async function confirm(data, img, res) {
  const todo = res.sides.flatMap((rows, i) => rows.flatMap((r) => (r.doubt || []).filter((k) => r.spot?.[k]).map((k) => ({ r, k, pitch: res.grid[i].pitch }))));
  if (!todo.length) return;
  const { texte } = await reader.readNames(data.file, todo.map(({ r, k, pitch }) => {
    const [from, to] = r.spot[k];
    return [(from - 0.1 * pitch) / img.width, ((k === 'pts' ? r.py : r.y) - 0.13 * pitch) / img.height, (to - from + 0.2 * pitch) / img.width, (0.26 * pitch) / img.height];
  }), ['texte']);
  todo.forEach(({ r, k }, i) => {
    const signs = texte[i].filter(([s]) => !/[\s.,]/.test(s));
    if (signs.every(([, , , sure]) => sure >= 0.7) && signs.map(([s]) => s).join('') === String(r[k])) r.doubt = r.doubt.filter((x) => x !== k);
  });
}

// Page de stats : chaque nombre est relu sur l'image, et découpé pour être montré au-dessus de sa case
async function readStats(data, res) {
  const { keys } = pageOf(res.page);
  try {
    const img = await image(data, res);
    recheckPage(img, res.sides, res.grid, keys);
    await confirm(data, img, res);
    const cut = cutter(img);
    res.sides.forEach((rows, i) => {
      const { left, step, pitch } = res.grid[i];
      for (const r of rows) r.pics = Object.fromEntries(keys.map((k, n) => [k, n]).filter(([k]) => k).map(([k, n]) => [k, around(cut, r.spot?.[k] || [left + n * step, left + n * step + 0.45 * pitch], r.y, pitch, 0.1)]));
    });
  } catch (e) {
    console.warn('page de stats non relue', e); // la première lecture suffit
  }
}

// Range ce qui a été lu : tableaux des scores (dans l'ordre où ils ont été pris), pages « Général » de l'onglet Stats, et le reste
async function digest(shots) {
  const out = { boards: [], pages: [], none: [] };
  let unused = 0;
  for (const data of shots) {
    const res = parseCapture(data);
    if (!res.found) out.none.push(data);
    else if (res.kind === 'score') out.boards.push({ data, res });
    else if (!pageOf(res.page).keys) unused += 1;
    else { await readStats(data, res); out.pages.push({ data, res }); }
  }
  if (unused) toast('De l’onglet Stats, seule la première page (« Général ») est lue.', { ms: 6000 });
  out.boards.sort((a, b) => (a.data.at || 0) - (b.data.at || 0));
  return out;
}

const nothing = (none) => toast(none.length > 1 ? "Je n'ai pas trouvé de scores sur ces images" : "Je n'ai pas trouvé de scores sur cette image", { kind: 'bad', action: { label: 'Copier le texte lu', run: () => copyText(none.map((d) => d.words.map((w) => w.t).join(' ')).join('\n\n')) } });

/* ---------- Images reçues hors du formulaire ---------- */

// Collées ou déposées sur la page, ou partagées depuis la galerie d'Android
export async function receiveImages(files) {
  if (!can('matches')) { toast('Ton rôle ne permet pas d’ajouter des matchs', { kind: 'bad' }); return; }
  if (form?.el.isConnected) form.read(files); else receive(await digest(await readAll(files)));
}

// Images partagées depuis la galerie d'Android : sw.js les a mises de côté
async function takeShared() {
  if (!(await caches.has('partage'))) return;
  const box = await caches.open('partage');
  const files = await Promise.all((await box.keys()).map(async (q) => {
    const r = await box.match(q);
    return new File([await r.blob()], decodeURIComponent(r.headers.get('X-Name')), { type: r.headers.get('Content-Type'), lastModified: Number(r.headers.get('X-Date')) });
  }));
  await caches.delete('partage');
  if (files.length) receiveImages(files);
}

// Sur un ordinateur : Ctrl+V après une capture d'écran, ou l'image glissée sur la page
export function watchImages() {
  if (!reader.ready) return;
  const stop = subscribe(() => {
    if (state.phase !== 'app') return;
    stop();
    if (self.caches) takeShared().catch((e) => console.warn('images partagées', e));
  });
  const images = (d) => [...(d?.files || [])].filter((x) => x.type.startsWith('image/'));
  document.addEventListener('paste', (e) => {
    const files = images(e.clipboardData);
    if (!files.length || state.phase !== 'app') return;
    e.preventDefault();
    receiveImages(files);
  });
  document.addEventListener('dragover', (e) => { if (state.phase === 'app' && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (state.phase !== 'app' || !e.dataTransfer.files.length) return;
    e.preventDefault(); // sans quoi le navigateur quitte EXODE pour afficher le fichier
    const files = images(e.dataTransfer);
    if (files.length) receiveImages(files);
  });
}

function receive({ boards, pages, none }) {
  if (!boards.length) {
    if (pages.length) filePages(pages);
    else if (none.length) nothing(none);
    return;
  }
  loose = [...loose, ...pages].slice(-14);
  strays = pages;
  const [{ data, res }] = boards;
  const at = data.at || Date.now();
  const draft = draftMatch();
  if (!draft) place(boards);
  else if (continues(draft, res, at)) { pending = boards; newMatch(); } else {
    menu(`Un match${draft.opp?.name ? ` contre ${draft.opp.name}` : ''} n’est pas encore enregistré`, [
      { icon: 'plus', label: 'Y ajouter cette partie', run: () => { pending = boards; newMatch(); } },
      { icon: 'check', label: 'L’enregistrer, et en commencer un autre', run: () => { saveDraft(); place(boards); } },
    ]);
  }
}

function place(boards) {
  const [{ data, res }] = boards;
  const at = data.at || Date.now();
  const m = everyMatch().find((x) => can('matches', x.teamId || '') && x.games?.length < 7 && continues(x, res, at));
  pending = boards;
  if (m) go(`match/${m.id}/modifier`); else newMatch(planned(res, at));
}

/* ---------- À quel match appartient cette partie ? ---------- */

const HOUR = 36e5;

// Même soirée, au moins trois adversaires en commun : c'est la partie suivante du même match
const continues = (m, res, at) => at > m.at - HOUR && at < m.at + 5 * HOUR
  && res.sides.some((side) => (m.games || []).some((g) => [g.e, ...(m.watch ? [g.p] : [])].some((l) => (l || []).filter((p) => p.name && side.some((r) => likeness(r.name, p.name) >= 0.85)).length >= 3)));

// Ce que le calendrier et les joueurs reconnus disent d'un nouveau match
function planned(res, at) {
  const start = at - (res.dur || 0) * 1000;
  const best = teamsFor('matches').map((t) => ({ id: t.id, n: Math.max(0, ...res.sides.map((s) => Object.keys(matchPlayers(s, players(t.id))).length)) })).sort((a, b) => b.n - a.n)[0];
  if (players().length && clubSide(res.sides, players()) === null) return { watch: true };
  const known = (teamId) => Math.max(0, ...res.sides.map((s) => Object.keys(matchPlayers(s, players(teamId || undefined))).length));
  const ev = list('events', (e) => ['scrim', 'match'].includes(e.type) && can('matches', e.teamId || undefined) && start > e.at - HOUR / 2 && start < Math.max(e.end || 0, e.at + 3 * HOUR))
    .sort((a, b) => known(b.teamId) - known(a.teamId) || Math.abs(start - a.at) - Math.abs(start - b.at))[0];
  if (ev) return { teamId: ev.teamId || '', opp: ev.opp, type: ev.type === 'match' ? 'official' : 'scrim' };
  return { teamId: best?.n >= 2 ? best.id : '' };
}

// Équipe où l'on a déjà croisé au moins trois de ces joueurs
function theirTeam(rivals, rows) {
  const n = {};
  for (const r of rows) { const t = findRival(rivals, r.name)?.team; if (t) n[t] = (n[t] || 0) + 1; }
  return Object.keys(n).find((t) => n[t] >= 3) || '';
}

/* ---------- Pages de stats sans leur tableau ---------- */

const knownNames = (p) => (p ? [p.name, String(p.riotId || '').split('#')[0], ...(p.names || [])] : []);
const spelled = (r) => (r.pid ? knownNames(person(r.pid)) : [r.name]);

// Ajoute des pages aux parties d'un match. Renvoie celles qui y ont trouvé leur place.
function addPages(pages, games) {
  let skipped = 0;
  const used = pages.filter((page) => {
    for (const g of games) {
      const pairs = pairUp(page.res, [g.p || [], g.e || []], spelled);
      if (pairs) { skipped += fill(page.res, pairs); return true; }
    }
    return false;
  });
  return { used, skipped };
}

const pagesAdded = (skipped, where = '') => toast(`Dégâts, soins et shield ajoutés${where}${skipped ? `. ${f.plural(skipped, 'nombre illisible', 'nombres illisibles')} : à compléter à la main` : ''}`, { kind: 'good', ms: 6000 });

// Elles complètent un match déjà enregistré : les pseudos et les nombres communs disent lequel. here : match ouvert dans le formulaire, où elles n'ont pas leur place
function filePages(pages, here) {
  let rest = pages;
  for (const m of everyMatch().sort((a, b) => b.at - a.at).slice(0, 60)) {
    if (!rest.length) break;
    if (m.id === here?.id || !can('matches', m.teamId || '')) continue;
    const games = structuredClone(m.games || []);
    const { used, skipped } = addPages(rest, games);
    if (!used.length) continue;
    save('matches', m.watch ? { id: m.id, seen: games } : { id: m.id, games });
    rest = rest.filter((p) => !used.includes(p));
    pagesAdded(skipped, m.opp?.name && !m.watch ? ` au match contre ${m.opp.name}` : ' au match');
    if (!rest.length && !here?.id && !(here && draftMatch())) go(`match/${m.id}`); // sans quitter une saisie commencée
  }
  if (rest.length) keepPages(rest);
}

function keepPages(pages) {
  loose = [...loose, ...pages].slice(-14);
  toast('Dégâts, soins et shield lus. Ajoute aussi la capture du tableau des scores de cette partie.', { ms: 8000 });
}

// Choisie avec des tableaux, mais d'une autre partie : on le dit, sinon on croit qu'elle n'a pas été lue
function alone() {
  const n = strays.length;
  strays = [];
  if (n) toast(`${n > 1 ? `${n} pages de stats viennent` : 'La page de stats vient'} d’une autre partie : ni le même or, ni le même score.`, { kind: 'bad', ms: 8000 });
}

/* ---------- Tout ce que le tableau montre ---------- */

async function analyse({ data, res }, people) {
  res.pages = [];
  try {
    const img = await image(data, res);
    recheck(img, res.sides, res.grid);
    settle(res);
    await confirm(data, img, res);
    const cut = cutter(img);
    const modern = !res.sides.flat().some((r) => r.face); // écran récent : plus de niveau sous les portraits
    res.sides.forEach((rows, i) => {
      const { pitch, cols, gold, pts, left } = res.grid[i];
      // Pas de niveau sous le portrait pour dire où il est : on le cherche sur l'image
      if (left && !rows.some((r) => r.face)) {
        const at = locate(img, rows, left, pitch);
        if (at.s > 55) for (const r of rows) r.face = { x: at.x, y: r.y + at.dy, r: at.r };
      }
      for (const r of rows) {
        const box = (k, x, half, y = r.y) => around(cut, r.spot?.[k] || [x - half * pitch, x + half * pitch], y, pitch);
        r.pics = { k: box('k', cols[0], 0.11), d: box('d', cols[1], 0.11), a: box('a', cols[2], 0.12), ...(gold && { gold: box('gold', gold, 0.3) }), ...(pts && r.py && { pts: box('pts', pts, 0.18, r.py) }) };
      }
    });
    res.win ??= verdict(img, res);
    Object.assign(res, readMarks(img, res.sides, res.win, res.grid, modern));
    // Pseudos hésitants, décorés ou dans une autre écriture : relus de plus près, puis montrés tels qu'ils sont sur l'image.
    // again : pour recommencer depuis l'écran « Capture lue » quand un lecteur n'a pas pu se charger
    res.again = async () => {
      const { lines, lost } = await spell(img, res, (boxes, scripts) => reader.readNames(data.file, boxes, scripts)).catch((e) => { console.warn('pseudos non relus', e); return { lines: [], lost: true }; });
      for (const { r, x, y, w, h: tall } of lines) r.pics.name = cut(x, y, x + w, y + tall);
      res.rough = lost; // des pseudos sont restés tels que la première lecture les a vus
    };
    await res.again();
    const rows = res.sides.flat().filter((r) => r.face);
    const champs = await recognise(img, rows.map((r) => r.face), list('faces'));
    rows.forEach((r, i) => Object.assign(r, { champ: champs[i].sure, auto: champs[i].sure, grey: champs[i].grey, like: champs[i].list.slice(0, 2).map((c) => c.id), shot: cutFace(cut, r.face) }));
    if (modern) await readItems(img, res.sides, res.grid).catch((e) => console.warn('objets non lus', e)); // l'ancien écran montre ceux d'une autre version du jeu
  } catch (e) {
    console.warn('image non relue', e); // les nombres et les pseudos de la première lecture suffisent
  }
  for (const page of loose) {
    const pairs = pairUp(page.res, res.sides);
    if (!pairs) continue;
    fill(page.res, pairs, { review: true });
    res.pages.push(page);
    strays = strays.filter((p) => p !== page);
    res.totals ??= page.res.totals; // le score final est aussi écrit sur la page de stats
  }
  if (res.pages.length) settle(res);
  res.mine = people.length ? clubSide(res.sides, people) : 0; // une fois les pseudos relus de près
  return res;
}

// La même partie est-elle déjà enregistrée ? (deux personnes ont pu faire la capture)
const alike = (g, rows) => rows.filter((r) => r.k !== null && [...(g.p || []), ...(g.e || [])].some((p) => p.k === r.k && p.d === r.d && p.a === r.a && (!p.gold || !r.gold || p.gold === r.gold))).length;
const sameGame = (g, rows) => alike(g, rows) >= Math.max(4, rows.length - 1);
// Rend { text, game } si elle est dans ce match, ou { text, id, at } : le match où elle est, et son numéro.
function already(rows, draft, target) {
  const game = draft.games.find((g) => g !== target && sameGame(g, rows));
  if (game) return { text: 'Cette partie est déjà dans ce match.', game };
  const m = everyMatch().find((x) => x.id !== draft.id && (x.games || []).some((g) => sameGame(g, rows)));
  if (!m) return null;
  const text = m.watch ? `Cette partie est déjà enregistrée dans un match observé, ${f.day(m.at).toLowerCase()}.` : `Cette partie est déjà enregistrée : match contre ${m.opp?.name || 'un adversaire inconnu'}, ${f.day(m.at).toLowerCase()}.`;
  return { text, id: can('matches', m.teamId || '') && m.id, at: m.games.findIndex((g) => sameGame(g, rows)) };
}

// Ce que l'équipe a dû corriger est retenu pour les prochaines captures
function learn(rows) {
  for (const r of rows) {
    if (!r.champ || !r.shot || r.champ === r.auto) continue;
    if (r.auto && get('faces', r.auto)) remove('faces', r.auto); // un portrait retenu sous le mauvais nom
    if (!r.grey || !get('faces', r.champ)) save('faces', { id: r.champ, champ: r.champ, img: r.shot });
  }
}

// Chaque ligne lue et celle de la partie déjà remplie : même KDA, départagées par l'or puis par le pseudo
function sameLines(rows, saved) {
  const rest = [...(saved || [])];
  const out = new Map();
  for (const fits of [(r, x) => x.gold && x.gold === r.gold, (r, x) => x.name && rivalKey(x.name) === rivalKey(r.name), () => true]) {
    for (const r of rows) {
      const at = out.has(r) || r.k === null ? -1 : rest.findIndex((x) => x.k === r.k && x.d === r.d && x.a === r.a && fits(r, x));
      if (at >= 0) out.set(r, rest.splice(at, 1)[0]);
    }
  }
  return out;
}

function learnName(pid, name) {
  const p = person(pid);
  if (p && can('people') && !knownNames(p).some((n) => likeness(n, name) >= 0.7)) giveName(pid, name);
}

/* ---------- Dans le formulaire de match ---------- */

// game : partie affichée. next : partie à remplir quand la capture arrive d'elle-même (la suivante si celle-ci est déjà remplie)
export function captureButton({ getMatch, game, next, apply, changed, dated, unused }) {
  if (!reader.ready) return h('div.notice', icon('camera', 20), h('p', 'Ce navigateur est trop ancien pour lire les captures. Mets-le à jour, ou ouvre EXODE sur un autre appareil.'));

  // Une capture après l'autre : chacune va dans la partie suivante du match, ou dans un autre match si ce n'est pas le même
  const open = async (boards, target) => {
    const [board, ...rest] = boards;
    if (!board.ready) {
      const t = reading();
      const club = players(getMatch().teamId || undefined);
      await analyse(board, club.length ? [...club, ...players().filter((p) => !club.includes(p))] : players()).finally(() => t.remove());
      board.ready = true;
      if (!rest.length) alone();
    }
    const { data, res } = board;
    review(data, res, {
      getMatch, game: target, apply, dated,
      after: (again) => {
        if (!rest.length) return;
        const { games } = getMatch();
        const twin = again && games.find((g) => alike(g, rest[0].res.sides.flat()) > 3); // on complète un match : sa partie suivante aussi, même si l'image n'est pas encore lue de près
        if (twin || (games.length < 7 && continues(getMatch(), rest[0].res, rest[0].data.at || Date.now()))) open(rest, twin || next());
        else place(rest);
      },
      other: () => { pending = boards; newMatch(planned(res, data.at || Date.now())); },
      complete: (twice) => {
        if (twice.game) { unused(target); open(boards, twice.game); return; }
        pending = boards;
        spot = twice.at;
        go(`match/${twice.id}/modifier`);
      },
    });
  };
  const sort = ({ boards, pages, none }, target) => {
    if (boards.length) {
      loose = [...loose, ...pages].slice(-14);
      strays = pages;
      open(boards, target);
    } else if (pages.length) {
      const { used, skipped } = addPages(pages, getMatch().games);
      if (used.length) { changed(); pagesAdded(skipped); }
      if (used.length < pages.length) filePages(pages.filter((p) => !used.includes(p)), getMatch());
    } else if (none.length) nothing(none);
  };
  if (pending.length) {
    const boards = pending;
    const target = getMatch().games[spot];
    pending = [];
    spot = null;
    setTimeout(() => open(boards, target || next()), 60);
  }
  const read = async (files) => {
    if (!files.length || b.disabled) return;
    b.disabled = true;
    try { sort(await digest(await readAll(files)), game); } catch (e) {
      console.warn(e);
      toast("L'image n'a pas pu être lue", { kind: 'bad' });
    } finally { b.disabled = false; }
  };
  const b = btn('Remplir avec une capture', { kind: 'silver', icon: 'camera', block: true, onclick: async () => read(await chooseImages()) });
  form = { el: b, read };
  return h('div.stack', { style: { gap: '9px' } }, b, h('p.muted', { style: { textAlign: 'center' } },
    'Choisis le tableau des scores. Si tu veux aussi les dégâts, les soins et le shield, ajoute en même temps la première page de l’onglet Stats.',
    !phone && ' Tu peux aussi coller une capture avec Ctrl+V, ou la glisser ici.',
    android && installed && ' Depuis ta galerie, « Partager » puis EXODE marche aussi.'));
}

/* ---------- Vérifier ---------- */

const NUMS = [['k', 'Kills', 99], ['d', 'Morts', 99], ['a', 'Assists', 99], ['gold', 'Or', 99999]];
const MORE = ['dmg', 'taken', 'heal', 'pts']; // facultatifs : jamais en rouge parce qu'ils manquent
const FIRSTS = TEAM_FLAGS.filter((x) => x.sign); // reconnus à leur symbole, sous le pseudo d'un joueur
const STATS = ['champ', ...PLAYER_STATS.map((s) => s.k)];
const KEPT = ['k', 'd', 'a', ...STATS, ...FIRSTS.map((x) => x.k), 'items'];

function review(data, res, { getMatch, game, apply, dated, after, other, complete }) {
  const team = players(getMatch().teamId || undefined);
  const everyone = [...team, ...players().filter((p) => !team.includes(p))];
  const rivals = rivalsNow();
  const all = res.sides.flat();
  for (const r of all) if (r.short) r.name = fullName(rivals, r.name);
  const twice = already(all, getMatch(), game);
  const extras = PLAYER_STATS.filter((s) => MORE.includes(s.k) && !(state.settings.off || []).includes(s.k));
  let { mine, dur } = res; // mine : notre équipe à gauche (0), à droite (1), ou absente (null)
  let left = res.win; // l'équipe de gauche a-t-elle gagné ?
  // La partie est déjà remplie : le côté, les joueurs et les champions choisis alors sont repris
  const saved = res.sides.map((rows) => sameLines(rows, game.p));
  const side0 = getMatch().watch ? -1 : saved.findIndex((lines) => lines.size > 2);
  if (side0 >= 0) mine = side0;
  if (game.p?.length) {
    for (const [i, rows] of res.sides.entries()) {
      for (const [r, x] of i === (mine ?? 0) ? saved[i] : sameLines(rows, game.e)) {
        for (const k of [...STATS, 'items']) r[k] ??= x[k];
        r.doubt = r.doubt?.filter((k) => r[k] !== x[k]); // lu de deux façons, mais déjà vérifié
      }
    }
  }
  if (typeof game.win === 'boolean') left ??= mine === 1 ? !game.win : game.win;
  dur ||= game.dur;
  const first = { ...res.first }; // { fb, ft } : équipe de gauche (0) ou de droite (1)
  let start = (data.at || Date.now()) - (dur || 0) * 1000;
  let moved = false;
  let ids = {};
  const guess = () => {
    ids = mine === null ? {} : matchPlayers(res.sides[mine] || [], everyone);
    for (const [r, { pid }] of saved[mine] || []) {
      if (!pid || !person(pid)) continue;
      for (const k of Object.keys(ids)) if (ids[k] === pid) delete ids[k];
      ids[res.sides[mine].indexOf(r)] = pid;
    }
    // Un pseudo que la lecture n'a pas su lire : le joueur de cette voie, si le sien est dans une autre écriture
    if (mine !== null && res.lanes) res.sides[mine].forEach((r, i) => { const p = !ids[i] && hidden(r.name, LANES[i]?.id, team, Object.values(ids)); if (p) ids[i] = p.id; });
  };
  guess();
  const ours = () => res.sides[mine ?? 0] || [];
  const theirs = () => res.sides[1 - (mine ?? 0)] || [];
  const body = h('div');

  const rank = (getMatch().games.indexOf(game) + 1) || getMatch().games.length + 1;
  const open = (r, k) => r[k] === null || r[k] === undefined || r.doubt?.includes(k); // pas lu, ou lu de deux façons différentes
  // Une case avec, au-dessus, le nombre tel qu'il est sur l'image
  const cell = (r, k, label, max, todo) => h('label', h('span', label), r.pics?.[k], numInput(r[k], (v) => { r[k] = v; r.doubt = r.doubt?.filter((x) => x !== k); }, { label, max, cls: todo ? 'todo' : '' }));
  const line = (r, i, us) => h('div.slot',
    h('div.slot-h',
      h('button', {
        class: !r.champ && 'todo', 'aria-label': r.champ ? `Champion : ${champName(r.champ)}` : 'Choisir le champion',
        onclick: async () => {
          const usual = us ? favourites(ids[i]) : suggestFor(r.name);
          const c = await pickChampion({ title: `Champion de ${(us && person(ids[i])?.name) || r.name || 'ce joueur'}`, value: r.champ, suggest: [...new Set([...(r.auto ? [] : r.like || []), ...usual])], suggestTitle: r.auto ? undefined : 'Les plus probables', taken: all.filter((x) => x !== r).map((x) => x.champ).filter(Boolean) });
          if (c === undefined) return;
          r.champ = c;
          draw();
        },
      }, !r.champ && r.shot ? h('img.face', { src: r.shot, alt: '' }) : champIcon(r.champ, 48, { add: true })),
      us ? select([{ id: '', label: r.name ? `${r.name} (pas dans le club)` : 'Choisir le joueur' }, ...everyone.map((p) => ({ id: p.id, label: p.name }))], ids[i] || '', (v) => {
        for (const k of Object.keys(ids)) if (ids[k] === v) delete ids[k];
        if (v) ids[i] = v; else delete ids[i];
        draw();
      }, { 'aria-label': 'Joueur' }) : input({ value: r.name, 'aria-label': 'Pseudo', placeholder: 'Pseudo', maxlength: 24, oninput: (e) => { r.name = e.target.value; } }),
      h('span.slot-m', FIRSTS.map((x) => r[x.k] && tag(x.short, 'silver')), r.mvp && tag(r.mvp, 'good'), r.grade && tag(r.grade))),
    r.pics?.name && h('div.slot-n', r.pics.name),
    h('div.kda.four', NUMS.map(([k, label, max]) => cell(r, k, label, max, open(r, k)))),
    extras.length > 0 && h('div.kda.four', extras.map((s) => cell(r, s.k, s.short, 999999, r.doubt?.includes(s.k)))),
    gear(r));

  async function reread() {
    const t = reading();
    await res.again().finally(() => t.remove());
    if (res.rough) toast('Toujours impossible de les relire. Vérifie ta connexion, puis recommence.', { kind: 'bad', ms: 6000 });
    for (const r of all) if (r.short) r.name = fullName(rivals, r.name);
    if (mine === null) mine = clubSide(res.sides, everyone);
    guess();
    draw();
  }

  function draw() {
    crown(res.sides, left);
    const todo = all.filter((r) => !r.champ).length + all.reduce((t, r) => t + NUMS.filter(([k]) => open(r, k)).length + extras.filter((s) => r.doubt?.includes(s.k)).length, 0) + (left === null ? 1 : 0);
    const club = state.club?.name || 'EXODE';
    const when = () => { const at = f.fromInputs(day.value, hour.value); if (at) { start = at; moved = true; } };
    const day = input({ type: 'date', value: f.toDateInput(start), onchange: () => when() });
    const hour = input({ type: 'time', value: f.toTimeInput(start), onchange: () => when() });
    const won = mine === 1 && left !== null ? !left : left;
    body.replaceChildren(h('div.stack-l',
      twice ? h('div.notice', icon('warn', 20), h('div.stack', h('p', twice.text), (twice.game || twice.id) && h('div', btn('La compléter', { small: true, icon: 'edit', onclick: () => { l.close(); complete(twice); } })))) : rank > 1 && h('div.notice', icon('swords', 20), h('p', `Partie ${rank} du match${getMatch().opp?.name ? ` contre ${getMatch().opp.name}` : ''}.`)),
      data.preview && h('img.shot', { src: data.preview, alt: 'Capture lue' }),
      res.rough && h('div.notice', icon('warn', 20), h('div.stack', h('p', 'Certains pseudos n’ont pas pu être lus de près : vérifie-les. Ta connexion a peut-être coupé.'), h('div', btn('Relire les pseudos', { small: true, icon: 'sync', onclick: reread })))),
      h('p.lead', todo ? `${f.plural(all.length, 'joueur')} lu${all.length > 1 ? 's' : ''}. ${f.plural(todo, 'case')} à vérifier, entourée${todo > 1 ? 's' : ''} en rouge.` : `${f.plural(all.length, 'joueur')} lu${all.length > 1 ? 's' : ''}, rien ne manque. Compare avec l’image, puis valide.`),
      (res.checked || res.pages.length > 0) && h('p.muted', [res.checked && 'Les kills tombent juste avec le total des équipes.', res.pages.length > 0 && 'Dégâts, soins et shield repris de l’onglet Stats.'].filter(Boolean).join(' ')),
      res.sides.length > 1 && field('Sur l’image, notre équipe est', segment([{ id: 0, label: 'À gauche' }, { id: 1, label: 'À droite' }, { id: null, label: 'Absente' }], mine, (v) => { if (v === mine) return; mine = v; guess(); draw(); }, 'Notre équipe')),
      mine === null && h('div.notice', icon('eye', 20), h('p', `Aucun joueur ${/^[aeiouyéèê]/i.test(club) ? 'd’' : 'de '}${club} : les deux équipes iront dans les adversaires, avec leurs stats à elles. Rien ne comptera pour vous.`)),
      h('div.fields',
        mine === null ? field('Équipe gagnante', segment([{ id: true, label: 'Gauche' }, { id: false, label: 'Droite' }], left, (v) => { left = v; draw(); }, 'Équipe gagnante'))
          : field('Résultat', segment([{ id: true, label: 'Victoire' }, { id: false, label: 'Défaite' }], won, (v) => { left = mine === 1 ? !v : v; draw(); }, 'Résultat')),
        field('Durée', input({ class: 'num', value: dur ? f.duration(dur) : '', placeholder: '18:42', oninput: (e) => { dur = f.parseDuration(e.target.value); } })),
        FIRSTS.map((x) => field(x.label, segment([{ id: mine ?? 0, label: mine === null ? 'Gauche' : 'Nous' }, { id: 1 - (mine ?? 0), label: mine === null ? 'Droite' : 'Eux' }], first[x.k], (v) => {
          first[x.k] = first[x.k] === v ? undefined : v;
          for (const [i, side] of res.sides.entries()) if (i !== first[x.k]) for (const r of side) r[x.k] = null; // le joueur marqué n'est plus dans la bonne équipe
          draw();
        }, x.label), { half: true })),
        dated && !dated(game) && [field('Jouée le', day, { half: true }), field('À', hour, { half: true }), h('p.hint', 'C’est la date de la capture. Si la partie est plus ancienne, change-la ici.')]),
      h('div.cols.stack-l',
        h('div.stack', h('h3', mine === null ? 'Équipe de gauche' : 'Notre équipe'), h('div.lineup', ours().map((r, i) => line(r, i, mine !== null)))),
        theirs().length > 0 && h('div.stack', h('h3', mine === null ? 'Équipe de droite' : 'Équipe adverse'), h('div.lineup', theirs().map((r, i) => line(r, i, false))))),
      btn('Copier ce qui a été lu', { small: true, icon: 'copy', onclick: () => copyText(JSON.stringify({ w: data.width, h: data.height, words: data.words }), 'Texte copié') })));
  }
  draw();

  function use() {
    const watch = mine === null;
    // Un match du club et un match observé ne se mélangent pas
    if (watch !== !!getMatch().watch && getMatch().games.some((g) => g !== game && (typeof g.win === 'boolean' || [...(g.p || []), ...(g.e || [])].some((p) => p.champ)))) {
      l.close();
      menu(watch ? 'Cette partie est sans vous, le match commencé est à vous' : 'Cette partie est à vous, le match commencé est sans vous', [{ icon: 'plus', label: 'L’ajouter dans un autre match', run: other }]);
      return;
    }
    // On complète la partie déjà commencée : ce qui y est et que l'image ne dit pas est conservé
    const nums = (r) => Object.fromEntries(KEPT.filter((k) => r[k] !== null && r[k] !== undefined).map((k) => [k, r[k]]));
    const got = Object.fromEntries(FIRSTS.filter((x) => first[x.k] !== undefined).map((x) => [x.k, first[x.k] === (mine ?? 0) ? 'us' : 'them']));
    const kept = (x) => Object.fromEntries(Object.entries(x || {}).filter(([k]) => !(k in got)));
    const free = LANES.map((x) => x.id);
    const claim = (want) => { const at = Math.max(0, free.indexOf(want)); return free.splice(at, 1)[0] || 'mid'; };
    const foes = (rows, old) => {
      const rest = [...(old || [])];
      return rows.map((r, i) => {
        const at = rest.findIndex((x) => (r.name && x.name && rivalKey(x.name) === rivalKey(r.name)) || (r.k !== null && x.k === r.k && x.d === r.d && x.a === r.a));
        const before = kept(at >= 0 && rest.splice(at, 1)[0]);
        return { ...before, name: r.name || before.name || '', lane: res.lanes ? LANES[i].id : before.lane || findRival(rivals, r.name)?.lane || null, ...nums(r) };
      });
    };
    const p = watch ? foes(ours(), game.p) : ours().map((r, i) => {
      const pid = ids[i] || null;
      const before = kept(pid ? (game.p || []).find((x) => x.pid === pid) : saved[mine]?.get(r));
      return { ...before, pid, ...(pid ? {} : { name: r.name }), lane: res.lanes ? LANES[i].id : claim(before.lane || person(pid)?.lane), ...nums(r) };
    });
    const e = foes(theirs(), game.e);
    const side = !watch && res.left && (mine === 0 ? res.left : res.left === 'blue' ? 'red' : 'blue');
    loose = loose.filter((x) => !res.pages.includes(x));
    apply(game, { win: mine === 1 && left !== null ? !left : left, dur, ...(side ? { side } : {}), p, ...(e.length ? { e } : {}), first: { ...game.first, ...got }, src: 'capture' },
      { at: start, exact: moved, watch, opp: theirTeam(rivals, theirs()), opp0: watch ? theirTeam(rivals, ours()) : '' });
    learn(all);
    if (!watch) ours().forEach((r, i) => { if (ids[i]) learnName(ids[i], r.name); });
    l.close();
    const missing = all.filter((r) => !r.champ).length;
    toast(missing ? `Partie remplie, sauf ${f.plural(missing, 'champion')}` : 'Partie remplie. Il reste à enregistrer.', { kind: 'good' });
    after(saved.some((lines) => lines.size > 2));
  }

  const l = sheet({ title: 'Capture lue', body, tall: true, modal: true, cls: 'big', foot: [btn('Annuler', { onclick: () => l.close() }), btn('Utiliser', { kind: 'red', onclick: use })] });
}
