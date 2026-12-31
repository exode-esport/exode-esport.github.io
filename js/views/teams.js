import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, teams, team, person, players, staff, matches, can, list, rolesOf } from '../core/store.js';
import { save, remove } from '../core/backend.js';
import { gamesOf, teamSummary, rowsOf, measure } from '../core/stats.js';
import { LANES, TEAM_COLORS, PLAYER_STATUS, laneOf } from '../core/constants.js';
import * as f from '../core/format.js';
import { section, btn, iconBtn, avatar, teamLogo, empty, sheet, field, input, ask, toast, tile, lane, menu, pickFrom, champIcon, shrinkImage, chooseImage, split, deck } from '../ui/kit.js';
import { formStrip } from '../ui/charts.js';
import { link, go, back } from '../app.js';
import { personSheet, setRoles, asAccount, rolesText } from './person-edit.js';
import { matchRow } from './common.js';

/* ---------- Création et modification ---------- */

function teamSheet(t) {
  const d = { name: '', tag: '', color: TEAM_COLORS[teams().length % TEAM_COLORS.length], info: '', logo: '', ...t };
  const colors = h('div.inline', { role: 'group', 'aria-label': 'Couleur' });
  const drawColors = () => colors.replaceChildren(...TEAM_COLORS.map((c) => h('button', {
    'aria-label': `Couleur ${c}`, 'aria-pressed': String(d.color === c), onclick: () => { d.color = c; drawColors(); },
    style: { width: '38px', height: '38px', borderRadius: '10px', background: c, outline: d.color === c ? '3px solid var(--ink)' : 'none', outlineOffset: '2px' },
  })));
  drawColors();
  const logo = h('div.inline');
  const drawLogo = () => logo.replaceChildren(
    teamLogo({ ...d, name: d.name || '?' }, 52),
    btn(d.logo ? 'Changer' : 'Choisir une image', { small: true, icon: 'image', onclick: async () => { const x = await chooseImage(); if (x) { d.logo = await shrinkImage(x, { size: 200 }); drawLogo(); } } }),
    ...(d.logo ? [btn('Retirer', { small: true, onclick: () => { d.logo = ''; drawLogo(); } })] : []));
  drawLogo();
  const l = sheet({
    title: t ? "Modifier l'équipe" : 'Nouvelle équipe', modal: true,
    body: h('div.fields',
      field("Nom de l'équipe", input({ value: d.name, maxlength: 40, placeholder: 'Principale, Académie…', oninput: (e) => { d.name = e.target.value; } })),
      field('Tag', input({ value: d.tag, maxlength: 6, placeholder: 'EXD', oninput: (e) => { d.tag = e.target.value.toUpperCase(); } }), { half: true }),
      field('Division ou niveau', input({ value: d.info, maxlength: 60, placeholder: 'Facultatif', oninput: (e) => { d.info = e.target.value; } }), { half: true }),
      field('Couleur', colors), field('Logo', logo)),
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', {
      kind: 'red',
      onclick: () => {
        if (!d.name.trim()) { toast("Donne un nom à l'équipe", { kind: 'bad' }); return; }
        const id = save('teams', { id: t?.id, name: d.name.trim(), tag: d.tag.trim(), info: d.info.trim(), color: d.color, logo: d.logo, order: t?.order ?? teams().length });
        l.close();
        toast(t ? 'Équipe modifiée' : 'Équipe créée', { kind: 'good' });
        if (!t) go(`equipe/${id}`);
      },
    })],
  });
}

function moveTeam(t, step) {
  const all = teams();
  const i = all.indexOf(t);
  const j = i + step;
  if (j < 0 || j >= all.length) return;
  all.splice(i, 1);
  all.splice(j, 0, t);
  all.forEach((x, n) => { if (x.order !== n) save('teams', { id: x.id, order: n }); });
}

async function deleteTeam(t) {
  const people = [...new Set([...players(t.id), ...staff(t.id)])];
  const nb = matches(t.id).length;
  const ok = await ask({
    title: `Supprimer ${t.name} ?`, danger: true, ok: 'Supprimer',
    text: [people.length ? `${f.plural(people.length, 'personne')} n'${people.length > 1 ? 'auront' : 'aura'} plus cette équipe, mais ${people.length > 1 ? 'leurs fiches restent' : 'sa fiche reste'}.` : '',
      nb ? `Ses ${f.plural(nb, 'match', 'matchs')} restent dans les stats du club.` : ''].filter(Boolean).join(' ') || "L'équipe est vide, rien d'autre ne sera touché.",
  });
  if (!ok) return;
  for (const p of people) { const r = rolesOf(p); setRoles(p, { kind: p.kind, plays: r.plays.filter((x) => x !== t.id), coaches: r.coaches.filter((x) => x !== t.id) }); }
  remove('teams', t.id);
  toast('Équipe supprimée');
  back('equipes');
}

/* ---------- Liste ---------- */

const active = (p) => p.status !== 'inactive';

function rosterStrip(t) {
  const all = players(t.id).filter(active);
  return h('div.comp', LANES.map((l) => {
    const p = all.find((x) => x.lane === l.id && x.status === 'main') || all.find((x) => x.lane === l.id);
    return h('span', p ? avatar(p, 44) : h('span.ava', { style: { '--sz': '44px', background: 'none', border: '1px dashed var(--line)' } }, lane(l.id, 18)), h('small', p?.name || l.label));
  }));
}

export function Teams() {
  const all = teams();
  const free = list('people', (p) => !(p.teamIds || []).some((id) => team(id)));
  return {
    title: 'Équipes', wide: true,
    fab: can('teams', '') ? { label: 'Équipe', run: () => teamSheet() } : null,
    body: [
      all.length ? deck(all.map((t) => {
        const s = teamSummary(gamesOf(matches(t.id)));
        return h('a.card.stack', { href: link(`equipe/${t.id}`), style: { borderLeft: `3px solid ${t.color}` } },
          h('div.spread',
            h('div.who', teamLogo(t, 44), h('div', h('h2.cond', { style: { fontSize: '21px' } }, t.name), h('small', [t.info, f.plural(players(t.id).filter(active).length, 'joueur')].filter(Boolean).join(' · ')))),
            s.games > 0 && h('div.right', h('strong.cond', { style: { fontSize: '22px' } }, f.pct(s.wr)), h('div', h('small', 'victoires')))),
          rosterStrip(t));
      })) : empty('team', 'Aucune équipe', can('teams', '') ? 'Crée ta première équipe, puis ajoute tes joueurs et ton staff.' : "L'admin n'a pas encore créé d'équipe.",
        can('teams', '') && btn('Créer une équipe', { kind: 'red', icon: 'plus', onclick: () => teamSheet() })),
      free.length > 0 && section('Sans équipe', null, h('div.rows', free.map((p) => personRow(p)))),
    ],
  };
}

/* ---------- Une équipe ---------- */

// crew : montré parmi le staff de l'équipe, même s'il joue ailleurs
function personRow(p, { games, crew = p.kind === 'staff' } = {}) {
  const rows = games ? rowsOf(games, p.id) : [];
  const kda = measure(rows, 'kda').v;
  const sub = [p.status !== 'main' && PLAYER_STATUS.find((x) => x.id === p.status)?.label, crew ? p.job || 'Coach' : p.riotId || laneOf(p.lane)?.long].filter(Boolean).join(' · ');
  return h('a.row', { href: link(`fiche/${p.id}`) }, avatar(p, 42),
    h('span.row-t', h('b', p.name), h('small', sub)),
    h('span.row-e',
      !crew && (p.pool || []).filter((c) => c.lv === 3).slice(0, 3).map((c) => champIcon(c.id, 28)),
      kda != null && h('b.cond', { style: { color: 'var(--ink)', fontSize: '17px', minWidth: '36px', textAlign: 'right' } }, f.dec(kda, 1)),
      icon('right', 18)));
}

export function Team({ id }) {
  const t = team(id);
  if (!t) return { title: 'Équipe', body: empty('team', 'Équipe introuvable', "Elle a peut-être été supprimée.", btn('Voir les équipes', { onclick: () => go('equipes', { replace: true }) })) };
  const roster = players(id).filter(active);
  const crew = staff(id).filter(active);
  const former = list('people', (p) => (p.teamIds || []).includes(id) && !active(p)).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const ms = matches(id);
  const games = gamesOf(ms);
  const s = teamSummary(games);
  const editTeam = can('teams', id);
  const editPeople = can('people', id);
  // as : « plays » ou « coaches ». Ses autres équipes gardent son rôle à elles : on peut jouer ailleurs et coacher ici.
  const others = (as) => list('people', (p) => !rolesOf(p)[as].includes(id) && can('people', p.teamIds?.length ? p.teamIds : ''));
  const addExisting = async (as) => {
    const pick = await pickFrom({
      title: as === 'plays' ? 'Ajouter comme joueur' : 'Ajouter comme coach', multi: true, search: true,
      items: others(as).map((p) => ({ id: p.id, label: p.name, sub: rolesText(rolesOf(p)) || 'Sans équipe', lead: avatar(p, 36) })),
    });
    const chosen = (pick || []).map(person).map((p) => { const r = rolesOf(p); return [p, { ...r, [as]: [...r[as], id] }]; });
    for (const [p, r] of chosen) setRoles(p, r);
    if (!chosen.length) return;
    // Seul un admin donne des droits : ajouté par un coach, un autre coach n'est que sur la liste
    const waits = as === 'coaches' && state.mode === 'online' && state.member.role !== 'admin' && chosen.some(([p]) => p.uid);
    const rules = state.refused.coachOf && chosen.some(([p, r]) => p.uid && asAccount(r).coachOf.length);
    toast(`${f.plural(chosen.length, 'personne')} ajoutée${chosen.length > 1 ? 's' : ''}${waits ? '. Un admin doit lui donner ses droits de coach.' : rules ? '. Ses droits de coach attendent les nouvelles règles de la base.' : ''}`, { kind: 'good' });
  };
  const add = () => menu(`Ajouter à ${t.name}`, [
    { icon: 'user', label: 'Nouveau joueur', run: () => personSheet(null, { kind: 'player', teamIds: [id] }) },
    { icon: 'note', label: 'Nouveau coach ou membre du staff', run: () => personSheet(null, { kind: 'staff', teamIds: [id] }) },
    others('plays').length > 0 && { icon: 'transfer', label: 'Quelqu’un du club, comme joueur', run: () => addExisting('plays') },
    others('coaches').length > 0 && { icon: 'transfer', label: 'Quelqu’un du club, comme coach', run: () => addExisting('coaches') },
  ]);

  const main = roster.filter((p) => p.status === 'main' || !p.status);
  const rest = roster.filter((p) => p.status && p.status !== 'main');
  return {
    title: t.name, wide: true,
    actions: editTeam && iconBtn('more', "Gérer l'équipe", () => {
      const i = teams().indexOf(t);
      menu(t.name, [
        { icon: 'edit', label: 'Modifier', run: () => teamSheet(t) },
        i > 0 && { icon: 'up', label: 'Monter dans la liste', run: () => moveTeam(t, -1) },
        i < teams().length - 1 && { icon: 'down', label: 'Descendre dans la liste', run: () => moveTeam(t, 1) },
        can('teams', '') && { icon: 'trash', label: "Supprimer l'équipe", danger: true, run: () => deleteTeam(t) },
      ]);
    }),
    fab: editPeople ? { label: 'Membre', run: add } : null,
    body: [
      h('div.hero', h('div.who', teamLogo(t, 60), h('div', h('h2', t.name), h('p.lead', [t.tag, t.info].filter(Boolean).join(' · ') || state.club?.name))),
        games.length > 0 && formStrip(games)),
      split([['b', games.length > 0 && h('div.tiles', tile('Victoires', f.pct(s.wr), { sub: `${s.wins} V – ${s.losses} D` }), tile('Parties', f.int(s.games)), tile('Durée moyenne', f.duration(s.dur)))],
      ['a', roster.length ? section('Titulaires', null, main.length ? h('div.rows', LANES.flatMap((l) => main.filter((p) => p.lane === l.id)).concat(main.filter((p) => !LANES.some((l) => l.id === p.lane)))
        .map((p) => h('div.lane-row', { style: { display: 'grid', gridTemplateColumns: '40px 1fr', alignItems: 'center' } }, h('span', { style: { display: 'grid', placeItems: 'center' } }, lane(p.lane, 20)), personRow(p, { games })))) : h('p.muted', 'Aucun titulaire pour le moment.'))
        : empty('users', 'Aucun joueur', editPeople ? 'Ajoute les joueurs de cette équipe.' : "Les joueurs n'ont pas encore été ajoutés.", editPeople && btn('Ajouter un joueur', { kind: 'red', icon: 'plus', onclick: () => personSheet(null, { kind: 'player', teamIds: [id] }) }))],
      ['a', rest.length > 0 && section('Autres joueurs', null, h('div.rows', rest.map((p) => personRow(p, { games }))))],
      ['a', former.length > 0 && section('Anciens et inactifs', null, h('div.rows', former.map((p) => personRow(p, { games }))))],
      ['b', crew.length > 0 && section('Staff', null, h('div.rows', crew.map((p) => personRow(p, { crew: true }))))],
      ['b', ms.length > 0 && section('Derniers matchs', null, h('div.rows', ms.slice(0, 5).map((m) => matchRow(m))))]]),
    ],
  };
}
