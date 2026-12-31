import { h, mount } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, isAdmin, can, person, myPerson, team, nameOf, roomName } from '../core/store.js';
import * as f from '../core/format.js';
import * as v from '../core/voice.js';
import { ios, android, installed } from '../core/device.js';
import { btn, iconBtn, section, row, field, select, avatar, teamLogo, tag, menu, ask, toast, empty } from '../ui/kit.js';
import { link, go } from '../app.js';
import { rulesNeeded } from './common.js';

v.setVoiceMessage((text) => toast(text, { kind: 'bad', ms: 6000 }));

let sliding = null; // curseur tenu par le doigt : on ne redessine pas dessous

// Bloc qui se redessine tout seul quand le vocal change. key : ce qui oblige à tout refaire ; light : le reste, souvent.
function live(el, key, draw, light = () => {}) {
  let last;
  const run = () => {
    const k = JSON.stringify(key());
    if (k !== last && !(sliding && el.contains(sliding))) { last = k; mount(el, draw()); }
    light(el);
  };
  run();
  const stop = v.onVoice(() => { if (el.isConnected) run(); else stop(); });
  el.update = run;
  return el;
}

// Cercle vert autour de ceux qui parlent
function glow(el) {
  const now = v.voice();
  if (!now) return;
  const on = new Set([now.speaking && now.me, ...now.peers.filter((p) => p.speaking).map((p) => p.uid)]);
  for (const x of el.querySelectorAll('[data-uid]')) x.classList.toggle('talks', on.has(x.dataset.uid));
}

const face = (x, uid, size = 42) => h('span.talker', { data: { uid } }, avatar(person(x?.person) || x, size));

/* ---------- Barre au-dessus des onglets ---------- */

export function voiceBar(hidden) {
  const bar = h('div.vbar', { role: 'group', 'aria-label': 'Vocal en cours' });
  return live(bar, () => {
    const now = v.voice();
    const on = !!now && !hidden();
    document.documentElement.classList.toggle('in-voice', on);
    return on && [now.room, now.muted, now.mic, trouble(now), now.peers.map((p) => [p.uid, p.state === 'on'])];
  }, () => {
    const now = v.voice();
    if (!now || hidden()) return null;
    const here = now.peers.filter((p) => p.state === 'on');
    return [
      h('a.vbar-t', { href: link('vocal') }, h('span.talker', { data: { uid: 'any' } }, icon('headset', 20)),
        h('span.row-t', h('b', roomName(now.room)), h('small', trouble(now) || (here.length ? here.map(nameOf).join(', ') : 'Personne d’autre pour l’instant')))),
      now.mic && iconBtn(now.muted ? 'mic-off' : 'mic', now.muted ? 'Activer le micro' : 'Couper le micro', () => v.mute(!v.voice().muted), { kind: now.muted ? 'off' : '' }),
      iconBtn('hangup', 'Quitter le vocal', () => v.leave(), { kind: 'bad' }),
    ];
  }, (el) => {
    const now = v.voice();
    el.querySelector('[data-uid=any]')?.classList.toggle('talks', !!now && (now.speaking || now.peers.some((p) => p.speaking)));
  });
}

const trouble = (now) => (now.tap ? 'Touche l’écran pour entendre les autres' : now.silenced ? 'Une autre app utilise le micro' : '');

/* ---------- Accueil ---------- */

const list = (names) => (names.length > 3 ? `${names.slice(0, 2).join(', ')} et ${names.length - 2} autres` : names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0]);

// Salons où il y a quelqu'un, sauf celui où l'on est déjà : la barre du bas s'en occupe
export function voiceCard() {
  if (state.mode !== 'online' || !can('voice') || !state.seats) return null;
  const busy = v.rooms().map((r) => ({ ...r, people: v.seatsIn(r.id) })).filter((r) => r.people.length).sort((a, b) => b.people.length - a.people.length);
  if (!busy.length) return null;
  return live(h('div.rows.vhome'), () => v.voice()?.room, () => busy.filter((r) => r.id !== v.voice()?.room).map((r) => row({
    lead: h('span.vlead', icon('headset')), title: `Vocal · ${roomName(r.id)}`, sub: `${list(r.people.map(nameOf))} ${r.people.length > 1 ? 'y sont' : 'y est'}`,
    end: v.available() && joinBtn(r.id),
  })));
}

const joinBtn = (id, quiet) => live(h('span'), () => [v.joining(), v.voice()?.room], () => {
  const here = v.voice()?.room === id;
  const coming = v.joining() === id;
  return btn(here ? 'Ouvrir' : coming ? 'Connexion…' : 'Rejoindre', { small: true, kind: here || quiet ? '' : 'red', disabled: coming, onclick: () => { if (here) go('vocal'); else enter(id); } });
});

function enter(id) {
  if (location.hash !== link('vocal')) go('vocal');
  v.join(id);
}

// La page s'est rechargée en plein vocal
export const voiceBack = () => v.resume((id, again) => toast(`Le vocal « ${roomName(id)} » s’est coupé`, { action: { label: 'Rejoindre', run: () => { go('vocal'); again(); } }, ms: 12000 }));

/* ---------- Écran ---------- */

export function Voice() {
  return { title: 'Vocal', body: live(h('div.stack-l'), shape, () => (v.voice() ? inside() : outside()), glow) };
}

// Tout sauf qui parle et la qualité du réseau, qui changent sans arrêt
function shape() {
  const now = v.voice();
  return now ? [now.room, now.online, now.muted, now.mic, now.why, trouble(now), now.mics, now.outs, now.micId, now.outId, now.peers.map((p) => [p.uid, p.state, p.muted, quality(p)])] : [v.joining()];
}

function outside() {
  if (state.mode !== 'online') return empty('headset', 'Le vocal a besoin de la base en ligne', 'Il sera disponible une fois le club en ligne.');
  if (!can('voice')) return empty('headset', 'Vocal réservé', 'Un admin n’a pas donné ce droit à ton rôle.');
  if (state.seats === null) return rulesNeeded('headset', 'le vocal');
  return [
    h('div.rows', v.rooms().map((r) => {
      const people = v.seatsIn(r.id);
      return row({
        lead: r.id === 'club' ? h('span.vlead', icon('headset')) : teamLogo(team(r.id), 42), title: roomName(r.id),
        sub: people.length ? list(people.map(nameOf)) : 'Personne pour l’instant', end: v.available() ? joinBtn(r.id, !people.length) : people.length > 0 && tag(String(people.length), 'good'),
      });
    })),
    v.joining() && h('div.notice', icon('mic'), h('div', 'Si ton navigateur demande l’accès au micro, accepte.')),
    !v.available() && h('div.notice', icon('info'), h('div', state.preview ? 'Quitte l’aperçu pour rejoindre un salon.' : 'Ce navigateur ne sait pas ouvrir le micro. Ouvre EXODE dans Chrome, Safari, Edge ou Firefox.')),
    section('Bon à savoir', null, h('div.rows', tips())),
  ];
}

// Un site ne peut pas tout faire partout : chacun lit ce qui vaut pour son appareil
const tips = () => (ios ? [
  tip('mic', 'Reste sur cette page pour parler', 'Un iPhone coupe le micro d’un site dès qu’on passe sur une autre app, Wild Rift compris.'),
  tip('headset', 'Mets des écouteurs', 'Sinon les autres risquent de s’entendre eux-mêmes.'),
] : android ? [
  tip('play', 'Rejoins le salon, puis lance Wild Rift', 'Laisse EXODE ouvert derrière. Si ton téléphone coupe la voix pendant la partie, reviens ici : elle repart.'),
  tip('mic-off', 'Laisse le vocal de Wild Rift coupé', 'Android ne donne le micro qu’à une seule app à la fois.'),
  tip('headset', 'Mets des écouteurs', 'Sinon les autres risquent d’entendre ton jeu.'),
] : [
  tip('play', 'Garde cet onglet ouvert', 'La conversation continue pendant que tu fais autre chose. Fermer l’onglet raccroche.'),
  tip('headset', 'Mets un casque', 'Sinon les autres risquent de s’entendre eux-mêmes.'),
]);

const tip = (ic, title, sub) => h('div.row', h('span.vlead', icon(ic, 21)), h('span.row-t.wrap', h('b', title), h('small', sub)));

const quality = (p) => (p.state !== 'on' ? '' : p.lost > 8 || p.rtt > 350 ? 'bad' : p.lost > 3 || p.rtt > 180 ? 'mid' : 'good');

function stateText(p) {
  if (p.state === 'wait') return 'Connexion…';
  if (p.state === 'back') return 'Reconnexion…';
  if (p.state === 'far') return 'Pas de liaison avec toi';
  return [p.muted && 'Micro coupé', quality(p) === 'bad' && 'Réseau faible'].filter(Boolean).join(' · ') || 'Connecté';
}

function inside() {
  const now = v.voice();
  const far = now.peers.filter((p) => p.state === 'far');
  const me = myPerson() || { name: state.member?.name };
  return [
    h('div.hero', h('div', h('h2', roomName(now.room)), h('p.lead', trouble(now) || (now.online ? f.plural(now.peers.length + 1, 'personne') : 'Connexion…'))),
      h('div.btns',
        now.mic ? btn(now.muted ? 'Activer le micro' : 'Couper le micro', { icon: now.muted ? 'mic-off' : 'mic', kind: now.muted ? 'silver' : '', onclick: () => v.mute(!v.voice().muted) })
          : btn(now.why === 'denied' ? 'Autoriser le micro' : 'Réessayer le micro', { icon: 'mic', kind: 'silver', onclick: () => v.askMic() }),
        btn('Quitter', { icon: 'hangup', kind: 'red', onclick: () => v.leave() }))),
    now.tap && h('div.notice', icon('volume'), h('div', h('b', 'Touche l’écran'), ' pour entendre les autres : ton navigateur attend ça pour lancer le son.')),
    now.silenced && h('div.notice', icon('warn'), h('div', h('b', 'On ne t’entend plus.'), ' Une autre app a pris le micro. Si c’est Wild Rift, coupe son vocal : le micro à côté de la mini-carte doit être barré.')),
    !now.mic && h('div.notice', icon('mic-off'), h('div', h('b', 'Tu entends les autres, mais ils ne t’entendent pas.'), ` ${NO_MIC[now.why] || NO_MIC.denied}`)),
    h('div.rows',
      row({ lead: face({ person: me.id, name: me.name }, now.me), title: me.name, sub: !now.mic ? 'Écoute seulement' : now.muted ? 'Micro coupé' : 'Toi', end: now.muted && now.mic && icon('mic-off', 20) }),
      now.peers.map((p) => h('div', row({
        lead: face(p, p.uid), title: nameOf(p), sub: stateText(p), onclick: openPerson(p),
        end: [p.state === 'on' && p.muted && icon('mic-off', 20), h('i.sig', { class: quality(p), 'aria-hidden': 'true' }, h('b'), h('b'), h('b'))],
      }), level(p.uid, nameOf(p)))),
      now.online && !now.peers.length && h('p.muted', 'Les autres apparaîtront ici dès qu’ils rejoindront ce salon.')),
    far.length > 0 && h('div.notice', icon('warn'), h('div', h('b', `${list(far.map(nameOf))} : pas de liaison avec toi.`), ' Un des deux réseaux bloque les liaisons directes. Passe du Wi-Fi à la 4G/5G, ou l’inverse.')),
    section('Réglages', null, h('div.card.flush.vset',
      h('div.vol', h('b', 'Volume de toutes les voix'), level('all', 'toutes les voix')),
      (now.mics.length > 1 || now.outs.length > 1) && h('div.fields',
        now.mics.length > 1 && field('Micro', select(now.mics, now.micId, v.setMic)),
        now.outs.length > 1 && field('Écouteurs ou haut-parleurs', select(now.outs, now.outId, v.setOut))))),
  ];
}

const NO_MIC = {
  denied: installed ? 'Autorise le micro pour EXODE dans les réglages de ton appareil.' : 'Touche l’icône à gauche de l’adresse du site, tout en haut, et autorise le micro.',
  none: 'Aucun micro trouvé. Branche un casque ou un micro : il sera pris tout seul.',
  busy: 'Une autre application utilise le micro. Ferme-la, puis réessaie.',
};

// Volume de quelqu'un, de 0 à 200 %. Le haut-parleur le coupe, puis le remet comme avant.
const before = new Map();
function level(id, name) {
  const text = h('output');
  const cut = h('button.ibtn', { onclick: () => {
    const now = v.gain(id);
    if (now) before.set(id, now);
    set(now ? 0 : before.get(id) || 1);
  } });
  let from = 1;
  const drop = (e) => { if (sliding === e.target) sliding = null; };
  const bar = h('input.range', {
    type: 'range', min: 0, max: 200, step: 5, 'aria-label': `Volume de ${name}`,
    onpointerdown: (e) => { sliding = e.target; from = v.gain(id); },
    oninput: (e) => set(Number(e.target.value) / 100),
    onpointerup: drop,
    onpointercancel: (e) => { drop(e); set(from); }, // le doigt faisait défiler la page
    onchange: (e) => { drop(e); e.target.blur(); },
  });
  function set(x) { v.setGain(id, x); show(); }
  function show() {
    const n = Math.round(v.gain(id) * 100);
    bar.value = n;
    bar.style.setProperty('--v', `${n / 2}%`);
    text.textContent = `${n} %`;
    mount(cut, icon(n ? 'volume' : 'volume-off', 21));
    cut.setAttribute('aria-label', n ? `Ne plus entendre ${name}` : `Entendre ${name}`);
    box.classList.toggle('cut', !n);
  }
  const box = h('div.vlevel', cut, bar, text);
  show();
  return box;
}

// Toucher quelqu'un : sa fiche, ou le choix entre sa fiche et le retirer pour un admin
function openPerson(p) {
  const name = nameOf(p);
  const see = () => go(`fiche/${p.person}`);
  if (!isAdmin()) return person(p.person) && see;
  return () => menu(name, [
    person(p.person) && { icon: 'user', label: 'Voir sa fiche', run: see },
    { icon: 'hangup', label: 'Retirer du vocal', danger: true, run: async () => {
      if (await ask({ title: `Retirer ${name} du vocal ?`, text: 'Cette personne pourra revenir. Pour l’en empêcher, change les droits de son rôle ou bloque son compte.', ok: 'Retirer', danger: true })) v.kick(p.uid);
    } },
  ]);
}
