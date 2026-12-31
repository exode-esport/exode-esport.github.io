// Administration > Page visiteurs : l'ouvrir ou la fermer, la présenter, savoir ce qu'on y voit.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, can } from '../core/store.js';
import { saveSettings } from '../core/backend.js';
import { visit } from '../core/showcase.js';
import * as web from '../core/web.js';
import { section, btn, field, area, toggle, toast, ask, shareText, empty, tag } from '../ui/kit.js';
import { ui } from '../app.js';
import { rulesNeeded, safeUrl } from './common.js';
import { denied } from './admin.js';

const SEEN = ['Les équipes : pseudos, voies et staff', 'Les résultats : Victoire, Défaite ou Égalité, avec le score', 'Les prochains scrims et matchs officiels', 'Les vidéos que tu choisis'];

export function Visitors(_, { refresh }) {
  if (!can('club')) return denied;
  const title = 'Page visiteurs';
  if (state.mode !== 'online') return { title, body: empty('globe', 'Pas encore disponible', 'Cette page a besoin de la base de l’équipe.') };
  if (state.refused.visit) return { title, body: rulesNeeded('globe', 'la page visiteurs') };
  const v = visit();
  const live = !!state.shown?.on;
  const st = ui('visitors', { about: null, links: null }); // textes pas encore enregistrés
  const set = (x) => saveSettings({ ...state.settings, visit: { ...visit(), ...x } });

  const open = async (on, box) => {
    if (on && !(await ask({ title: 'Ouvrir la page à tout le monde ?', text: 'Chacun pourra lire, sans compte, les pseudos des joueurs, les résultats avec leur score et les prochains matchs. Les stats et tout le reste demandent toujours un compte.', ok: 'Ouvrir la page' }))) { box.checked = false; return; }
    set({ on });
    toast(on ? 'Page ouverte' : 'Page fermée', { kind: 'good' });
  };
  const submit = () => {
    const words = (st.links ?? (v.links || []).join('\n')).split(/\s+/).filter(Boolean);
    const links = words.map(safeUrl);
    const bad = words[links.findIndex((u) => !/^https:\/\/[^/]+\.[^/]+/.test(u))];
    if (bad) { toast(`Ce lien n’est pas complet : ${bad}`, { kind: 'bad' }); return; }
    set({ about: (st.about ?? v.about ?? '').trim(), links: [...new Set(links)].slice(0, 8) });
    Object.assign(st, { about: null, links: null });
    toast('Présentation enregistrée', { kind: 'good' });
    refresh();
  };

  return {
    title,
    body: [
      h('div.card.flush', { style: { padding: '4px 16px' } },
        toggle('Page ouverte à tous', v.on, open, { hint: 'Les gens la voient en arrivant sur le site, sans compte.' }),
        v.on && toggle('Montrer les photos des joueurs', v.photos, (on) => set({ photos: on }), { hint: 'Demande d’abord leur accord aux joueurs.' })),
      v.on && h('div.stack',
        h('div.inline', tag(live ? 'En ligne' : 'Mise en ligne…', live ? 'good' : '')),
        h('div.btns', h('a.btn', { href: './?visite', target: '_blank', rel: 'noopener' }, icon('eye', 19), 'Voir la page'),
          btn('Envoyer le lien', { icon: 'share', onclick: () => shareText('EXODE', web.home()) }))),
      section('Présentation', null, h('div.fields',
        field('Quelques mots sur le club', area({ value: st.about ?? v.about ?? '', rows: 3, maxlength: 400, placeholder: 'Facultatif', oninput: (e) => { st.about = e.target.value; } })),
        field('Liens', area({ value: st.links ?? (v.links || []).join('\n'), rows: 3, maxlength: 1200, placeholder: 'https://discord.gg/…', autocapitalize: 'off', spellcheck: 'false', oninput: (e) => { st.links = e.target.value; } }),
          { hint: 'Un par ligne : Discord, TikTok, Instagram, X, Twitch… La chaîne YouTube du club s’ajoute toute seule.' })),
      h('div', btn('Enregistrer', { kind: 'red', onclick: submit }))),
      section('Ce que voient les visiteurs', null, h('div.card.stack',
        SEEN.map((t) => h('div.inline.nowrap', h('span', { style: { color: 'var(--win)' } }, icon('check', 20)), h('span', t))),
        h('div.inline.nowrap', h('span', { style: { color: 'var(--red-2)' } }, icon('lock', 20)), h('span', 'Jamais les stats, les drafts, les notes, la discussion ni les présences'))),
      h('p.muted', 'Pour cacher un joueur, un match ou un rendez-vous : ouvre-le, touche « Modifier », puis « Cacher aux visiteurs ». Pour montrer une vidéo : dans son match, touche les trois points à côté d’elle.')),
    ],
  };
}
