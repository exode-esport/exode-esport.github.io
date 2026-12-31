import { h } from '../core/dom.js';
import { state, list, team, players, matches, can, teamsFor, canEditPerson } from '../core/store.js';
import { save, remove } from '../core/backend.js';
import { LANES, POOL_LEVELS } from '../core/constants.js';
import { champName } from '../core/champions.js';
import { gamesOf, rowsOf, championTable } from '../core/stats.js';
import * as f from '../core/format.js';
import { section, btn, iconBtn, sheet, field, input, area, select, segment, menu, ask, toast, empty, champIcon, pickChampion, lane, avatar, deck } from '../ui/kit.js';
import { ui, link } from '../app.js';
import { teamBar } from './common.js';
import { poolSheet } from './person-edit.js';

const champOf = (d, laneId) => (d.picks || []).find((p) => p.lane === laneId)?.champ || null;

// Parties où l'équipe a joué exactement ces cinq champions
function played(d) {
  const want = LANES.map((l) => champOf(d, l.id)).filter(Boolean);
  if (want.length < 5) return null;
  const games = gamesOf(matches(d.teamId || undefined)).filter((x) => want.every((c) => (x.g.p || []).some((p) => p.champ === c)));
  return games.length ? { n: games.length, wr: games.filter((x) => x.g.win).length / games.length } : null;
}

function draftSheet(old) {
  const mine = teamsFor('drafts');
  const free = can('drafts', '');
  const d = structuredClone({ name: '', teamId: mine.some((t) => t.id === state.team) ? state.team : free ? '' : mine[0]?.id || '', picks: [], enemy: [], bans: [], plan: '', ...old });
  const body = h('div');
  const slotOf = (l) => { let p = d.picks.find((x) => x.lane === l); if (!p) { p = { lane: l, champ: null, alt: [] }; d.picks.push(p); } return p; };
  const roster = () => players(d.teamId || undefined).filter((p) => p.status !== 'inactive');

  // D'abord les champions du titulaire de cette voie, les mieux maîtrisés en premier
  const suggest = (l) => {
    const p = roster().find((x) => x.lane === l);
    return p ? [...(p.pool || [])].sort((a, b) => b.lv - a.lv).map((c) => c.id).slice(0, 10) : [];
  };
  const multi = (label, key, max) => h('div.spread', h('span.muted', label), h('button.champs', {
    'aria-label': `${label} : modifier`,
    onclick: async () => { const pick = await pickChampion({ title: label, multi: true, value: d[key], max }); if (pick) { d[key] = pick; draw(); } },
  }, d[key].length ? d[key].map((c) => champIcon(c, 36, { dim: key === 'bans' })) : champIcon(null, 36, { add: true })));

  function draw() {
    body.replaceChildren(h('div.fields',
      field('Nom', input({ value: d.name, maxlength: 60, placeholder: 'Engage autour du Dragon', oninput: (e) => { d.name = e.target.value; } })),
      field('Équipe', select([...(free ? [{ id: '', label: 'Tout le club' }] : []), ...mine.map((t) => ({ id: t.id, label: t.name }))], d.teamId || '', (v) => { d.teamId = v; draw(); })),
      h('div.field', h('label', 'Champions'), h('div.lineup', LANES.map((l) => {
        const s = slotOf(l.id);
        const others = d.picks.filter((x) => x !== s).map((x) => x.champ).filter(Boolean);
        return h('div.slot', h('div.spread',
          h('button.inline.grow', { style: { flexWrap: 'nowrap' }, onclick: async () => { const c = await pickChampion({ title: l.long, value: s.champ, suggest: suggest(l.id), taken: others }); if (c !== undefined) { s.champ = c; draw(); } } },
            champIcon(s.champ, 46, { add: true }), h('span', { style: { display: 'grid' } }, h('small', { style: { display: 'flex', gap: '5px' } }, lane(l.id, 15), l.label), h('b', s.champ ? champName(s.champ) : 'Choisir'))),
          h('button.champs', { 'aria-label': `Remplaçants pour ${l.label}`, onclick: async () => { const pick = await pickChampion({ title: `Autres choix : ${l.label}`, multi: true, value: s.alt || [], max: 4, suggest: suggest(l.id) }); if (pick) { s.alt = pick; draw(); } } },
            s.alt?.length ? s.alt.map((c) => champIcon(c, 30)) : h('small.link', 'Autres choix'))));
      }))),
      h('div.field', h('label', 'Préparation'), h('div.card.stack', multi('Bans conseillés', 'bans', 5), multi('Composition adverse attendue', 'enemy', 5))),
      field('Plan de jeu', area({ value: d.plan, rows: 6, maxlength: 4000, placeholder: 'Début de partie, objectifs, combats…', oninput: (e) => { d.plan = e.target.value; } }))));
  }
  draw();
  const l = sheet({
    title: old ? 'Modifier la composition' : 'Nouvelle composition', body, tall: true, modal: true,
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', {
      kind: 'red',
      onclick: () => {
        const picks = d.picks.filter((p) => p.champ || p.alt?.length);
        if (!picks.length) { toast('Choisis au moins un champion', { kind: 'bad' }); return; }
        const name = d.name.trim() || picks.filter((p) => p.champ).slice(0, 2).map((p) => champName(p.champ)).join(' et ') || 'Composition';
        save('drafts', { id: old?.id, name, teamId: d.teamId || null, picks, enemy: d.enemy, bans: d.bans, plan: d.plan.trim() });
        l.close();
        toast('Composition enregistrée', { kind: 'good' });
      },
    })],
  });
}

function draftCard(d) {
  const edit = can('drafts', d.teamId || '');
  const p = played(d);
  return h('article.card.stack',
    h('div.spread', { style: { alignItems: 'flex-start' } },
      h('div.grow', h('h3', { style: { fontSize: '17px', overflowWrap: 'anywhere' } }, d.name), h('small', [team(d.teamId)?.name || 'Tout le club', p && `jouée ${p.n} fois, ${f.pct(p.wr)} de victoires`].filter(Boolean).join(' · '))),
      edit && iconBtn('more', 'Gérer la composition', () => menu(d.name, [
        { icon: 'edit', label: 'Modifier', run: () => draftSheet(d) },
        { icon: 'copy', label: 'Dupliquer', run: () => { const { id, createdAt, createdBy, updatedAt, updatedBy, ...rest } = d; save('drafts', { ...rest, name: `${d.name} (copie)` }); toast('Composition dupliquée', { kind: 'good' }); } },
        { icon: 'trash', label: 'Supprimer', danger: true, run: async () => { if (await ask({ title: 'Supprimer cette composition ?', text: `« ${d.name} » disparaîtra pour toute l'équipe.`, ok: 'Supprimer', danger: true })) remove('drafts', d.id); } },
      ]))),
    h('div.comp', LANES.map((l) => {
      const s = (d.picks || []).find((x) => x.lane === l.id);
      return h('span', champIcon(s?.champ, 52), h('small', s?.champ ? champName(s.champ) : l.label), s?.alt?.length > 0 && h('span.champs', { style: { justifyContent: 'center', gap: '3px' } }, s.alt.map((c) => champIcon(c, 24))));
    })),
    d.bans?.length > 0 && h('div.spread', h('small', 'Bans conseillés'), h('div.champs', d.bans.map((c) => champIcon(c, 30, { dim: true })))),
    d.enemy?.length > 0 && h('div.spread', h('small', 'En face'), h('div.champs', d.enemy.map((c) => champIcon(c, 30)))),
    d.plan && h('p.prose', d.plan));
}

function poolsTab() {
  const roster = players(state.team).filter((p) => p.status !== 'inactive');
  const games = gamesOf(matches());
  if (!roster.length) return empty('users', 'Aucun joueur', 'Ajoute des joueurs pour voir leurs champions.');
  return deck(LANES.map((l) => {
    const here = roster.filter((p) => p.lane === l.id);
    if (!here.length) return null;
    return section(l.long, null, here.map((p) => {
      const pool = p.pool || [];
      const top = championTable(rowsOf(games, p.id)).filter((c) => !pool.some((x) => x.id === c.id)).slice(0, 5);
      return h('div.card.stack',
        h('div.spread', h('a.who', { href: link(`fiche/${p.id}`) }, avatar(p, 36), h('b', p.name)), canEditPerson(p) && btn(pool.length ? 'Modifier' : 'Remplir', { small: true, onclick: () => poolSheet(p) })),
        pool.length ? h('div.pool', POOL_LEVELS.map((lv) => {
          const list2 = pool.filter((c) => c.lv === lv.id);
          return list2.length ? h('div', h('h4', lv.label, h('small', lv.hint)), h('div.champs', list2.map((c) => champIcon(c.id, 40)))) : null;
        })) : h('p.muted', 'Liste pas encore remplie.'),
        top.length > 0 && h('div', h('small', 'Aussi joués en match'), h('div.champs', { style: { marginTop: '6px' } }, top.map((c) => champIcon(c.id, 32)))));
    }));
  }), 340);
}

export function Drafts(_, { refresh }) {
  const st = ui('drafts', { tab: 'comps' });
  const write = can('drafts');
  const all = list('drafts', (d) => !state.team || !d.teamId || d.teamId === state.team).sort((a, b) => b.updatedAt - a.updatedAt);
  return {
    title: 'Champions et drafts', wide: true,
    fab: write && st.tab === 'comps' ? { label: 'Composition', run: () => draftSheet() } : null,
    body: [
      segment([{ id: 'comps', label: 'Compositions' }, { id: 'pools', label: 'Champions des joueurs' }], st.tab, (v) => { st.tab = v; refresh(); }, 'Rubrique'),
      teamBar(),
      st.tab === 'pools' ? poolsTab()
        : all.length ? deck(all.map(draftCard))
          : empty('draft', 'Aucune composition', write ? 'Prépare tes cinq champions, les bans et le plan de jeu.' : 'Les compositions préparées par le staff apparaîtront ici.', write && btn('Créer une composition', { kind: 'red', icon: 'plus', onclick: () => draftSheet() })),
      st.tab === 'comps' && all.length > 0 && h('p.muted', 'Le bilan d’une composition se calcule quand ses 5 champions sont joués ensemble.'),
    ],
  };
}
