// Saisie d'un match : à la main, ou préremplie par la lecture d'une capture de fin de partie.
import { h, mount, debounce } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, matchOf, matches, watched, players, person, teams, teamsFor, can } from '../core/store.js';
import { save } from '../core/backend.js';
import { pref } from '../core/kv.js';
import { isNum, sideTotal } from '../core/stats.js';
import { LANES, PLAYER_STATS, TEAM_STATS, TEAM_FLAGS, GRADES, MULTI } from '../core/constants.js';
import { visit } from '../core/showcase.js';
import { matchPlayers } from '../core/ocr-parse.js';
import { champName } from '../core/champions.js';
import * as f from '../core/format.js';
import { section, btn, iconBtn, field, input, withHints, area, select, segment, numInput, toggle, champIcon, pickChampion, pickFrom, ask, toast, empty, avatar, split } from '../ui/kit.js';
import { go } from '../app.js';
import { matchTypes, favourites } from './common.js';
import { suggestFor } from './rivals.js';
import { clubChoices, giveName } from './past.js';
import { captureButton } from './capture.js';
import { basket, filmOfGame, sendFilms } from './upload.js';

let preset = null;
// p : ce qu'on sait déjà du match (évènement du calendrier, capture). Sans p, on reprend la saisie commencée s'il y en a une.
export function newMatch(p = null) {
  const d = p && draftMatch();
  const same = d && !!d.watch === !!p.watch && (d.opp?.name || '') === (p.opp || '') && Math.abs(d.at - p.at) < 12 * 36e5;
  preset = same ? null : p;
  if (p && !same) {
    saveDraft();
    if (d) toast('Le match commencé avant a été enregistré', { kind: 'good' });
  }
  go('match/nouveau');
}

const DRAFT = (id) => `draft:${id || 'new'}`;
let films = null; // vidéos choisies pour le nouveau match : des fichiers ne se gardent pas dans le brouillon, seulement tant que le site est ouvert
const emptySide = () => LANES.map((l) => ({ lane: l.id }));

// Cinq de départ : le dernier utilisé dans ce match, sinon les titulaires de l'équipe
function lineup(teamId, from) {
  if (from?.p?.length) return from.p.map((p) => ({ pid: p.pid, name: p.name, lane: p.lane }));
  const roster = players(teamId || undefined).filter((p) => p.status !== 'inactive');
  return LANES.map((l) => ({ lane: l.id, pid: (roster.find((p) => p.lane === l.id && p.status === 'main') || roster.find((p) => p.lane === l.id))?.id || null }));
}

// watch : match entre deux autres équipes, aucun joueur du club n'est proposé
const foes = (list) => (list?.length ? list.map((p) => ({ name: p.name, lane: p.lane })) : emptySide());
const blankGame = (teamId, from, watch) => ({
  win: null, side: null, dur: null, us: {}, them: {}, first: {}, bansUs: [], bansThem: [], p: watch ? foes(from?.p) : lineup(teamId, from), e: foes(from?.e), src: 'manual',
});

function blank(p) {
  const mine = teamsFor('matches');
  const teamId = p?.teamId || (mine.some((t) => t.id === state.team) ? state.team : mine[0]?.id) || '';
  return { teamId, watch: !!p?.watch, opp0: { name: '' }, opp: { name: p?.opp || '' }, at: p?.at || Date.now(), type: (matchTypes().find((t) => t.id === p?.type) || matchTypes()[0]).id, comp: '', notes: '', games: [blankGame(teamId, null, p?.watch)] };
}

const hasNumbers = (p) => ['k', 'd', 'a'].some((k) => isNum(p[k]));
const filled = (g) => typeof g.win === 'boolean' || detailed(g);
// Partie dont le détail est déjà commencé : les cases sont montrées d'office
const detailed = (g) => [...(g.p || []), ...(g.e || [])].some((p) => p.champ || hasNumbers(p)) || g.bansUs?.length > 0 || g.bansThem?.length > 0
  || Object.values({ ...g.us, ...g.them }).some(isNum) || Object.values(g.first || {}).some(Boolean);
// Au moment d'enregistrer : on retire les lignes et les cases vides
function tidyPlayer(p) {
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    if (v === null || v === undefined || v === '' || k === 'open') continue;
    if (k === 'x') {
      const x = Object.fromEntries(Object.entries(v).filter(([, n]) => isNum(n)));
      if (Object.keys(x).length) out.x = x;
    } else out[k] = v;
  }
  return out;
}
const onlyNums = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => isNum(v)));

export function tidyGame(g) {
  const used = (p) => p.champ || hasNumbers(p);
  return {
    win: g.win ?? null, side: g.side || null, dur: g.dur || null, us: onlyNums(g.us), them: onlyNums(g.them),
    first: Object.fromEntries(Object.entries(g.first || {}).filter(([, v]) => v)), bansUs: g.bansUs || [], bansThem: g.bansThem || [],
    p: (g.p || []).filter((p) => used(p) || p.pid || p.name).map(tidyPlayer), e: (g.e || []).filter((p) => used(p) || p.name).map(tidyPlayer), src: g.src || 'manual',
    ...(g.vod ? { vod: g.vod } : {}), // lien vidéo de l'app 1.4.0, voir videosOf()
  };
}

// Détail jamais ouvert : on n'inscrit pas d'office les titulaires comme ayant joué. was : le match était observé avant d'être modifié.
function toDoc(d, was) {
  const games = d.games.map((g) => tidyGame(g.open || detailed(g) ? g : { ...g, p: [], e: [] }));
  const doc = { teamId: d.teamId || null, opp: { name: d.opp.name.trim() }, at: d.at, type: d.type, comp: (d.comp || '').trim(), notes: (d.notes || '').trim(), ...(d.cut && { videos: d.videos }), ...(typeof d.hide === 'boolean' && { hide: d.hide }) };
  if (d.watch) return { ...doc, watch: true, opp0: { name: (d.opp0?.name || '').trim() }, games: [], seen: games };
  return { ...doc, games, ...(was ? { watch: false, opp0: null, seen: [] } : {}) };
}

// Quelqu'un choisi à la main là où une capture n'avait donné qu'un pseudo : ce pseudo est à lui dans tous les matchs
const learn = (d) => { if (!d.watch) for (const p of d.games.flatMap((g) => g.p || [])) if (p.pid && p.name) giveName(p.pid, p.name); };

// Nouveau match commencé, pas encore enregistré
export function draftMatch() {
  const d = pref.get(DRAFT())?.d;
  return d?.games?.some(filled) ? d : null;
}
export function saveDraft() {
  const d = draftMatch();
  const id = d && save('matches', toDoc(d));
  if (d) learn(d);
  if (id && films?.all.length) sendFilms(films, id);
  films = null;
  pref.set(DRAFT(), null);
}

export function MatchEdit({ id }) {
  const old = id ? matchOf(id) : null;
  if (id && !old) return { title: 'Match', body: empty('swords', 'Match introuvable', 'Il a peut-être été supprimé.', btn('Voir les matchs', { onclick: () => go('matchs', { replace: true }) })) };
  if (!can('matches', old ? old.teamId || '' : undefined)) return { title: 'Match', body: empty('lock', 'Accès réservé', "Ton rôle ne permet pas de modifier les matchs. Demande à un admin.") };

  const saved = pref.get(DRAFT(id));
  // Un brouillon n'est repris que si le match n'a pas été modifié entre-temps par quelqu'un d'autre
  const resumed = saved && (!id || saved.base === old.updatedAt) ? saved.d : null;
  const d = resumed || (old ? structuredClone(old) : blank(preset));
  preset = null;
  d.opp ??= { name: '' };
  d.opp0 ??= { name: '' };
  if (!d.games?.length) d.games = [blankGame(d.teamId, null, d.watch)];
  // Nom d'un côté, dans les titres : nous et eux, ou les deux équipes observées
  const named = (i) => (i ? d.opp.name : d.opp0.name).trim() || `Équipe ${i + 1}`;
  if (!id) { films = resumed && films ? films : basket(d); films.match = d; }
  let cur = 0;
  let full = pref.get('fullStats', false);
  // « open » : on a demandé les cases de cette partie. Reste dans le brouillon, n'est pas enregistré avec le match.
  if (old) for (const g of d.games) if (g.p?.length || g.e?.length) g.open = true;
  const open = (g) => g.open || detailed(g);
  let leaving = false;
  const keep = debounce(() => { if (!leaving) pref.set(DRAFT(id), { d, base: old?.updatedAt || null }); }, 120); // court : quitter la page aussitôt ne perd rien
  const change = (fn) => (v) => { fn(v); keep(); };

  const visible = PLAYER_STATS.filter((s) => !(state.settings.off || []).includes(s.k));
  const custom = state.settings.custom || [];
  const panel = h('div.stack-l');
  const tabs = h('div');

  /* ----- une ligne de joueur ----- */

  async function choosePlayer(p, g) {
    const pick = await pickFrom({
      title: 'Joueur', value: p.guest ? 'guest' : p.pid, search: true, none: 'Personne',
      items: [...clubChoices(d.teamId), { id: 'guest', label: 'Un invité hors du club', lead: icon('user') }],
    });
    if (pick === undefined) return;
    if (pick === 'guest') { p.pid = null; p.name = p.name || 'Invité'; p.guest = true; } else {
      const twin = g.p.find((x) => x !== p && pick && x.pid === pick);
      if (twin) twin.pid = p.pid || null; // échange plutôt qu'un doublon
      p.pid = pick;
      if (p.guest || !pick) delete p.name; // sinon c'est le pseudo lu sur la capture : il servira à reconnaître cette personne
      delete p.guest;
    }
    keep();
    drawPanel();
  }

  function extraFields(p) {
    const cell = (label, control) => h('label', label, control);
    return h('div.xtra', visible.map((s) => {
      if (s.kind === 'grade') return cell(s.short, select([{ id: '', label: '–' }, ...GRADES.map((x) => ({ id: x, label: x === 'S+' ? 'S+ (légendaire)' : x }))], p.grade, change((v) => { p.grade = v; })));
      if (s.kind === 'mvp') return cell(s.short, select([{ id: '', label: '–' }, { id: 'MVP', label: 'MVP' }, { id: 'SVP', label: 'SVP' }], p.mvp, change((v) => { p.mvp = v; })));
      if (s.kind === 'multi') return cell(s.short, select([{ id: '', label: '–' }, ...MULTI], p.mk, change((v) => { p.mk = v ? Number(v) : null; })));
      return cell(s.short, numInput(p[s.k], change((v) => { p[s.k] = v; }), { label: s.label }));
    }), custom.map((c) => cell(c.label, numInput(p.x?.[c.id], change((v) => { p.x = { ...p.x, [c.id]: v }; }), { label: c.label, dec: true }))));
  }

  // foe : une ligne d'adversaire, avec un pseudo à écrire plutôt qu'un joueur du club à choisir
  function slot(p, g, side, foe) {
    const taken = [...g.p, ...g.e].filter((x) => x !== p).map((x) => x.champ).filter(Boolean);
    const known = person(p.pid);
    return h('div.slot',
      h('div.slot-h',
        h('button', {
          'aria-label': p.champ ? `Champion : ${champName(p.champ)}` : 'Choisir le champion',
          onclick: async () => {
            const c = await pickChampion({ title: known || p.name ? `Champion de ${known?.name || p.name}` : foe && !d.watch ? 'Champion adverse' : 'Champion', value: p.champ, suggest: foe ? suggestFor(p.name) : favourites(p.pid), taken });
            if (c === undefined) return;
            p.champ = c;
            keep();
            drawPanel();
          },
        }, champIcon(p.champ, 48, { add: true })),
        h('div', { style: { display: 'grid', gap: '6px', minWidth: 0 } },
          foe || p.guest ? h('div', { style: { display: 'flex', gap: '6px' } },
            input({ value: p.name, maxlength: 24, placeholder: 'Pseudo (facultatif)', 'aria-label': 'Pseudo', oninput: (e) => { p.name = e.target.value; keep(); } }),
            !foe && iconBtn('user', 'Choisir quelqu’un du club', () => choosePlayer(p, g)))
            : h('button.picker', { onclick: () => choosePlayer(p, g) }, known ? avatar(known, 28) : icon('user', 20), h('span.grow', known?.name || (p.pid ? 'Ancien membre' : p.name || 'Joueur')), icon('down', 16))),
        select([...(p.lane ? [] : [{ id: '', label: 'Voie ?' }]), ...LANES.map((l) => ({ id: l.id, label: l.label }))], p.lane, change((v) => { p.lane = v; }), { 'aria-label': 'Voie', style: { width: '104px', paddingLeft: '10px' } })),
      h('div.kda', [['k', 'Kills'], ['d', 'Morts'], ['a', 'Assists']].map(([k, label]) => h('label', label, numInput(p[k], change((v) => { p[k] = v; hints(g); }), { max: 99, label })))),
      full && extraFields(p),
      side.length > 5 && h('div', btn('Retirer cette ligne', { small: true, icon: 'x', onclick: () => { side.splice(side.indexOf(p), 1); keep(); drawPanel(); } })));
  }

  /* ----- une partie ----- */

  // Total calculé à partir des joueurs, montré en gris tant que la case est vide
  const auto = {};
  function hints(g) {
    if (auto.k) { auto.k[0].placeholder = sideTotal(g.p, 'k') ?? ''; auto.k[1].placeholder = sideTotal(g.e, 'k') ?? ''; }
    if (auto.g) { auto.g[0].placeholder = sideTotal(g.p, 'gold') ?? ''; auto.g[1].placeholder = sideTotal(g.e, 'gold') ?? ''; }
  }

  function banLine(g, key, label) {
    return h('div.spread', h('span.muted', label), h('button.champs', {
      'aria-label': `${label} : modifier`,
      onclick: async () => {
        const pick = await pickChampion({ title: label, multi: true, value: g[key], max: 5 });
        if (!pick) return;
        g[key] = pick;
        keep();
        drawPanel();
      },
    }, g[key]?.length ? g[key].map((c) => champIcon(c, 38, { dim: true })) : champIcon(null, 38, { add: true })));
  }

  function drawPanel() {
    const g = d.games[cur];
    g.us ??= {}; g.them ??= {}; g.first ??= {}; g.p ??= []; g.e ??= [];
    delete auto.k; delete auto.g;
    mount(panel,
      h('div.card.stack-l', { style: { gap: '14px' } },
        captureButton({
          getMatch: () => d, game: g,
          next: () => { const last = d.games[cur]; return d.games.length < 7 && filled(last) ? blankGame(d.teamId, last, d.watch) : last; },
          // La capture ne donne la date que d'un nouveau match, par sa première partie, tant qu'on ne l'a pas choisie
          dated: (target) => !!id || !!d.dated || d.games.some((x) => x !== target && filled(x)),
          apply: (target, res, { at, exact, watch, opp, opp0 }) => {
            if (!d.games.includes(target)) d.games.push(target);
            cur = d.games.indexOf(target);
            if (!!watch !== !!d.watch) turn(!!watch);
            Object.assign(target, res);
            if (at && !id && !d.dated && !d.games.some((x) => x !== target && filled(x))) { d.at = at; d.dated = !!exact; }
            if (opp && !d.opp.name.trim()) d.opp.name = opp;
            if (opp0 && !d.opp0.name.trim()) d.opp0.name = opp0;
            keep();
            drawHead();
            draw();
          },
          changed: () => { keep(); draw(); },
          // La capture était celle d'une partie déjà remplie : la case vide ajoutée pour elle ne sert plus
          unused: (g) => {
            const at = d.games.indexOf(g);
            if (at < 1 || filled(g)) return;
            d.games.splice(at, 1);
            cur = at - 1;
            keep();
            draw();
          },
        }),
        h('div.fields',
          d.watch ? field('Équipe gagnante', segment([{ id: true, label: named(0) }, { id: false, label: named(1) }], g.win, change((v) => { g.win = g.win === v ? null : v; draw(); }), 'Équipe gagnante'))
            : field('Résultat', segment([{ id: true, label: 'Victoire' }, { id: false, label: 'Défaite' }], g.win, change((v) => { g.win = g.win === v ? null : v; draw(); }), 'Résultat')),
          field(d.watch ? `Côté (${named(0)})` : 'Notre côté', segment([{ id: 'blue', label: 'Bleu' }, { id: 'red', label: 'Rouge' }], g.side, change((v) => { g.side = g.side === v ? null : v; drawPanel(); }), 'Côté'), { half: true }),
          field('Durée', input({ value: g.dur ? f.duration(g.dur) : '', placeholder: '18:42', inputmode: 'numeric', class: 'num', oninput: (e) => { g.dur = f.parseDuration(e.target.value); keep(); } }), { half: true }))),
      !id && filmOfGame(films, cur, () => { keep(); drawPanel(); }),
      open(g) ? details(g) : h('div.stack', { style: { justifyItems: 'center', textAlign: 'center', gap: '8px' } },
        btn('Saisir les stats à la main', { icon: 'edit', onclick: () => { g.open = true; keep(); drawPanel(); } }),
        h('p.muted', d.watch ? 'Facultatif. Sans capture ni saisie, aucun joueur n’est compté.' : 'Facultatif. Sans capture ni saisie, seul le résultat de l’équipe est compté.')),
      d.games.length > 1 && btn(`Supprimer la partie ${cur + 1}`, { kind: 'danger', icon: 'trash', onclick: async () => {
        if (!(await ask({ title: `Supprimer la partie ${cur + 1} ?`, text: 'Ce que tu y as saisi sera perdu.', ok: 'Supprimer', danger: true }))) return;
        d.games.splice(cur, 1);
        if (d.videos) { // chaque vidéo reste avec sa partie ; celle de la partie supprimée devient une vidéo du match
          d.videos = d.videos.map((v) => (v.game === null || v.game < cur ? v : { ...v, game: v.game === cur ? null : v.game - 1 }));
          d.cut = true;
        }
        if (!id) films.cut(cur);
        cur = Math.max(0, cur - 1);
        keep();
        draw();
      } }));
    hints(g);
  }

  function details(g) {
    const us = d.watch ? named(0) : 'Nous';
    const them = d.watch ? named(1) : 'Eux';
    const lineupOf = (title, side, foe, add) => section(title, null, h('div.lineup', side.map((p) => slot(p, g, side, foe))),
      side.length < 5 && btn(add, { small: true, icon: 'plus', onclick: () => { side.push({ lane: LANES.find((l) => !side.some((x) => x.lane === l.id))?.id || 'mid' }); keep(); drawPanel(); } }));
    const pair = (label, k, max, ic) => {
      const a = numInput(g.us[k], change((v) => { g.us[k] = v; }), { label: `${label}, ${us.toLowerCase()}`, max });
      const b = numInput(g.them[k], change((v) => { g.them[k] = v; }), { label: `${label}, ${them.toLowerCase()}`, max });
      if (k === 'k' || k === 'g') auto[k] = [a, b];
      return h('div.pair', h('span', ic && icon(ic, 18), label), a, b);
    };
    return [
      toggle('Saisir toutes les stats', full, (v) => { full = v; pref.set('fullStats', v); drawPanel(); }, { hint: 'Or, dégâts, sbires, note, MVP…' }),
      h('div.cols.stack-l',
        lineupOf(d.watch ? named(0) : 'Notre équipe', g.p, !!d.watch, 'Ajouter un joueur'),
        lineupOf(d.watch ? named(1) : 'Équipe adverse', g.e, true, d.watch ? 'Ajouter un joueur' : 'Ajouter un adversaire')),
      section('Totaux et objectifs', null, h('div.card',
        h('div.pair', h('span'), h('b.pair-h', us), h('b.pair-h', them)),
        pair('Éliminations', 'k', 199), pair('Or', 'g'), TEAM_STATS.map((s) => pair(s.label, s.k, 20, s.icon)))),
      section('Premiers objectifs', null, h('div.card.stack', TEAM_FLAGS.map((x) => h('div.spread', h('span.muted', x.label),
        h('div', { style: { width: '170px' } }, segment([{ id: 'us', label: us }, { id: 'them', label: them }], g.first[x.k], change((v) => {
          g.first[x.k] = g.first[x.k] === v ? null : v;
          for (const p of [...g.p, ...g.e]) if (g.first[x.k] !== (g.p.includes(p) ? 'us' : 'them')) p[x.k] = null; // le joueur qui l'avait n'est plus dans la bonne équipe
          drawPanel();
        }), x.label)))))),
      section('Bans', null, h('div.card.stack', banLine(g, 'bansUs', d.watch ? named(0) : 'Nos bans'), banLine(g, 'bansThem', d.watch ? named(1) : 'Leurs bans'))),
    ];
  }

  function draw() {
    mount(tabs, h('div.chips', d.games.map((g, i) => h('button.chip', { class: i === cur && 'on', 'aria-pressed': String(i === cur), onclick: () => { cur = i; draw(); } },
      h('i.dot', { style: { background: g.win === true ? 'var(--win)' : g.win === false ? 'var(--loss)' : 'var(--ink-3)' } }), `Partie ${i + 1}`)),
    d.games.length < 7 && h('button.chip', { onclick: () => { d.games.push(blankGame(d.teamId, d.games[d.games.length - 1], d.watch)); cur = d.games.length - 1; keep(); draw(); } }, icon('plus', 16), 'Partie')));
    drawPanel();
  }

  /* ----- enregistrement ----- */

  function submit() {
    if (!d.teamId && teams().length) { toast("Choisis l'équipe", { kind: 'bad' }); return; }
    const missing = d.games.findIndex((g) => g.win === null || g.win === undefined);
    if (missing >= 0) { cur = missing; draw(); toast(`Partie ${missing + 1} : indique ${d.watch ? 'l’équipe gagnante' : 'victoire ou défaite'}`, { kind: 'bad' }); return; }
    const mid = save('matches', { id: old?.id, ...toDoc(d, old?.watch) });
    learn(d);
    leaving = true;
    pref.set(DRAFT(id), null);
    const film = !id && films.all.length;
    toast(film ? `Match enregistré. ${film > 1 ? 'Les vidéos partent' : 'La vidéo part'} sur YouTube : garde le site ouvert.` : 'Match enregistré', { kind: 'good', ms: film ? 7000 : 3800 });
    if (film) sendFilms(films, mid);
    films = null;
    go(`match/${mid}`, { replace: true });
  }

  /* ----- en-tête : contre qui, quand ----- */

  const head = h('div.fields');
  // Équipes déjà rencontrées ou observées, de la plus récente à la plus ancienne, proposées sous la case
  const met = [...new Set([...matches(), ...watched()].sort((a, b) => b.at - a.at).flatMap((m) => [m.opp?.name, m.opp0?.name]).filter(Boolean))];
  const options = teamsFor('matches');

  // Nos joueurs deviennent de simples pseudos, ou l'inverse
  function turn(on) {
    d.watch = on;
    for (const g of d.games) {
      const known = matchPlayers(g.p.map((p) => ({ name: p.name })), players());
      g.p = g.p.map((p, i) => {
        const { pid, name, ...rest } = p;
        const used = p.champ || hasNumbers(p);
        if (on) return used ? { ...rest, name: person(pid)?.name || name || '' } : { lane: p.lane, name: pid ? '' : name };
        return known[i] ? { ...rest, pid: known[i] } : p;
      });
      if (!on && !detailed(g)) g.p = lineup(d.teamId);
    }
  }

  function drawHead() {
    const when = () => { const at = f.fromInputs(day.value, hour.value); if (at) { d.at = at; d.dated = true; keep(); } };
    const day = input({ type: 'date', value: f.toDateInput(d.at), onchange: () => when() });
    const hour = input({ type: 'time', value: f.toTimeInput(d.at), onchange: () => when() });
    const club = (key) => withHints(input({ value: d[key].name, maxlength: 40, placeholder: "Nom de l'équipe", oninput: (e) => { d[key].name = e.target.value; keep(); }, onchange: () => d.watch && drawPanel() }), met);
    mount(head,
      d.watch ? [field('Équipe 1', club('opp0'), { hint: 'Facultatif. Avec les noms, chaque équipe a sa page dans Adversaires.' }), field('Équipe 2', club('opp'))] : field('Adversaire', club('opp')),
      !d.watch && options.length > 0 && field('Équipe', select(options.map((t) => ({ id: t.id, label: t.name })), d.teamId, change((v) => {
        d.teamId = v;
        const untouched = !d.games.some((g) => g.p.some((p) => p.champ || hasNumbers(p)));
        if (untouched) { d.games.forEach((g) => { g.p = lineup(v); }); drawPanel(); }
      })), { half: true }),
      field('Type', select(matchTypes(), d.type, change((v) => { d.type = v; })), { half: !d.watch }),
      field('Date', day, { half: true }), field('Heure', hour, { half: true }),
      field('Compétition', input({ value: d.comp, maxlength: 60, placeholder: 'Facultatif', oninput: (e) => { d.comp = e.target.value; keep(); } })),
      toggle('Match sans nous', d.watch, (v) => { turn(v); keep(); drawHead(); draw(); }, { hint: 'Deux autres équipes : il ne sert qu’aux stats des adversaires.' }),
      visit().on && !d.watch && toggle('Cacher aux visiteurs', d.hide, (v) => { d.hide = v; keep(); }, { hint: 'Son résultat n’apparaîtra pas sur la page ouverte à tous.' }));
  }
  drawHead();
  draw();

  return {
    title: id ? 'Modifier le match' : 'Nouveau match', wide: true,
    live: false,
    actions: resumed && iconBtn('trash', 'Effacer le brouillon', async () => {
      if (!(await ask({ title: 'Repartir de zéro ?', text: 'Ta saisie en cours sera effacée.', ok: 'Effacer', danger: true }))) return;
      leaving = true;
      if (!id) films = null;
      pref.set(DRAFT(id), null);
      go(id ? `match/${id}` : 'matchs', { replace: true });
    }),
    fab: { label: 'Enregistrer', icon: 'check', run: submit },
    body: split([
      ['b', resumed && h('div.notice', icon('info', 20), h('p', 'Ta saisie en cours a été reprise là où tu l’avais laissée.'))],
      ['b', head], ['a', tabs], ['a', panel],
      ['b', section('Notes du match', null, h('div.fields',
        field('Ce qu’il faut retenir', area({ value: d.notes, maxlength: 4000, placeholder: 'Facultatif', oninput: (e) => { d.notes = e.target.value; keep(); } }))))],
    ]),
  };
}
