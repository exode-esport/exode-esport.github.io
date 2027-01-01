import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, patch, myPerson, isAdmin } from '../core/store.js';
import { backend, onlineConfig, useOnline } from '../core/backend.js';
import { pref, kvSet } from '../core/kv.js';
import * as f from '../core/format.js';
import { APP_VERSION } from '../config.js';
import { gameVersion } from '../core/game-data.js';
import { section, btn, iconBtn, sheet, field, input, ask, toast, row, avatar } from '../ui/kit.js';
import { link, go } from '../app.js';
import { roleName } from './person-edit.js';
import { configSheet } from './gate.js';
import { phone, android, installed } from '../core/device.js';
import * as web from '../core/web.js';
import { installable, install } from '../core/install.js';
import { leave } from '../core/voice.js';
import { draftMatch } from './match-edit.js';
import { dropAll } from '../core/youtube.js';
import { backupData, countText } from './admin.js';

const pass = (props) => input({ type: 'password', required: true, ...props });

// Petite fenêtre avec champs de mot de passe et message d'erreur
function secretSheet({ title, intro, fields, ok, danger, run }) {
  const err = h('p.err', { role: 'alert' });
  const go2 = btn(ok, { kind: danger ? 'danger' : 'red', onclick: async () => {
    err.textContent = '';
    go2.disabled = true;
    try { if (await run() !== false) l.close(); } catch (e) { err.textContent = e.friendly || backend().explain?.(e) || e.message; } finally { go2.disabled = false; }
  } });
  const l = sheet({ title, modal: true, body: h('div.stack', intro && h('p.lead', intro), h('div.fields', fields), err), foot: [btn('Annuler', { onclick: () => l.close() }), go2] });
}
const fail = (friendly) => { throw Object.assign(new Error(friendly), { friendly }); };

function changePassword() {
  let a = '';
  let b = '';
  secretSheet({
    title: 'Changer mon mot de passe', ok: 'Changer',
    fields: [field('Mot de passe actuel', pass({ autocomplete: 'current-password', oninput: (e) => { a = e.target.value; } })), field('Nouveau mot de passe', pass({ autocomplete: 'new-password', oninput: (e) => { b = e.target.value; } }), { hint: '8 caractères minimum.' })],
    run: async () => {
      if (b.length < 8) fail('Le nouveau mot de passe est trop court.');
      await backend().changePassword(a, b);
      toast('Mot de passe changé', { kind: 'good' });
    },
  });
}

function deleteAccount() {
  if (state.club?.ownerUid === state.user.uid) {
    ask({ title: 'Impossible pour le moment', text: 'Tu es propriétaire du club. Transmets-le d’abord à un autre admin, dans Plus puis Le club.', ok: 'Ouvrir', cancel: 'Fermer' }).then((x) => x && go('admin/club'));
    return;
  }
  let a = '';
  secretSheet({
    title: 'Supprimer mon compte', ok: 'Supprimer définitivement', danger: true,
    intro: 'Ton compte et ton accès disparaissent pour de bon. Ta fiche et tes stats restent dans le club : demande à un admin de les supprimer si tu le souhaites.',
    fields: field('Mot de passe', pass({ autocomplete: 'current-password', oninput: (e) => { a = e.target.value; } })),
    run: () => { leave(); dropAll(); return backend().deleteAccount(a); },
  });
}

/* ---------- Écran d'accueil ---------- */

const steps = () => sheet({
  title: 'Sur ton écran d’accueil', cls: 'small',
  body: h('div.stack-l', h('ol.steps',
    h('li', h('div', 'Touche « Partager », le carré avec une flèche vers le haut.')),
    h('li', h('div', 'Descends dans la liste, puis touche « Sur l’écran d’accueil ».')),
    h('li', h('div', 'Touche « Ajouter ». Ouvre ensuite EXODE depuis sa nouvelle icône, et connecte-toi une fois.')))),
});
const put = () => (installable() === 'ask' ? install() : steps());

// Une ligne dans Réglages ; sur l'accueil, une fois, avec de quoi la faire disparaître
export function installRow() {
  return installable() && row({ lead: icon('download'), title: 'Mettre EXODE sur l’écran d’accueil', sub: 'Il s’ouvre comme une app, en plein écran', onclick: put, end: icon('right', 18) });
}
export function installCard() {
  if (!installable() || !phone || pref.get('noInstall')) return null;
  return h('div.rows', row({
    lead: h('span', { style: { color: 'var(--red-2)' } }, icon('download')), title: 'EXODE sur ton écran d’accueil', sub: 'Il s’ouvre comme une app, en plein écran',
    end: [btn('Ajouter', { small: true, kind: 'red', onclick: put }), iconBtn('x', 'Ne plus proposer', () => { pref.set('noInstall', true); patch({}); })],
  }));
}

/* ---------- Écran principal ---------- */

export function Settings() {
  const online = state.mode === 'online';
  const me = myPerson();
  const toOnline = async () => {
    const b = backupData();
    if (countText(b)) await kvSet('toImport', b); // proposé à nouveau une fois le club créé
    if (onlineConfig()) await useOnline(); else configSheet();
  };
  return {
    title: 'Réglages',
    body: [
      section('Mon compte', null, h('div.rows',
        row({ lead: avatar(me || { name: state.member?.name }, 44), title: me?.name || state.member?.name || 'Moi', sub: online ? state.user?.email : 'Club pas encore en ligne', href: me ? link(`fiche/${me.id}`) : null, end: h('span', roleName(state.member)) }),
        online && row({ lead: icon('lock'), title: 'Changer mon mot de passe', onclick: changePassword, end: icon('right', 18) }),
        online && row({ lead: icon('logout'), title: 'Se déconnecter', onclick: async () => {
          const wait = state.pending ? ` ${f.plural(state.pending, 'changement')} en attente de réseau ${state.pending > 1 ? 'seront perdus' : 'sera perdu'}.` : '';
          const lost = draftMatch() ? ' Le match que tu as commencé sans l’enregistrer sera perdu.' : '';
          if (await ask({ title: 'Se déconnecter ?', text: `Les données de l’équipe seront effacées de cet appareil et reviendront à la prochaine connexion.${wait}${lost}`, ok: 'Se déconnecter' })) { leave(); dropAll(); backend().logout(); }
        } }))),
      installRow() && section('Cet appareil', null, h('div.rows', installRow())),
      !online && section('Partager avec l’équipe', null, h('div.card.stack', h('p.lead', 'Ce club n’est pas encore en ligne : toi seul le vois. Connecte la base en ligne pour que toute l’équipe partage les mêmes données.'),
        btn('Connecter la base en ligne', { kind: 'red', icon: 'upload', onclick: toOnline }),
        btn('Tout effacer et recommencer', { kind: 'danger', icon: 'trash', onclick: async () => {
          if (!(await ask({ title: 'Tout effacer ?', text: `${countText(backupData()) || 'Le club'} : tout sera supprimé de cet appareil, sans retour possible.`, ok: 'Tout effacer', danger: true }))) return;
          await backend().wipe();
          pref.set('mode', null);
          location.replace(location.pathname);
        } }))),
      online && !state.preview && isAdmin() && h('p.muted', `Base Firebase : ${onlineConfig()?.projectId || ''}`),
      section('À propos', null, h('div.card.stack',
        h('p', `EXODE ${APP_VERSION}`),
        h('p.muted', `Champions et objets : bibliothèque officielle de Wild Rift${gameVersion() ? `, version ${gameVersion()}` : ''}. Images © Riot Games.`),
        h('p.muted', 'Lecture des captures : ONNX Runtime et PaddleOCR, logiciels libres (', h('a.link', { href: 'vendor/lecteur/LICENCES.txt', target: '_blank', rel: 'noopener' }, 'licences'), ').'),
        h('p', h('a.link', { href: 'confidentialite.html', target: '_blank', rel: 'noopener' }, 'Confidentialité')),
        android && !installed && h('p.muted', 'L’ancienne app Android (1.4.1) marche toujours, avec les mêmes comptes : ', h('button.link', { onclick: () => web.openUrl(`${web.home()}EXODE.apk`) }, 'la télécharger'), '.'),
        h('p.muted', 'EXODE n’est pas approuvée par Riot Games et ne reflète pas les opinions de Riot Games ni de toute personne impliquée dans la production ou la gestion des propriétés de Riot Games. Riot Games et toutes les propriétés associées sont des marques commerciales ou déposées de Riot Games, Inc.'))),
      online && btn('Supprimer mon compte', { kind: 'danger', small: true, onclick: deleteAccount }),
    ],
  };
}
