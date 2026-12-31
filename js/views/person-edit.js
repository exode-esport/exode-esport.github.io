import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, get, list, teams, team, players, matches, can, isAdmin, isMe, person, rolesOf } from '../core/store.js';
import { save, remove, backend } from '../core/backend.js';
import { gamesOf, rowsOf } from '../core/stats.js';
import { laneOf, LANES, PLAYER_STATUS, STAFF_JOBS, RANKS, POOL_LEVELS, roleLabel } from '../core/constants.js';
import { visit } from '../core/showcase.js';
import { champName } from '../core/champions.js';
import * as web from '../core/web.js';
import { btn, sheet, field, input, withHints, area, select, segment, toast, avatar, champIcon, pickChampion, chooseImage, shrinkImage, chips, pickFrom, ask, toggle } from '../ui/kit.js';
import { go } from '../app.js';

const none = (label) => ({ id: '', label });
// Règle de Riot : 3 à 16 caractères, puis # et un tag de 3 à 5 lettres ou chiffres
export const RIOT_ID = /^(?=.{3,16}#)\S[^#]*\S#[\p{L}\p{N}]{3,5}$/u;

// Le jeu copie souvent une phrase entière autour du lien : on ne garde que l'adresse
export const extractWrLink = (text) => String(text || '').match(/https:\/\/wildrift\.go\.link\/[^\s"'<>]+/i)?.[0] || '';

/* ---------- Joueur ou coach, équipe par équipe ---------- */

// Un choix { kind, plays, coaches } : ce qu'on inscrit sur la fiche, et les droits du compte. Celui qui joue quelque part est un joueur,
// avec les droits d'un coach dans les seules équipes qu'il coache.
export const union = ({ plays, coaches }) => [...new Set([...plays, ...coaches])];
export const asFile = (d) => ({ kind: d.plays.length ? 'player' : d.coaches.length ? 'staff' : d.kind, plays: d.plays, coaches: d.coaches, teamIds: union(d) });
export function asAccount(d, admin) {
  const role = admin ? 'admin' : asFile(d).kind === 'player' ? 'player' : 'coach';
  return { role, teamIds: union(d), coachOf: role === 'player' ? d.coaches : [] };
}
const same = (a, b) => ['plays', 'coaches'].every((k) => [...a[k]].sort().join() === [...b[k]].sort().join()) && asFile(a).kind === asFile(b).kind;

export const roleName = (m) => (m?.role === 'player' && m.coachOf?.length ? 'Joueur et coach' : roleLabel(m?.role));
// « Onyx : joueur · Ruby : coach »
export const rolesText = (d) => union(d).filter((t) => team(t)).map((t) => `${team(t).name} : ${d.plays.includes(t) ? (d.coaches.includes(t) ? 'joueur et coach' : 'joueur') : 'coach'}`).join(' · ');

// Le même choix partout : fiche, invitation, compte. d est modifié sur place, puis changed() redessine.
export function rolesField(d, among, changed) {
  const now = (t) => (d.plays.includes(t) ? (d.coaches.includes(t) ? 'both' : 'plays') : d.coaches.includes(t) ? 'coaches' : '');
  const set = (t, v) => {
    for (const k of ['plays', 'coaches']) d[k] = [...d[k].filter((x) => x !== t), ...(v === k || v === 'both' ? [t] : [])];
    d.kind = asFile(d).kind;
    changed();
  };
  const none = !union(d).length;
  return [
    among.map((t) => h('div.field', h('label', h('i.dot', { style: { background: t.color, marginRight: '8px' } }), t.name),
      segment([{ id: '', label: 'Aucun' }, { id: 'plays', label: 'Joueur' }, { id: 'coaches', label: 'Coach' }, { id: 'both', label: 'Les deux' }], now(t.id), (v) => set(t.id, v), t.name))),
    none && h('div.field', h('label', among.length ? 'Sans équipe pour l’instant, c’est un' : 'C’est un'), segment([{ id: 'player', label: 'Joueur' }, { id: 'staff', label: 'Coach ou staff' }], d.kind, (v) => { d.kind = v; changed(); }, 'Type')),
    among.length > 1 && h('p.hint', 'On peut être joueur d’une équipe et coach d’une autre. Un coach ne gère que les équipes qu’il coache.'),
  ];
}
// Un joueur qui coache aussi n'a ses droits de coach qu'avec les règles de la version 1.4
export const rulesHint = (d) => state.refused.coachOf && asAccount(d).coachOf.length > 0
  && h('p.hint', { style: { color: 'var(--red-2)' } }, 'Ses droits de coach marcheront quand les nouvelles règles de la base seront publiées (Accueil, « Il reste les règles à publier »).');

// Un admin change le rôle : les droits du compte suivent la fiche
function follow(p, d) {
  const m = p?.uid && state.mode === 'online' && state.member.role === 'admin' && get('members', p.uid);
  if (m) backend().saveMember(m.id, asAccount(d, m.role === 'admin'));
}
export function setRoles(p, d) {
  save('people', { id: p.id, ...asFile(d), ...(d.coaches.length && !p.job ? { job: 'Coach' } : {}) });
  follow(p, d);
}

export function personSheet(p, preset = {}) {
  const manager = p ? can('people', p.teamIds?.length ? p.teamIds : '') : true;
  const mine = p && isMe(p.id);
  const d = {
    kind: 'player', name: '', lane: '', lane2: '', status: 'main', teamIds: [], riotId: '', wrLink: '', rank: '', discord: '', bio: '', photo: '', ...preset, ...p,
  };
  d.job ||= 'Coach';
  Object.assign(d, rolesOf(d));
  const body = h('div');
  const text = (key, props = {}) => input({ value: d[key], maxlength: 60, ...props, oninput: (e) => { d[key] = e.target.value; } });

  function draw() {
    const isPlayer = d.kind === 'player';
    const isStaff = d.coaches.length > 0 || !isPlayer;
    const allowed = teams().filter((t) => can('people', t.id) || d.teamIds.includes(t.id));
    body.replaceChildren(h('div.fields',
      h('div.field', h('div.inline', avatar({ name: d.name || '?', photo: d.photo }, 58),
        btn(d.photo ? 'Changer la photo' : 'Ajouter une photo', { small: true, icon: 'camera', onclick: async () => { const x = await chooseImage(); if (x) { d.photo = await shrinkImage(x); draw(); } } }),
        d.photo && btn('Retirer', { small: true, onclick: () => { d.photo = ''; draw(); } }))),
      field('Pseudo', text('name', { placeholder: 'Le nom affiché dans l’équipe' })),
      manager && [rolesField(d, allowed, draw), rulesHint(d)],
      manager && isStaff && field('Fonction dans le staff', withHints(text('job', { placeholder: 'Coach, analyste…' }), STAFF_JOBS, { all: true })),
      isPlayer && manager && field('Voie principale', select([none('À choisir'), ...LANES.map((l) => ({ id: l.id, label: l.long }))], d.lane, (v) => { d.lane = v; }), { half: true }),
      isPlayer && field('Voie secondaire', select([none('Aucune'), ...LANES.map((l) => ({ id: l.id, label: l.long }))], d.lane2, (v) => { d.lane2 = v; }), { half: true }),
      isPlayer && manager && field('Statut', select(PLAYER_STATUS, d.status, (v) => { d.status = v; }), { half: true }),
      field('Rang', select([none('Non précisé'), ...RANKS.map((r) => ({ id: r, label: r }))], d.rank, (v) => { d.rank = v; }), { half: true }),
      field('Riot ID', text('riotId', { placeholder: 'Pseudo#TAG', maxlength: 24, autocapitalize: 'off', spellcheck: 'false' }), { hint: 'Visible dans ton profil Wild Rift, avec le # et le tag.' }),
      field('Lien de profil Wild Rift', h('div.inline', { style: { flexWrap: 'nowrap' } },
        h('input.input.grow', { value: d.wrLink, placeholder: 'https://wildrift.go.link/…', oninput: (e) => { d.wrLink = e.target.value; } }),
        btn('Coller', { small: true, onclick: async () => {
          const l = extractWrLink(await web.paste());
          if (l) { d.wrLink = l; draw(); } else toast('Aucun lien Wild Rift dans le presse-papiers', { kind: 'bad' });
        } })), { hint: 'Dans Wild Rift : Inviter des amis, puis Partager votre profil.' }),
      field('Discord', text('discord', { placeholder: 'Facultatif', maxlength: 40 })),
      field('À propos', area({ value: d.bio, rows: 3, maxlength: 400, placeholder: 'Facultatif', oninput: (e) => { d.bio = e.target.value; } })),
      visit().on && h('div.field', toggle('Cacher aux visiteurs', d.hide, (v) => { d.hide = v; }, { hint: `${mine ? 'Ton' : 'Son'} pseudo n’apparaîtra pas sur la page ouverte à tous.` }))));
  }
  draw();

  const l = sheet({
    title: p ? (mine ? 'Modifier ma fiche' : `Modifier ${p.name}`) : d.kind === 'staff' ? 'Nouveau membre du staff' : 'Nouveau joueur',
    body, tall: true, modal: true,
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', { kind: 'red', onclick: submit })],
  });

  function submit() {
    const name = d.name.trim();
    const riotId = d.riotId.trim().replace(/\s*#\s*/, '#');
    if (!name) { toast('Il manque le pseudo', { kind: 'bad' }); return; }
    if (riotId && !RIOT_ID.test(riotId)) { toast('Le Riot ID doit ressembler à Pseudo#TAG', { kind: 'bad' }); return; }
    const wrLink = d.wrLink.trim() ? extractWrLink(d.wrLink) : '';
    if (d.wrLink.trim() && !wrLink) { toast('Ce lien ne vient pas de Wild Rift', { kind: 'bad' }); return; }
    const open = { name, riotId, wrLink, photo: d.photo, rank: d.rank, discord: d.discord.trim(), bio: d.bio.trim(), lane2: d.lane2, ...(!!d.hide !== !!p?.hide && { hide: d.hide }) };
    const file = asFile(d);
    const locked = { ...file, lane: file.kind === 'player' ? d.lane : '', status: d.status, job: file.kind === 'staff' || d.coaches.length ? d.job.trim() || 'Staff' : '' };
    const moved = manager && p && !same(rolesOf(person(p.id)), d);
    const id = save('people', { id: p?.id, ...open, ...(manager ? locked : {}) });
    if (state.mode === 'online') {
      if (mine && name !== state.member.name) backend().saveMe({ name });
      if (moved) follow(p, d);
    }
    l.close();
    toast(p ? 'Fiche enregistrée' : `${name} a été ajouté`, { kind: 'good' });
    if (!p) go(`fiche/${id}`);
  }
}

/* ---------- Champions joués ---------- */

export function poolSheet(p) {
  let pool = (p.pool || []).map((c) => ({ ...c }));
  let level = 3;
  const body = h('div.stack');
  const draw = () => {
    const here = pool.filter((c) => c.lv === level);
    const info = POOL_LEVELS.find((x) => x.id === level);
    body.replaceChildren(
      chips(POOL_LEVELS.map((x) => ({ ...x, count: pool.filter((c) => c.lv === x.id).length })), level, (v) => { level = v; draw(); }, { label: 'Niveau', wrap: true }),
      h('p.muted', info.hint),
      h('div.champ-grid', here.map((c) => h('button.champ-c', { 'aria-label': `Retirer ${champName(c.id)}`, onclick: () => { pool = pool.filter((x) => x !== c); draw(); } }, champIcon(c.id, 52), h('small', champName(c.id)))),
        h('button.champ-c', {
          onclick: async () => {
            const pick = await pickChampion({ title: info.label, multi: true, value: here.map((c) => c.id), max: 30 });
            if (!pick) return;
            pool = [...pool.filter((c) => c.lv !== level && !pick.includes(c.id)), ...pick.map((id) => ({ id, lv: level }))];
            draw();
          },
        }, champIcon(null, 52, { add: true }), h('small', 'Ajouter'))),
      here.length ? h('p.muted', 'Touche un champion pour le retirer.') : null);
  };
  draw();
  const l = sheet({
    title: `Champions de ${p.name}`, body, tall: true, modal: true,
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', { kind: 'red', onclick: () => { save('people', { id: p.id, pool }); l.close(); toast('Champions enregistrés', { kind: 'good' }); } })],
  });
}

/* ---------- Lier le compte Wild Rift ---------- */

export function linkSheet(p) {
  const paste = async () => {
    const link = extractWrLink(await web.paste());
    if (!link) { toast("Copie d'abord ton lien dans Wild Rift", { kind: 'bad' }); return; }
    save('people', { id: p.id, wrLink: link });
    l.close();
    toast('Compte Wild Rift lié', { kind: 'good' });
  };
  const l = sheet({
    title: 'Lier le compte Wild Rift',
    body: h('div.stack-l',
      h('ol.steps',
        h('li', 'Dans Wild Rift, ouvre « Inviter des amis », puis « Partager votre profil ».'),
        h('li', 'Appuie sur l’icône de copie à côté du lien.'),
        h('li', 'Reviens ici et appuie sur « Coller mon lien ».')),
      h('p.muted', "Le lien ouvre le profil dans le jeu, pour que l'équipe t'ajoute en ami ou regarde ton historique. Il ne donne accès à rien d'autre.")),
    foot: btn('Coller mon lien', { kind: 'red', icon: 'link', block: true, onclick: paste }),
  });
}

/* ---------- Relier un compte et une fiche ---------- */

// Fiches de joueurs sans compte : leurs stats ont été saisies avant l'inscription
export const freeFiles = () => players().filter((p) => !p.uid && p.id !== state.member?.personId);

// Quelqu'un revient : sa fiche quitte les anciens
export const comesBack = (p) => { if (p?.status === 'inactive' && can('people', p.teamIds?.length ? p.teamIds : '')) save('people', { id: p.id, status: 'main' }); };

function attach(m, id) {
  if (state.mode !== 'online') { backend().saveMe({ personId: id }); return; }
  const uid = m.id || state.user.uid;
  save('people', { id, uid });
  comesBack(person(id));
  backend().saveMember(uid, { personId: id, teamIds: person(id).teamIds || [], coachOf: (m.role || state.member.role) === 'player' ? rolesOf(person(id)).coaches : [] });
}

// Pour un admin. m : le compte à relier, le sien par défaut
export async function linkAccount(m = state.member) {
  const self = m === state.member || m.id === state.user?.uid;
  const free = freeFiles();
  const id = await pickFrom({
    title: self ? 'Laquelle est la tienne ?' : `La fiche de ${m.name}`, search: free.length > 8,
    items: free.map((p) => ({ id: p.id, label: p.name, sub: [laneOf(p.lane)?.label, p.status === 'inactive' && 'inactif'].filter(Boolean).join(' · '), lead: avatar(p, 36) })),
  });
  const p = person(id);
  if (!p) return;
  const old = person(m.personId);
  const used = old && (rowsOf(gamesOf(matches()), old.id).length > 0 || list('notes', (n) => n.personId === old.id).length > 0);
  const text = [`${self ? 'Ton' : 'Son'} compte sera relié à cette fiche et à ses stats.`,
    old && `${self ? 'Ta' : 'Sa'} fiche actuelle${used ? `, « ${old.name} », restera dans le club, sans compte.` : ' sera supprimée : elle n’a ni stats ni retours.'}`];
  if (!(await ask({ title: self ? `Tu es ${p.name} ?` : `${m.name} est ${p.name} ?`, text: text.filter(Boolean).join(' '), ok: 'Relier' }))) return;
  attach(m, id);
  if (used) save('people', { id: old.id, uid: null }); else if (old) remove('people', old.id);
  toast(self ? `Ton compte est relié à ${p.name}` : `${m.name} est relié à ${p.name}`, { kind: 'good' });
}

/* ---------- Déconnecter quelqu'un ---------- */

// Le compte de cette fiche, si on peut le déconnecter : il faut être admin, et ce n'est ni le sien ni celui du propriétaire
const cuttable = (m) => !!m && isAdmin() && state.mode === 'online' && m.id !== state.user.uid && m.id !== state.club?.ownerUid;
export const accountOf = (p) => { const m = p?.uid && get('members', p.uid); return cuttable(m) ? m : null; };

// Codes qui la laisseraient rentrer : le sien, s'il sert encore, et ceux préparés pour sa fiche
const openCodes = (m) => list('invites', (i) => (i.id === m.invite || (m.personId && i.personId === m.personId)) && i.uses < i.maxUses && i.expiresAt > Date.now());
export function dropAccount(m) {
  for (const i of openCodes(m)) remove('invites', i.id);
  remove('members', m.id);
}

// Un joueur s'en va, un compte à mettre en pause, un téléphone perdu : trois façons de couper quelqu'un
function disconnect(m) {
  const p = person(m.personId);
  const name = p?.name || m.name;
  const shared = openCodes(m).some((i) => i.maxUses > 1);
  const ways = [
    { icon: 'logout', label: 'N’est plus dans l’équipe', done: `${name} n’est plus dans le club`,
      sub: `Son compte n’ouvre plus rien, sur aucun appareil.${p ? ' Sa fiche et ses stats restent, avec les anciens.' : ''}${shared ? ' Son code d’invitation servait encore : il est annulé.' : ''}`,
      run: () => { if (p) save('people', { id: p.id, uid: null, status: 'inactive' }); dropAccount(m); } },
    m.status !== 'blocked' && { icon: 'ban', label: 'Couper son accès pour l’instant', sub: 'Ne voit plus rien, jusqu’à ce que tu le rétablisses.', done: `${name} : accès coupé`,
      run: () => backend().saveMember(m.id, { status: 'blocked' }) },
    m.status !== 'blocked' && { icon: 'lock', label: 'Fermer sa session', sub: 'Garde son accès, mais doit remettre son email et son mot de passe. Utile pour un téléphone perdu ou prêté.', done: `${name} : session fermée`,
      run: () => backend().closeSession(m.id) },
  ].filter(Boolean);
  let way = null;
  const ok = btn('Déconnecter', { kind: 'danger', disabled: true, onclick: () => { l.close(); way.run(); toast(way.done, { kind: 'good' }); } });
  const rows = ways.map((w) => h('button.menu-i.way', { role: 'radio', 'aria-checked': 'false', onclick: () => {
    way = w;
    ok.disabled = false;
    rows.forEach((r, i) => { r.classList.toggle('on', ways[i] === w); r.setAttribute('aria-checked', String(ways[i] === w)); });
  } }, icon(w.icon), h('span', w.label, h('small', w.sub)), icon('check', 20)));
  const l = sheet({
    title: `Déconnecter ${name}`, modal: true,
    body: h('div.menu', { role: 'radiogroup', 'aria-label': 'Façon de déconnecter' }, rows),
    foot: [btn('Annuler', { onclick: () => l.close() }), ok],
  });
}

// Pour un menu : ce qu'un admin peut faire du compte
export const accountActions = (m) => (cuttable(m) ? [
  m.status === 'blocked' && { icon: 'check', label: 'Rétablir son accès', run: () => { backend().saveMember(m.id, { status: 'active' }); toast(`${m.name} : accès rétabli`, { kind: 'good' }); } },
  { icon: 'logout', label: 'Déconnecter', danger: true, run: () => disconnect(m) },
] : []);

export function newFile() {
  const id = save('people', { kind: 'player', name: state.member.name, lane: '', status: 'main', teamIds: [] });
  attach(state.member, id);
  personSheet(person(id));
}
