import { h, uid } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, patch, list, team, teams, person, can, isAdmin, matches, watched, rolesOf, COLLECTIONS } from '../core/store.js';
import { backend, save, remove, saveClub, saveRoles, saveSettings } from '../core/backend.js';
import { PERMS, OWN_TEAMS, ROLES, roleLabel, PLAYER_STATS, DEFAULT_MATCH_TYPES, laneOf } from '../core/constants.js';
import { champName, matchChampion } from '../core/champions.js';
import { gamesOf } from '../core/stats.js';
import * as f from '../core/format.js';
import * as web from '../core/web.js';
import { APP_VERSION } from '../config.js';
import {
  section, btn, iconBtn, sheet, field, input, select, segment, toggle, menu, ask, toast, empty, tag, avatar, row, pickFrom, shrinkImage, chooseImage, chooseFiles, copyText, shareText,
} from '../ui/kit.js';
import { go, ui, link } from '../app.js';
import { matchTypes, safeUrl } from './common.js';
import { freeFiles, linkAccount, rolesField, rulesHint, rolesText, roleName, asAccount, asFile, setRoles } from './person-edit.js';

export const denied = { title: 'Administration', body: empty('lock', 'Accès réservé', 'Seul un admin peut ouvrir cet écran.') };
const chevron = () => icon('right', 18);

/* ---------- Club ---------- */

export function Club() {
  if (!can('club')) return denied;
  const c = state.club || {};
  const d = { name: c.name || '', tag: c.tag || '', logo: c.logo || '', youtube: c.youtube || '' };
  const logo = h('div.inline');
  const drawLogo = () => logo.replaceChildren(...[
    avatar({ name: d.name || 'E', photo: d.logo }, 64),
    btn(d.logo ? 'Changer' : 'Choisir une image', { small: true, icon: 'image', onclick: async () => { const x = await chooseImage(); if (x) { d.logo = await shrinkImage(x, { size: 256 }); drawLogo(); } } }),
    d.logo && btn('Retirer', { small: true, onclick: () => { d.logo = ''; drawLogo(); } }),
  ].filter(Boolean));
  drawLogo();
  const owner = state.mode === 'online' && c.ownerUid === state.user?.uid && !state.preview;
  const admins = list('members', (m) => m.role === 'admin' && m.status === 'active' && m.id !== c.ownerUid);
  return {
    title: 'Le club', live: false,
    fab: { label: 'Enregistrer', icon: 'check', run: () => {
      if (!d.name.trim()) { toast('Il manque le nom du club', { kind: 'bad' }); return; }
      const youtube = safeUrl(d.youtube);
      if (d.youtube.trim() && !/^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\/./.test(youtube)) { toast('Ce n’est pas l’adresse d’une chaîne YouTube', { kind: 'bad' }); return; }
      saveClub({ name: d.name.trim(), tag: d.tag.trim(), logo: d.logo, youtube });
      toast('Club enregistré', { kind: 'good' });
    } },
    body: [
      h('div.fields',
        field('Nom du club', input({ value: d.name, maxlength: 30, oninput: (e) => { d.name = e.target.value; } })),
        field('Tag', input({ value: d.tag, maxlength: 6, oninput: (e) => { d.tag = e.target.value.toUpperCase(); } }), { hint: 'Celui des Riot ID de l’équipe, par exemple EXD.' }),
        field('Chaîne YouTube', input({ type: 'url', inputmode: 'url', value: d.youtube, placeholder: 'https://www.youtube.com/@…', autocapitalize: 'off', spellcheck: 'false', oninput: (e) => { d.youtube = e.target.value; } }), { hint: 'Facultatif. Un bouton y mène depuis l’onglet Vidéos.' }),
        field('Logo', logo, { hint: 'Affiché en haut du site. L’icône de l’écran d’accueil, elle, ne change pas.' })),
      owner && section('Propriétaire', null, h('p.muted', 'Tu es propriétaire du club : personne ne peut te retirer ton rôle.'),
        admins.length ? btn('Transmettre le club à un autre admin', { icon: 'transfer', onclick: async () => {
          const pick = await pickFrom({ title: 'Nouveau propriétaire', items: admins.map((m) => ({ id: m.id, label: m.name, sub: m.email })) });
          const m = admins.find((x) => x.id === pick);
          if (m && await ask({ title: `Transmettre à ${m.name} ?`, text: 'Tu resteras admin, mais cette personne pourra te retirer ce rôle. Toi, tu ne pourras plus lui retirer le sien.', ok: 'Transmettre', danger: true })) { saveClub({ ownerUid: m.id }); toast('Club transmis', { kind: 'good' }); go('plus', { replace: true }); }
        } }) : h('p.muted', 'Pour transmettre le club, nomme d’abord un autre admin.')),
    ],
  };
}

/* ---------- Membres et invitations ---------- */

function showInvite(code, inv) {
  const url = `${web.home()}#/invitation/${code}`;
  const text = `Rejoins ${state.club?.name || 'EXODE'} : ${url}\nOuvre le lien, crée ton compte et écris ton pseudo de Wild Rift. Si un code est demandé : ${backend().showCode(code)}`;
  const l = sheet({
    title: 'Invitation', cls: 'small',
    body: h('div.stack', h('p.lead', 'Envoie le lien : le code est déjà dedans.'), h('div.code', backend().showCode(code)), h('p.muted', `${inv.role === 'admin' ? 'Admin' : rolesText(inv.roles || { plays: inv.role === 'player' ? inv.teamIds : [], coaches: inv.role === 'player' ? [] : inv.teamIds }) || roleLabel(inv.role)}. Code ${inv.maxUses > 1 ? `utilisable ${inv.maxUses} fois` : 'utilisable une fois'}, valable jusqu’au ${f.dayLong(inv.expiresAt).toLowerCase()}.`)),
    foot: [btn('Copier le code', { onclick: () => copyText(backend().showCode(code), 'Code copié') }), btn('Envoyer le lien', { icon: 'share', kind: 'red', onclick: () => { shareText('Invitation', text); l.close(); } })],
  });
}

function inviteSheet() {
  const real = state.member?.role === 'admin';
  const mine = teams().filter((t) => can('people', t.id) || real);
  const d = { kind: 'player', plays: state.team && mine.some((t) => t.id === state.team) ? [state.team] : [], coaches: [], admin: false, personId: '', maxUses: 1, days: 7 };
  const free = list('people', (p) => !p.uid).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const body = h('div');
  const draw = () => body.replaceChildren(h('div.fields',
    free.length > 0 && field('Fiche déjà créée', select([{ id: '', label: 'Aucune : créer une nouvelle fiche' }, ...free.map((p) => ({ id: p.id, label: p.name }))], d.personId, (v) => {
      d.personId = v;
      if (v) { Object.assign(d, rolesOf(person(v))); d.maxUses = 1; }
      draw();
    }), { hint: 'La personne récupère directement sa fiche et ses stats.' }),
    rolesField(d, mine, draw), rulesHint(d),
    real && h('div.field', toggle('Admin du club', d.admin, (v) => { d.admin = v; }, { hint: 'Peut tout changer, dans toutes les équipes.' })),
    !d.personId && field('Utilisable', select([{ id: 1, label: '1 fois' }, { id: 5, label: '5 fois' }, { id: 10, label: '10 fois' }], d.maxUses, (v) => { d.maxUses = Number(v); }), { half: true }),
    field('Valable', select([{ id: 1, label: '1 jour' }, { id: 7, label: '7 jours' }, { id: 30, label: '30 jours' }], d.days, (v) => { d.days = Number(v); }), { half: true })));
  draw();
  const l = sheet({
    title: 'Inviter quelqu’un', body, modal: true,
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Créer le code', { kind: 'red', onclick: () => {
      const { teamIds: _, ...roles } = asFile(d);
      const inv = { ...asAccount(d, d.admin), roles, personId: d.personId, maxUses: d.maxUses, days: d.days };
      const file = person(d.personId);
      if (file && rolesText(rolesOf(file)) !== rolesText(d)) setRoles(file, d); // la fiche déjà créée prend ce qui vient d'être choisi
      const code = backend().createInvite(inv);
      l.close();
      showInvite(code, { ...inv, expiresAt: Date.now() + d.days * 864e5 });
    } })],
  });
}

// Rôle et équipes d'un compte, d'un seul geste : sa fiche et ses droits changent ensemble
function rolesSheet(m) {
  const p = person(m.personId);
  const boss = m.id === state.club?.ownerUid;
  const file = p ? rolesOf(p) : { kind: m.role === 'player' ? 'player' : 'staff', plays: m.role === 'player' ? m.teamIds || [] : [], coaches: m.role === 'player' ? [] : m.teamIds || [] };
  // Droits de coach déjà donnés, que la fiche ne dit pas toujours
  const d = { ...file, coaches: [...new Set([...file.coaches, ...(m.role === 'coach' ? m.teamIds || [] : m.role === 'player' ? m.coachOf || [] : [])])], admin: m.role === 'admin' };
  const body = h('div');
  const draw = () => body.replaceChildren(h('div.fields', rolesField(d, teams(), draw), rulesHint(d),
    !boss && h('div.field', toggle('Admin du club', d.admin, (v) => { d.admin = v; }, { hint: 'Peut tout changer, dans toutes les équipes.' }))));
  draw();
  const l = sheet({
    title: `Rôle et équipes de ${m.name}`, body, modal: true,
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', { kind: 'red', onclick: async () => {
      if (m.id === state.user.uid && m.role === 'admin' && !d.admin && !(await ask({ title: 'Ne plus être admin ?', text: "Tu perdras l'accès aux réglages d'admin. Un autre admin devra te le rendre.", ok: 'Changer', danger: true }))) return;
      const account = asAccount(d, boss || d.admin);
      backend().saveMember(m.id, account);
      if (p) save('people', { id: p.id, ...asFile(d), ...(d.coaches.length && !p.job ? { job: 'Coach' } : {}) });
      l.close();
      toast(`${m.name} : ${[account.role === 'admin' && 'admin', rolesText(d)].filter(Boolean).join(' · ') || roleName(account).toLowerCase()}`, { kind: 'good' });
    } })],
  });
}

async function memberMenu(m) {
  const p = person(m.personId);
  const me = m.id === state.user.uid;
  const boss = m.id === state.club?.ownerUid;
  const api = backend();
  menu(m.name, [
    p && { icon: 'user', label: 'Voir sa fiche', run: () => go(`fiche/${p.id}`) },
    { icon: 'team', label: 'Rôle et équipes', run: () => rolesSheet(m) },
    freeFiles().length > 0 && { icon: 'link', label: p ? 'Relier à une autre fiche' : 'Relier à une fiche', run: () => linkAccount(m) },
    !boss && !me && { icon: m.status === 'blocked' ? 'check' : 'ban', label: m.status === 'blocked' ? 'Rétablir son accès' : 'Bloquer son accès', run: () => { api.saveMember(m.id, { status: m.status === 'blocked' ? 'active' : 'blocked' }); toast(m.status === 'blocked' ? 'Accès rétabli' : 'Accès bloqué'); } },
    !boss && !me && { icon: 'trash', label: 'Retirer du club', danger: true, run: async () => {
      if (!(await ask({ title: `Retirer ${m.name} ?`, text: 'Son compte perd tout accès. Sa fiche et ses stats restent dans le club.', ok: 'Retirer', danger: true }))) return;
      if (p) save('people', { id: p.id, uid: null });
      remove('members', m.id);
      toast('Membre retiré');
    } },
  ]);
}

export function Members() {
  if (!isAdmin() && !can('invites')) return denied;
  if (state.mode !== 'online') {
    return { title: 'Membres', body: empty('key', 'Pas encore en ligne', "Les comptes et les invitations marchent une fois la base de l'équipe connectée.", btn('Mettre en ligne', { kind: 'red', onclick: () => go('reglages') })) };
  }
  const order = { admin: 0, coach: 1, player: 2 };
  const members = list('members').sort((a, b) => (order[a.role] ?? 3) - (order[b.role] ?? 3) || a.name.localeCompare(b.name, 'fr'));
  const invites = list('invites', (i) => i.uses < i.maxUses && i.expiresAt > Date.now()).sort((a, b) => a.expiresAt - b.expiresAt);
  return {
    title: 'Membres et invitations',
    fab: { label: 'Inviter', run: inviteSheet },
    body: [
      invites.length > 0 && section('Codes en attente', null, h('div.rows', invites.map((i) => row({
        lead: h('span', { style: { color: 'var(--red-2)' } }, icon('key')), title: backend().showCode(i.id),
        sub: [i.role === 'admin' && 'Admin', person(i.personId)?.name, i.roles ? rolesText(i.roles) || (i.role !== 'admin' && roleLabel(i.role)) : [roleLabel(i.role), ...i.teamIds.map((t) => team(t)?.name).filter(Boolean)].join(', '), i.maxUses > 1 && `${i.uses}/${i.maxUses} utilisés`, `jusqu’au ${f.tiny(i.expiresAt)}`].filter(Boolean).join(' · '),
        onclick: () => menu(backend().showCode(i.id), [
          { icon: 'share', label: 'Revoir et envoyer', run: () => showInvite(i.id, i) },
          { icon: 'trash', label: 'Annuler ce code', danger: true, run: () => { remove('invites', i.id); toast('Code annulé'); } },
        ]),
      })))),
      isAdmin() ? section(`Comptes (${members.length})`, null, h('div.rows', members.map((m) => row({
        lead: avatar(person(m.personId) || m, 42), title: m.name, onclick: () => memberMenu(m),
        sub: (person(m.personId) && rolesText(rolesOf(person(m.personId)))) || m.email,
        end: [m.status === 'blocked' && tag('Bloqué', 'bad'), !m.coachOf?.length && tag(m.id === state.club?.ownerUid ? 'Propriétaire' : roleLabel(m.role), m.role === 'admin' ? 'red' : ''), chevron()],
      })))) : h('p.muted', 'Seul un admin voit la liste des comptes.'),
    ],
  };
}

/* ---------- Droits ---------- */

export function Rights(_, { refresh }) {
  if (state.member?.role !== 'admin' || state.preview) return denied;
  const st = ui('rights', { role: 'coach' });
  const p = state.roles[st.role];
  const set = (key, v) => saveRoles({ ...state.roles, [st.role]: { ...state.roles[st.role], [key]: v } }); // relu à chaque fois : l'écran peut dater d'avant
  const name = roleLabel(st.role).toLowerCase();
  return {
    title: 'Droits de chaque rôle',
    body: [
      segment(ROLES.filter((r) => r.id !== 'admin'), st.role, (v) => { st.role = v; refresh(); }, 'Rôle'),
      h('p.muted', `Coche ce qu’un ${name} peut faire. Les changements s’appliquent tout de suite. Un admin, lui, peut toujours tout faire.${st.role === 'coach' ? ' Un joueur qui coache aussi une autre équipe a ces droits-là, dans cette équipe seulement.' : ''}`),
      h('div.card.flush', { style: { padding: '4px 16px' } }, PERMS.map((x) => toggle(x.label, p[x.id], (v) => set(x.id, v), { hint: x.hint }))),
      h('div.card.flush', { style: { padding: '4px 16px' } }, toggle('Seulement ses équipes', p[OWN_TEAMS], (v) => set(OWN_TEAMS, v), { hint: `Limite ces droits aux équipes dont il fait partie. ${st.role === 'player' ? 'Coché ou non, il ne lit jamais la discussion d’une autre équipe.' : 'Décoché, il lit aussi la discussion des autres équipes.'}` })),
      btn(`Voir le site comme un ${name}`, { icon: 'eye', block: true, onclick: () => { patch({ preview: st.role }); go('accueil'); } }),
    ],
  };
}

/* ---------- Stats suivies ---------- */

function customSheet(c) {
  const d = { label: '', agg: 'mean', low: false, ...c };
  const l = sheet({
    title: c ? 'Modifier la stat' : 'Nouvelle stat', modal: true,
    body: h('div.fields',
      field('Nom', input({ value: d.label, maxlength: 24, placeholder: 'Vols d’objectifs', oninput: (e) => { d.label = e.target.value; } })),
      field('Afficher', select([{ id: 'mean', label: 'La moyenne par partie' }, { id: 'sum', label: 'Le total' }], d.agg, (v) => { d.agg = v; })),
      h('div.field', toggle('Moins il y en a, mieux c’est', d.low, (v) => { d.low = v; })),
      h('p.hint', 'Elle se remplit à la main dans chaque match, avec « Saisir toutes les stats ».')),
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', { kind: 'red', onclick: () => {
      if (!d.label.trim()) { toast('Il manque un nom', { kind: 'bad' }); return; }
      const all = state.settings.custom || [];
      const item = { id: c?.id || uid(), label: d.label.trim(), agg: d.agg, low: d.low };
      saveSettings({ ...state.settings, custom: c ? all.map((x) => (x.id === c.id ? item : x)) : [...all, item] });
      l.close();
    } })],
  });
}

export function TrackedStats() {
  if (!can('club')) return denied;
  const off = () => state.settings.off || [];
  const custom = state.settings.custom || [];
  return {
    title: 'Stats suivies',
    fab: { label: 'Stat', run: () => customSheet() },
    body: [
      h('p.muted', 'Champion, kills, morts et assists sont toujours suivis. Décoche ce que ton équipe n’utilise pas : les chiffres déjà saisis sont gardés.'),
      h('div.card.flush', { style: { padding: '4px 16px' } }, PLAYER_STATS.map((s) => toggle(s.label, !off().includes(s.k), (v) => saveSettings({ ...state.settings, off: v ? off().filter((x) => x !== s.k) : [...off(), s.k] })))),
      section('Stats créées par le club', null, custom.length ? h('div.rows', custom.map((c) => row({
        lead: h('span', { style: { color: 'var(--red-2)' } }, icon('star')), title: c.label, sub: c.agg === 'sum' ? 'Total' : 'Moyenne par partie', end: chevron(),
        onclick: () => menu(c.label, [
          { icon: 'edit', label: 'Modifier', run: () => customSheet(c) },
          { icon: 'trash', label: 'Supprimer', danger: true, run: async () => { if (await ask({ title: `Supprimer « ${c.label} » ?`, text: 'Elle disparaîtra des fiches et des classements.', ok: 'Supprimer', danger: true })) saveSettings({ ...state.settings, custom: custom.filter((x) => x.id !== c.id) }); } },
        ]),
      }))) : h('p.muted', 'Aucune pour le moment. Tu peux en créer autant que tu veux.')),
    ],
  };
}

/* ---------- Types de matchs et champions ---------- */

function nameSheet({ title, value = '', placeholder, onSave }) {
  let v = value;
  const l = sheet({
    title, cls: 'small', modal: true, body: field('Nom', input({ value, maxlength: 30, placeholder, oninput: (e) => { v = e.target.value; } })),
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', { kind: 'red', onclick: () => { if (!v.trim()) return; if (onSave(v.trim()) !== false) l.close(); } })],
  });
}

export function Lists() {
  if (!can('club')) return denied;
  const types = matchTypes();
  const extra = state.settings.champions || [];
  const setTypes = (matchTypesNext) => saveSettings({ ...state.settings, matchTypes: matchTypesNext });
  return {
    title: 'Types de matchs et champions',
    body: [
      section('Types de matchs', btn('Ajouter', { small: true, icon: 'plus', onclick: () => nameSheet({ title: 'Nouveau type', placeholder: 'Coupe, ligue…', onSave: (label) => setTypes([...types, { id: uid(), label }]) }) }),
        h('div.rows', types.map((t, i) => row({
          title: t.label, sub: f.plural(matches().filter((m) => m.type === t.id).length, 'match', 'matchs'), end: chevron(),
          onclick: () => menu(t.label, [
            { icon: 'edit', label: 'Renommer', run: () => nameSheet({ title: 'Renommer', value: t.label, onSave: (label) => setTypes(types.map((x) => (x.id === t.id ? { ...x, label } : x))) }) },
            i > 0 && { icon: 'up', label: 'Monter', run: () => { const n = [...types]; n.splice(i - 1, 0, n.splice(i, 1)[0]); setTypes(n); } },
            types.length > 1 && { icon: 'trash', label: 'Supprimer', danger: true, run: async () => { if (await ask({ title: `Supprimer « ${t.label} » ?`, text: 'Les matchs déjà rangés dans ce type restent, sous le nom « Match ».', ok: 'Supprimer', danger: true })) setTypes(types.filter((x) => x.id !== t.id)); } },
          ]),
        }))), types.length < DEFAULT_MATCH_TYPES.length && btn('Remettre la liste de départ', { small: true, kind: 'plain', onclick: () => setTypes(DEFAULT_MATCH_TYPES) })),
      section('Champions ajoutés', btn('Ajouter', { small: true, icon: 'plus', onclick: () => nameSheet({
        title: 'Nouveau champion', placeholder: 'Nom du champion',
        onSave: (name) => {
          if (matchChampion(name)) { toast(`${name} est déjà dans la liste`, { kind: 'bad' }); return false; }
          saveSettings({ ...state.settings, champions: [...extra, { id: name.replace(/[^\p{L}\p{N}]/gu, '') || uid(), name }] });
          return true;
        },
      }) }),
      h('p.muted', 'Quand Riot sort un champion dans Wild Rift, ajoute-le ici : il apparaît aussitôt partout sur le site.'),
      extra.length > 0 && h('div.rows', extra.map((c) => row({ title: c.name, end: iconBtn('trash', `Retirer ${c.name}`, () => saveSettings({ ...state.settings, champions: extra.filter((x) => x.id !== c.id) })) })))),
    ],
  };
}

/* ---------- Sauvegarde ---------- */

const DATA = COLLECTIONS.filter((c) => !['slots', 'members', 'invites'].includes(c)); // les soirs libres se périment en quelques jours
const LABELS = { teams: ['équipe'], people: ['fiche'], matches: ['match', 'matchs'], events: ['évènement'], drafts: ['composition'], notes: ['note'], news: ['annonce'], solo: ['relevé WRstats', 'relevés WRstats'], rivals: ['fiche adverse', 'fiches adverses'], faces: ['portrait de champion', 'portraits de champions'] };
const stampName = () => f.toDateInput(Date.now());

export function backupData() {
  const data = Object.fromEntries(DATA.map((c) => [c, list(c).map(({ uid: account, ...d }) => d)]));
  return { app: 'exode', format: 1, version: APP_VERSION, at: Date.now(), club: { name: state.club?.name || '', tag: state.club?.tag || '', logo: state.club?.logo || '' }, settings: state.settings, data };
}

function csv() {
  const cols = PLAYER_STATS;
  const custom = state.settings.custom || [];
  const cell = (v) => { const t = v === null || v === undefined ? '' : String(v).replace('.', typeof v === 'number' ? ',' : '.'); return /[;"\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t; };
  const head = ['Date', 'Équipe', 'Adversaire', 'Type', 'Partie', 'Résultat', 'Côté', 'Durée (s)', 'Camp', 'Joueur', 'Voie', 'Champion', 'Kills', 'Morts', 'Assists', ...cols.map((c) => c.label), ...custom.map((c) => c.label)];
  // Un match observé n'est pas le nôtre : la colonne « Camp » donne l'équipe du joueur
  const lines = gamesOf([...matches(), ...watched()]).flatMap(({ m, g, gi }) => [...(g.p || []).map((p) => [p, m.watch ? m.opp0?.name || 'Équipe 1' : 'Nous']), ...(g.e || []).map((p) => [p, m.watch ? m.opp?.name || 'Équipe 2' : 'Adversaire'])].map(([p, camp]) => [
    `${f.toDateInput(m.at)} ${f.toTimeInput(m.at)}`, m.watch ? `Observé : ${m.opp0?.name || 'Équipe 1'}` : team(m.teamId)?.name, m.opp?.name, matchTypes().find((t) => t.id === m.type)?.label, gi + 1, g.win ? 'Victoire' : 'Défaite', g.side === 'blue' ? 'Bleu' : g.side === 'red' ? 'Rouge' : '', g.dur,
    camp, person(p.pid)?.name || p.name || (p.pid ? 'Ancien membre' : ''), laneOf(p.lane)?.label, p.champ ? champName(p.champ) : '', p.k, p.d, p.a, ...cols.map((c) => p[c.k]), ...custom.map((c) => p.x?.[c.id]),
  ]));
  return `\ufeff${[head, ...lines].map((r) => r.map(cell).join(';')).join('\r\n')}`;
}

export async function importData(b) {
  if (b?.app !== 'exode' || !b.data) throw new Error('format');
  for (const c of DATA) {
    for (const { uid: account, createdBy, createdAt, updatedAt, updatedBy, ...doc } of b.data[c] || []) {
      if (doc.id) save(c, createdAt && state.mode === 'local' ? { ...doc, createdAt } : doc);
    }
  }
  if (b.settings) saveSettings({ ...state.settings, ...b.settings });
}

export const countText = (b) => DATA.filter((c) => b.data[c]?.length).map((c) => f.plural(b.data[c].length, ...LABELS[c])).join(', ');

export function Backup() {
  if (!isAdmin()) return denied;
  const file = (name, mime, text) => { web.saveFile(name, mime, text); toast('Fichier enregistré dans tes téléchargements', { kind: 'good' }); };
  const restore = async () => {
    const [chosen] = await chooseFiles('.json,application/json');
    if (!chosen) return;
    try {
      const b = JSON.parse(await chosen.text());
      if (b.app !== 'exode' || !b.data) throw new Error('format');
      const ok = await ask({ title: 'Restaurer cette sauvegarde ?', text: `Elle date du ${f.dayLong(b.at).toLowerCase()} et contient ${countText(b) || 'aucune donnée'}. Ce qui existe déjà avec le même identifiant sera remplacé ; le reste est gardé.`, ok: 'Restaurer', danger: true });
      if (!ok) return;
      await importData(b);
      toast('Sauvegarde restaurée', { kind: 'good' });
    } catch { toast("Ce fichier n'est pas une sauvegarde EXODE", { kind: 'bad' }); }
  };
  return {
    title: 'Sauvegarde et export',
    body: [
      h('p.muted', countText(backupData()) || 'Le club est encore vide.'),
      h('div.rows',
        row({ lead: icon('download'), title: 'Enregistrer une sauvegarde', sub: 'Tout le club dans un fichier', onclick: () => file(`exode-sauvegarde-${stampName()}.json`, 'application/json', JSON.stringify(backupData())) }),
        row({ lead: icon('stats'), title: 'Exporter les stats pour Excel', sub: 'Une ligne par joueur et par partie', onclick: () => file(`exode-stats-${stampName()}.csv`, 'text/csv', csv()) }),
        row({ lead: icon('upload'), title: 'Restaurer une sauvegarde', sub: 'Depuis un fichier EXODE', onclick: restore })),
      state.mode === 'online' && h('p.muted', 'Les comptes et les mots de passe ne sont pas dans la sauvegarde.'),
      h('a.link', { href: link('plus') }, 'Retour au menu'),
    ],
  };
}
