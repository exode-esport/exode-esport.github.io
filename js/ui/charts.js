// Graphiques : une courbe, des barres, un face-à-face. Chaque valeur reste lisible sans survol.
import { h, s, mount } from '../core/dom.js';
import { isNum } from '../core/stats.js';

function niceTicks(min, max, n = 3) {
  const span = max - min || 1;
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw) || raw;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

// points : [{ v, label, sub }] ; ref : { v, label } ligne de repère facultative
export function lineChart({ points, fmt, height = 176, min, max, ref, name }) {
  const pts = points.filter((p) => isNum(p.v));
  const box = h('div.chart', { style: { height: `${height}px` } });
  const tip = h('div.tip', { hidden: true });
  if (pts.length < 2) return h('p.muted', 'Il faut au moins 2 parties pour tracer une courbe.');

  const vals = [...pts.map((p) => p.v), ...(ref ? [ref.v] : [])];
  let lo = isNum(min) ? min : Math.min(...vals);
  let hi = isNum(max) ? max : Math.max(...vals);
  if (hi === lo) { hi += Math.abs(hi) * 0.1 || 1; if (!isNum(min)) lo -= Math.abs(lo) * 0.1 || 1; }
  if (!isNum(max)) hi += (hi - lo) * 0.08;
  let sel = -1;

  function draw(w) {
    const L = 42;
    const R = 50;
    const T = 12;
    const B = 24;
    const iw = Math.max(40, w - L - R);
    const ih = height - T - B;
    const x = (i) => L + (iw * i) / (pts.length - 1);
    const y = (v) => T + ih - (ih * (v - lo)) / (hi - lo);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
    const last = pts[pts.length - 1];
    const cross = s('g', { visibility: 'hidden' }, s('line.cross', { y1: T, y2: T + ih }), s('circle.dot-on', { r: 5 }));

    const show = (i) => {
      sel = Math.max(0, Math.min(pts.length - 1, i));
      const p = pts[sel];
      cross.setAttribute('visibility', 'visible');
      cross.firstChild.setAttribute('x1', x(sel));
      cross.firstChild.setAttribute('x2', x(sel));
      cross.lastChild.setAttribute('cx', x(sel));
      cross.lastChild.setAttribute('cy', y(p.v));
      mount(tip, h('b', fmt(p.v)), h('span', p.label), p.sub && h('span', p.sub));
      tip.hidden = false;
      const tw = tip.offsetWidth;
      tip.style.left = `${Math.max(0, Math.min(w - tw, x(sel) - tw / 2))}px`;
      tip.style.top = `${Math.max(0, y(p.v) - tip.offsetHeight - 12)}px`;
    };
    const hide = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    const at = (e) => {
      const r = svg.getBoundingClientRect();
      show(Math.round(((e.clientX - r.left) * (w / r.width) - L) / iw * (pts.length - 1)));
    };

    const mid = Math.floor((pts.length - 1) / 2);
    const xl = pts.length > 4 && w > 300 ? [0, mid, pts.length - 1] : [0, pts.length - 1];
    const svg = s('svg', {
      viewBox: `0 0 ${w} ${height}`, width: w, height, tabindex: '0', role: 'img',
      'aria-label': `${name} : de ${fmt(pts[0].v)} (${pts[0].label}) à ${fmt(last.v)} (${last.label}), sur ${pts.length} points`,
      onpointermove: at, onpointerdown: at, onpointerleave: hide, onblur: hide, onfocus: () => show(sel < 0 ? pts.length - 1 : sel),
      onkeydown: (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); show(sel - 1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); show(sel + 1); }
      },
    },
    niceTicks(lo, hi).map((t) => [
      s('line.grid', { x1: L, x2: L + iw, y1: y(t), y2: y(t) }),
      s('text.ax', { x: L - 8, y: y(t) + 4, 'text-anchor': 'end' }, fmt(t)),
    ]),
    xl.map((i) => s('text.ax', { x: x(i), y: height - 6, 'text-anchor': i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle' }, pts[i].label)),
    s('path.wash', { d: `${line}L${x(pts.length - 1)} ${T + ih}L${L} ${T + ih}Z` }),
    ref && s('line.ref', { x1: L, x2: L + iw, y1: y(ref.v), y2: y(ref.v) }),
    s('path.line', { d: line }),
    s('circle.end', { cx: x(pts.length - 1), cy: y(last.v), r: 5 }),
    s('text.endl', { x: x(pts.length - 1) + 10, y: y(last.v) + 5 }, fmt(last.v)),
    cross);
    mount(box, svg, tip);
  }

  let width = 0;
  new ResizeObserver(([e]) => {
    const w = Math.round(e.contentRect.width);
    if (w > 0 && w !== width) { width = w; requestAnimationFrame(() => draw(w)); }
  }).observe(box);
  return h('figure.fig', box, ref && h('figcaption', h('i.dash'), `${ref.label} : ${fmt(ref.v)}`));
}

// Barres horizontales triées : une seule couleur, la valeur est écrite au bout.
// items : [{ lead, label, sub, v, text, onclick, href, strong }]
export function barList(items, { max } = {}) {
  const top = max ?? Math.max(...items.map((i) => i.v || 0), 0);
  return h('ol.bars', items.map((it) => {
    const inner = [
      it.lead && h('span.bars-lead', it.lead),
      h('span.bars-m',
        h('span.bars-l', h('b', it.label), it.sub && h('small', it.sub)),
        h('span.track', h('i', { style: { width: `${top > 0 ? Math.max(1.5, (100 * (it.v || 0)) / top) : 0}%` } }))),
      h('span.bars-v', it.text),
    ];
    const cls = it.strong && 'strong';
    if (it.href) return h('li', { class: cls }, h('a', { href: it.href }, inner));
    return h('li', { class: cls }, it.onclick ? h('button', { onclick: it.onclick }, inner) : h('div', inner));
  }));
}

// Face-à-face : deux valeurs par ligne, barres qui partent du centre.
// rows : [{ label, a, b, ta, tb, low }]
export function versus(rows, nameA, nameB) {
  return h('div.vs',
    h('div.vs-h', h('span', h('i.key.a'), nameA), h('span', nameB, h('i.key.b'))),
    rows.map((r) => {
      const top = Math.max(r.a || 0, r.b || 0) || 1;
      const known = isNum(r.a) && isNum(r.b) && r.a !== r.b;
      const aWins = known && (r.low ? r.a < r.b : r.a > r.b);
      return h('div.vs-r',
        h('b', { class: aWins && 'best' }, r.ta),
        h('div.vs-m', h('small', r.label),
          h('div.vs-t', h('span.l', h('i', { style: { width: `${(100 * (r.a || 0)) / top}%` } })), h('span.r', h('i', { style: { width: `${(100 * (r.b || 0)) / top}%` } })))),
        h('b.right', { class: known && !aWins && 'best' }, r.tb));
    }));
}

// Dernières parties, de la plus ancienne à la plus récente. La lettre double la couleur.
export function formStrip(games, n = 10) {
  const last = games.slice(-n);
  return h('div.form', { role: 'img', 'aria-label': `${last.length} dernières parties : ${last.map((x) => (x.g.win ? 'victoire' : 'défaite')).join(', ')}` },
    last.map((x) => h('i', { class: x.g.win ? 'w' : 'l' }, h('span', x.g.win ? 'V' : 'D'))));
}

// Jauge d'un pourcentage
export const meter = (v, { tone = '' } = {}) => h('span.meter', { class: tone, role: 'img', 'aria-label': `${Math.round((v || 0) * 100)} %` }, h('i', { style: { width: `${Math.round((v || 0) * 100)}%` } }));

// Tableau de données simple. cols : [{ label, get, num }]
export function table(cols, rows, { onRow, cls = '' } = {}) {
  return h('div.tbl-w', h('table.tbl', { class: cls },
    h('thead', h('tr', cols.map((c) => h('th', { class: c.num && 'n', scope: 'col', title: c.title }, c.onclick ? h('button', { class: c.on && 'on', onclick: c.onclick }, c.label) : c.label)))),
    h('tbody', rows.map((r) => h('tr', { class: onRow && 'link', onclick: onRow && (() => onRow(r)) }, cols.map((c, i) => h(i === 0 ? 'th' : 'td', { class: c.num && 'n', scope: i === 0 ? 'row' : null }, c.get(r))))))));
}
