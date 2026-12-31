// Écrans avant l'entrée dans l'app : premier lancement, connexion, code d'invitation.
import { h, mount } from '../core/dom.js';
import { banner, icon } from '../core/icons.js';
import { state } from '../core/store.js';
import { backend, useLocal, useOnline, parseFirebaseConfig } from '../core/backend.js';
import { pref } from '../core/kv.js';
import * as web from '../core/web.js';
import { btn, field, input, area, segment, sheet, toast, rulesSteps } from '../ui/kit.js';

// Un lien d'invitation (#/invitation/CODE) garde son code jusqu'à l'arrivée dans le club, et ouvre « Nouveau compte »
const st = { tab: '', email: pref.get('email', '') };

const head = (text) => h('div.gate-l', h('h1', banner()), text && h('p', text));

// Formulaire avec message d'erreur et bouton bloqué pendant l'envoi
function form(kids, label, onSubmit) {
  const err = h('p.err', { role: 'alert' });
  const go = btn(label, { kind: 'red', block: true, submit: true });
  return h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      if (go.disabled) return;
      err.textContent = '';
      go.disabled = true;
      try { await onSubmit(); } catch (x) { err.textContent = x.friendly || backend().explain?.(x) || String(x.message || x); } finally { go.disabled = false; }
    },
  }, kids, err, go);
}
const stop = (friendly) => { throw Object.assign(new Error(friendly), { friendly }); };

/* ---------- Premier lancement, sans base connectée ---------- */

export function configSheet() {
  let text = '';
  const box = area({ rows: 8, placeholder: 'const firebaseConfig = { apiKey: "…", … }', spellcheck: 'false', autocapitalize: 'off', oninput: (e) => { text = e.target.value; } });
  const l = sheet({
    title: 'Connecter la base de l’équipe', modal: true,
    body: h('div.stack', h('p.lead', 'Colle ici le bloc « firebaseConfig » copié depuis la console Firebase. Il est le même pour toute l’équipe.'), box,
      btn('Coller', { small: true, icon: 'copy', onclick: async () => { text = await web.paste(); box.value = text; } })),
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Connecter', { kind: 'red', onclick: async () => {
      const cfg = parseFirebaseConfig(text);
      if (!cfg) { toast('Il manque une partie du bloc : reprends-le en entier', { kind: 'bad' }); return; }
      pref.set('firebase', cfg);
      l.close();
      try { await useOnline(); } catch (e) { pref.set('firebase', null); toast(`Connexion impossible : ${e.message}`, { kind: 'bad' }); }
    } })],
  });
}

function welcome() {
  return h('div.gate', head('Matchs, stats, calendrier et compos de ton équipe Wild Rift, au même endroit.'),
    h('div.stack',
      btn('Connecter la base de l’équipe', { kind: 'red', icon: 'database', block: true, onclick: configSheet }),
      btn('Commencer sans la base', { kind: 'plain', block: true, onclick: useLocal })),
    h('p.muted', 'Sans la base, toi seul vois tes données. Tu pourras les envoyer à l’équipe plus tard.'));
}

/* ---------- Connexion ---------- */

// Déconnecté par un admin (voir sentOut) : dire pourquoi, jusqu'à la prochaine connexion
const SENT_OUT = {
  gone: ['Tu ne fais plus partie du club', 'Un admin a retiré ton compte. Pour revenir, demande une nouvelle invitation.'],
  closed: ['Ta session a été fermée', 'Un admin l’a fermée. Ton accès n’a pas changé : reconnecte-toi.'],
};

function auth() {
  const box = h('div.gate');
  let password = '';
  const why = SENT_OUT[pref.get('sentOut')];
  st.tab ||= pref.get('invite') && !st.email ? 'up' : 'in'; // déjà venu sur cet appareil : il a un compte
  function draw() {
    const signup = st.tab === 'up';
    mount(box, head(!signup ? 'Connecte-toi avec ton compte EXODE : le même que dans l’app.' : pref.get('invite') ? 'Crée ton compte pour rejoindre l’équipe.' : 'Crée ton compte, puis entre le code donné par ton admin.'),
      why && h('div.card.stack.told', { role: 'status' }, icon('logout', 24), h('div', h('strong', why[0]), h('p', why[1]))),
      segment([{ id: 'in', label: 'Connexion' }, { id: 'up', label: 'Nouveau compte' }], st.tab, (v) => { st.tab = v; draw(); }, 'Connexion ou inscription'),
      form([
        field('Email', input({ type: 'email', value: st.email, autocomplete: 'username', inputmode: 'email', autocapitalize: 'off', required: true, oninput: (e) => { st.email = e.target.value; } })),
        field('Mot de passe', input({ type: 'password', autocomplete: signup ? 'new-password' : 'current-password', required: true, minlength: signup ? 8 : 1, oninput: (e) => { password = e.target.value; } }), { hint: signup ? '8 caractères minimum.' : null }),
      ], signup ? 'Créer mon compte' : 'Se connecter', async () => {
        const email = st.email.trim();
        if (signup && password.length < 8) stop('Mot de passe trop court : 8 caractères minimum.');
        await (signup ? backend().signUp(email, password) : backend().signIn(email, password));
        pref.set('email', email);
        pref.set('sentOut', null);
      }),
      !signup && btn('Mot de passe oublié', { kind: 'plain', onclick: async () => {
        const email = st.email.trim();
        if (!email) { toast('Écris d’abord ton email', { kind: 'bad' }); return; }
        try { await backend().resetPassword(email); } catch (e) { if (e.code !== 'auth/user-not-found') { toast(backend().explain(e), { kind: 'bad' }); return; } }
        toast('Si ce compte existe, un email vient de partir', { kind: 'good' });
      } }),
      pref.get('visite') && h('p.center', h('a.link', { href: './' }, 'Voir la page de l’équipe')));
  }
  draw();
  return box;
}

/* ---------- Arrivée dans le club ---------- */

const signOutBtn = () => btn('Changer de compte', { kind: 'plain', icon: 'logout', onclick: () => backend().logout() });

// Personne n'a encore créé le club, ou il vient d'être créé par ce compte et son accès arrive
const founding = () => !state.club || state.club.ownerUid === state.user?.uid;

function join() {
  if (!state.clubKnown) return waiting();
  let name = '';
  const nameField = (hint) => field('Ton pseudo', input({ value: '', maxlength: 24, required: true, autocomplete: 'nickname', oninput: (e) => { name = e.target.value; } }), { hint });
  if (founding()) {
    let club = 'EXODE';
    let tagv = 'EXD';
    return h('div.gate', head('La base est vide : tu es la première personne à te connecter, donc tu seras admin.'),
      form([nameField(), h('div.fields', field('Nom du club', input({ value: club, maxlength: 30, required: true, oninput: (e) => { club = e.target.value; } }), { half: true }), field('Tag', input({ value: tagv, maxlength: 6, oninput: (e) => { tagv = e.target.value; } }), { half: true }))],
        'Créer le club', () => backend().createClub({ clubName: club.trim(), tag: tagv.trim().toUpperCase(), name: name.trim() })
          .catch((e) => { if (e.code === 'permission-denied') stop('La base a refusé. Vérifie que les règles publiées dans Firebase sont à jour.'); throw e; })), signOutBtn());
  }
  let code = pref.get('invite', '');
  return h('div.gate', head(`Entre le code d’invitation pour rejoindre ${state.club.name}.`),
    form([nameField('Le même que dans Wild Rift : tes parties déjà enregistrées iront sur ta fiche.'), field('Code d’invitation', input({ class: 'num', value: code && backend().showCode(code), placeholder: 'ABCD-2345', maxlength: 12, required: true, autocapitalize: 'characters', spellcheck: 'false', style: { fontSize: '22px', letterSpacing: '.08em' }, oninput: (e) => { code = e.target.value; } }), { hint: 'Demande-le à un admin du club.' })],
      'Rejoindre', async () => { await backend().join(code, name.trim()); pref.set('invite', null); }), signOutBtn());
}

function waiting() {
  const late = h('div.stack', { style: { visibility: 'hidden', textAlign: 'center' } }, h('p.muted', 'La connexion prend du temps. Vérifie ton réseau.'), btn('Réessayer', { small: true, onclick: () => location.reload() }));
  setTimeout(() => { late.style.visibility = 'visible'; }, 7000);
  return h('div.boot', h('div.stack', { style: { justifyItems: 'center', gap: '26px' } }, banner(), late));
}

const blocked = () => h('div.gate', h('div.gate-l', h('span', { style: { color: 'var(--loss)' } }, icon('lock', 54)), h('h2', 'Ton accès est coupé'), h('p', 'Un admin du club l’a coupé pour l’instant. Contacte-le pour en savoir plus.')), signOutBtn());

const closed = () => h('div.gate',
  h('div.gate-l', h('span', { style: { color: 'var(--loss)' } }, icon('lock', 54)), h('h2', 'La base n’est pas prête'),
    h('p', 'Ses règles de sécurité ne sont pas encore publiées.')),
  rulesSteps(), h('p.muted', 'Attends une minute après la publication, puis réessaie.'),
  btn('Réessayer', { kind: 'red', block: true, onclick: () => location.reload() }), signOutBtn());

let drawn = '';
const signature = () => `${state.phase}|${state.phase === 'join' ? `${state.clubKnown}|${founding()}` : ''}`;

export function gate() {
  drawn = signature();
  return { welcome, auth, join, blocked, closed }[state.phase]?.() || waiting();
}
// Redessiné seulement si l'écran à montrer change, pour ne pas effacer une saisie
Object.defineProperty(gate, 'live', { get: () => drawn !== signature() });
