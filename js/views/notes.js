import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { state, list, team, person, players, matches, can, isMe, teamsFor, followedIn } from '../core/store.js';
import { save, remove } from '../core/backend.js';
import { gamesOf, goalProgress, metricsFor, metric, isNum } from '../core/stats.js';
import * as f from '../core/format.js';
import { btn, iconBtn, sheet, field, input, area, select, segment, chips, menu, ask, toast, empty, tag, avatar, row, deck } from '../ui/kit.js';
import { meter } from '../ui/charts.js';
import { link, ui } from '../app.js';

const show = (m, v) => f.byFormat[m.fmt](v);
const cleanLabel = (m) => m.label.replace(' / partie', ' par partie').replace(' / minute', ' par minute');

function whoSees(n) {
  const a = n.audience?.[0];
  if (a === 'staff') return 'Staff seulement';
  if (a === 'all') return 'Tout le club';
  if (team(a)) return team(a).name;
  if (isMe(a)) return 'Toi et le staff';
  return person(a) ? `${person(a).name} et le staff` : 'Privé';
}

/* ---------- Écrire ---------- */

export function noteSheet(n, preset = {}) {
  const d = { kind: 'note', title: '', body: '', personId: '', teamId: '', scope: 'person', metric: '', target: null, last: 10, ...preset, ...n };
  const goals = metricsFor(state.settings).filter((m) => !m.total);
  const pool = players().filter((p) => can('notes', followedIn(p)));
  const body = h('div');

  // Le sélecteur de cible montre des pourcentages, la base garde un rapport
  const unit = () => (metric(d.metric, state.settings)?.fmt === 'pct' ? 100 : 1);

  function draw() {
    const isGoal = d.kind === 'goal';
    const cur = metric(d.metric, state.settings);
    body.replaceChildren(h('div.fields',
      !n && h('div.field', segment([{ id: 'note', label: 'Retour' }, { id: 'goal', label: 'Objectif' }], d.kind, (v) => { d.kind = v; draw(); }, 'Type')),
      !n && field('Pour', select([...(isGoal ? [] : [{ id: '', label: 'Toute une équipe' }]), ...pool.map((p) => ({ id: p.id, label: p.name }))], d.personId, (v) => { d.personId = v; draw(); })),
      !n && !isGoal && !d.personId && field('Équipe', select([...(can('notes', '') ? [{ id: '', label: 'Tout le club' }] : []), ...teamsFor('notes').map((t) => ({ id: t.id, label: t.name }))], d.teamId || '', (v) => { d.teamId = v; })),
      isGoal && field('Mesure', select([{ id: '', label: 'Suivi à la main' }, ...goals.map((m) => ({ id: m.k, label: cleanLabel(m) }))], d.metric, (v) => { d.metric = v; d.target = null; draw(); }), { hint: cur ? 'La progression se calcule toute seule, à chaque match.' : null }),
      isGoal && cur && field(cur.low ? 'Pas plus de' : 'Au moins', h('div.inline', { style: { flexWrap: 'nowrap' } },
        input({
          class: 'num', inputmode: 'decimal', value: isNum(d.target) ? String(Number((d.target * unit()).toFixed(2))).replace('.', ',') : '',
          oninput: (e) => { const v = parseFloat(e.target.value.replace(',', '.')); d.target = Number.isFinite(v) ? v / unit() : null; },
        }), unit() === 100 && h('b', '%')), { half: true }),
      isGoal && cur && field('Calculé sur', select([{ id: 5, label: '5 dernières parties' }, { id: 10, label: '10 dernières' }, { id: 20, label: '20 dernières' }, { id: 0, label: 'Toutes, dès maintenant' }], d.last, (v) => { d.last = Number(v); }), { half: true }),
      field('Titre', input({ value: d.title, maxlength: 90, placeholder: isGoal ? 'Mourir moins souvent en lane' : 'Placement en combat', oninput: (e) => { d.title = e.target.value; } })),
      field(isGoal ? 'Conseils' : 'Détail', area({ value: d.body, rows: 5, maxlength: 4000, placeholder: 'Facultatif', oninput: (e) => { d.body = e.target.value; } })),
      !n && field('Qui peut le lire', select([
        { id: 'person', label: d.personId ? 'Le joueur et le staff' : "Les membres de l'équipe" },
        { id: 'staff', label: 'Le staff seulement' },
        ...(d.personId && can('notes', '') ? [{ id: 'all', label: 'Tout le club' }] : []),
      ], d.scope, (v) => { d.scope = v; }), { hint: 'Ce choix ne peut plus changer ensuite.' })));
  }
  draw();

  const l = sheet({
    title: n ? 'Modifier' : d.kind === 'goal' ? 'Nouvel objectif' : 'Nouveau retour', body, tall: true, modal: true,
    foot: [btn('Annuler', { onclick: () => l.close() }), btn('Enregistrer', { kind: 'red', onclick: submit })],
  });

  function submit() {
    const isGoal = d.kind === 'goal';
    const m = metric(d.metric, state.settings);
    if (isGoal && !d.personId) { toast('Choisis le joueur concerné', { kind: 'bad' }); return; }
    if (isGoal && m && !isNum(d.target)) { toast('Il manque la valeur à atteindre', { kind: 'bad' }); return; }
    const title = d.title.trim() || (isGoal && m ? `${cleanLabel(m)} : ${m.low ? 'pas plus de' : 'au moins'} ${show(m, d.target)}` : '');
    if (!title) { toast('Il manque un titre', { kind: 'bad' }); return; }
    const p = person(d.personId);
    const teamId = n ? n.teamId : p ? [followedIn(p)].flat().find((t) => t && can('notes', t)) || null : d.teamId || null;
    const target = d.scope === 'staff' ? 'staff' : d.scope === 'all' ? 'all' : p ? p.id : teamId || 'all';
    save('notes', {
      id: n?.id, kind: d.kind, title, body: d.body.trim(), metric: isGoal ? d.metric : '', target: isGoal && m ? d.target : null, last: isGoal ? d.last : null,
      ...(n ? {} : { personId: p?.id || null, teamId, audience: [target], authorName: state.member?.name || '', from: isGoal && !d.last ? Date.now() : 0, done: false }),
    });
    l.close();
    toast(isGoal ? 'Objectif enregistré' : 'Retour enregistré', { kind: 'good' });
  }
}

/* ---------- Afficher ---------- */

function progress(n) {
  const p = goalProgress(n, gamesOf(matches()), state.settings);
  if (!p) return null;
  const { metric: m } = p;
  if (p.v === null) return h('p.muted', `Objectif : ${m.low ? 'pas plus de' : 'au moins'} ${show(m, n.target)}. Pas encore de partie pour le mesurer.`);
  return h('div.stack', { style: { gap: '6px' } },
    h('div.spread', h('span', h('b.cond', { style: { fontSize: '22px' } }, show(m, p.v)), h('small', ` sur ${f.plural(p.n, 'partie')}`)),
      h('small', `${m.low ? 'Pas plus de' : 'Au moins'} ${show(m, n.target)}`)),
    meter(p.ratio, { tone: p.ok ? 'done' : '' }));
}

export function noteCard(n, { inPerson } = {}) {
  const p = person(n.personId);
  const edit = can('notes', n.teamId || '');
  const auto = n.kind === 'goal' ? goalProgress(n, gamesOf(matches()), state.settings) : null;
  const reached = n.done || auto?.ok;
  return h('article.card.stack', { style: { gap: '9px' } },
    h('div.spread', { style: { alignItems: 'flex-start' } },
      h('span', { style: { color: reached ? 'var(--win)' : 'var(--red-2)' } }, icon(n.kind === 'goal' ? (reached ? 'check' : 'target') : 'note')),
      h('div.grow', h('h3', { style: { fontSize: '16.5px', overflowWrap: 'anywhere' } }, n.title),
        h('small', [!inPerson && p?.name, n.authorName && `par ${n.authorName}`, f.ago(n.createdAt)].filter(Boolean).join(' · '))),
      edit && iconBtn('more', 'Gérer', () => menu(n.title, [
        { icon: 'edit', label: 'Modifier', run: () => noteSheet(n) },
        n.kind === 'goal' && { icon: n.done ? 'x' : 'check', label: n.done ? 'Remettre en cours' : 'Marquer comme atteint', run: () => save('notes', { id: n.id, done: !n.done }) },
        { icon: 'trash', label: 'Supprimer', danger: true, run: async () => {
          if (await ask({ title: 'Supprimer ?', text: `« ${n.title} » disparaîtra pour tout le monde.`, ok: 'Supprimer', danger: true })) remove('notes', n.id);
        } },
      ]))),
    n.body && h('p.prose', n.body),
    n.kind === 'goal' && progress(n),
    h('div.inline', { style: { gap: '8px' } },
      reached && tag('Atteint', 'good'),
      tag([icon(n.audience?.[0] === 'staff' ? 'lock' : 'eye', 13), whoSees(n)]),
      edit && n.personId && n.kind !== 'goal' && n.seenAt && tag(`Lu ${f.since(n.seenAt)}`),
      isMe(n.personId) && n.kind !== 'goal' && !n.seenAt && !state.preview && btn("J'ai lu", { small: true, icon: 'check', onclick: () => save('notes', { id: n.id, seenAt: Date.now() }) })));
}

export function Notes(_, { refresh }) {
  const st = ui('notes', { kind: 'goal', who: '' });
  const write = can('notes');
  const all = list('notes', (n) => !state.team || n.teamId === state.team || (person(n.personId)?.teamIds || []).includes(state.team));
  const kind = all.filter((n) => (n.kind === 'goal') === (st.kind === 'goal'));
  const people = [...new Set(kind.map((n) => n.personId).filter(Boolean))].map(person).filter(Boolean);
  if (st.who && !people.some((p) => p.id === st.who)) st.who = '';
  const shown = kind.filter((n) => !st.who || n.personId === st.who).sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || b.createdAt - a.createdAt);
  return {
    title: 'Suivi', wide: true,
    fab: write ? { label: st.kind === 'goal' ? 'Objectif' : 'Retour', run: () => noteSheet(null, { kind: st.kind, personId: st.who }) } : null,
    body: [
      segment([{ id: 'goal', label: 'Objectifs' }, { id: 'note', label: 'Retours' }], st.kind, (v) => { st.kind = v; refresh(); }, 'Type'),
      people.length > 1 && chips([{ id: '', label: 'Tout le monde' }, ...people.map((p) => ({ id: p.id, label: p.name }))], st.who, (v) => { st.who = v; refresh(); }, { label: 'Joueur' }),
      st.who && h('div.rows', row({ lead: avatar(person(st.who), 40), title: person(st.who).name, sub: 'Voir sa fiche', href: link(`fiche/${st.who}`), end: icon('right', 18) })),
      shown.length ? deck(shown.map((n) => noteCard(n)))
        : empty(st.kind === 'goal' ? 'target' : 'note', st.kind === 'goal' ? 'Aucun objectif' : 'Aucun retour',
          write ? (st.kind === 'goal' ? 'Choisis une stat et une valeur : la progression se calcule toute seule à chaque match.' : 'Écris un retour à un joueur ou à toute une équipe.') : 'Ce que ton coach partage avec toi apparaîtra ici.'),
    ],
  };
}
