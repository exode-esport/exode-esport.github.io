import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, list, team, can, teamsFor } from '../core/store.js';
import { save, remove } from '../core/backend.js';
import { pref } from '../core/kv.js';
import * as f from '../core/format.js';
import { btn, iconBtn, sheet, field, input, area, select, toggle, menu, ask, toast, empty, tag } from '../ui/kit.js';

function newsSheet(n) {
  const free = can('news', ''); // peut écrire à tout le club
  const mine = teamsFor('news');
  const d = { title: '', body: '', teamId: free ? '' : mine[0]?.id || '', pinned: false, ...n };
  const l = sheet({
    title: n ? "Modifier l'annonce" : 'Nouvelle annonce', modal: true,
    body: h('div.fields',
      field('Titre', input({ value: d.title, maxlength: 80, placeholder: 'Scrim déplacé à 21 h', oninput: (e) => { d.title = e.target.value; } })),
      field('Message', area({ value: d.body, rows: 5, maxlength: 2000, oninput: (e) => { d.body = e.target.value; } })),
      field('Pour qui', select([...(free ? [{ id: '', label: 'Tout le club' }] : []), ...mine.map((t) => ({ id: t.id, label: t.name }))], d.teamId || '', (v) => { d.teamId = v; })),
      h('div.field', toggle('Épingler en haut', d.pinned, (v) => { d.pinned = v; }))),
    foot: [btn('Annuler', { onclick: () => l.close() }), btn(n ? 'Enregistrer' : 'Publier', {
      kind: 'red',
      onclick: () => {
        if (!d.title.trim()) { toast('Il manque un titre', { kind: 'bad' }); return; }
        save('news', { id: n?.id, title: d.title.trim(), body: d.body.trim(), teamId: d.teamId || null, pinned: !!d.pinned, authorName: n?.authorName || state.member?.name || '' });
        l.close();
        toast(n ? 'Annonce modifiée' : 'Annonce publiée', { kind: 'good' });
      },
    })],
  });
}

export function newsCard(n) {
  const edit = can('news', n.teamId || '');
  return h('article.card.stack', { style: { gap: '8px' } },
    h('div.spread', { style: { alignItems: 'flex-start' } },
      h('div.grow', h('h3', { style: { fontSize: '17px', overflowWrap: 'anywhere' } }, n.title),
        h('small', [n.authorName, f.ago(n.createdAt)].filter(Boolean).join(' · '))),
      n.pinned && tag([icon('pin', 13), 'Épinglée'], 'red'),
      edit && iconBtn('more', "Gérer l'annonce", () => menu(n.title, [
        { icon: 'edit', label: 'Modifier', run: () => newsSheet(n) },
        { icon: 'pin', label: n.pinned ? 'Ne plus épingler' : 'Épingler en haut', run: () => save('news', { id: n.id, pinned: !n.pinned }) },
        { icon: 'trash', label: 'Supprimer', danger: true, run: async () => {
          if (await ask({ title: 'Supprimer cette annonce ?', text: "Elle disparaîtra pour toute l'équipe.", ok: 'Supprimer', danger: true })) remove('news', n.id);
        } },
      ]))),
    n.body && h('p.prose', n.body),
    n.teamId && team(n.teamId) && h('div', tag(team(n.teamId).name)));
}

export function News() {
  const mine = state.member?.teamIds || [];
  const all = list('news', (n) => !n.teamId || can('news', n.teamId) || mine.includes(n.teamId) || !team(n.teamId))
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.createdAt - a.createdAt);
  pref.set('newsSeen', Math.max(Date.now(), ...all.map((n) => n.createdAt || 0)));
  const write = can('news');
  return {
    title: 'Annonces',
    fab: write ? { label: 'Annonce', run: () => newsSheet() } : null,
    body: all.length ? all.map((n) => newsCard(n))
      : empty('news', 'Aucune annonce', write ? 'Écris un message : les membres le verront en ouvrant le site.' : 'Les messages du staff apparaîtront ici.',
        write && btn('Écrire une annonce', { kind: 'red', icon: 'plus', onclick: () => newsSheet() })),
  };
}
