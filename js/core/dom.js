// Petite fabrique d'éléments : h('div.carte', { onclick }, 'texte', autreElement)
// Le texte passe toujours par des nœuds texte : aucune donnée n'est jamais interprétée comme du HTML.

const SVG = 'http://www.w3.org/2000/svg';

// Typographie française pour tout ce qui s'affiche : pas de coupure de ligne avant « : ; ? ! % » ni dans les guillemets, et de vraies apostrophes
const tidy = (t) => t.replace(/ (?=[:;?!%»])/g, '\u00a0').replace(/« /g, '«\u00a0').replace(/(\p{L})'(?=\p{L})/gu, '$1’');

function append(el, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false || k === true) continue;
    if (Array.isArray(k)) append(el, k);
    else if (typeof k === 'function') window.reportError?.(new Error(`Fonction à appeler, pas à afficher : ${k.name}`));
    else el.append(k instanceof Node ? k : tidy(String(k)));
  }
  return el;
}

const isProps = (x) => x !== null && typeof x === 'object' && !(x instanceof Node) && !Array.isArray(x);

function build(el, props, kids) {
  if (!isProps(props)) {
    if (props !== undefined) kids = [props, ...kids];
    props = null;
  }
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false || k === 'ref' || k === 'value') continue;
      if (k === 'class') {
        const extra = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
        el.setAttribute('class', [el.getAttribute('class'), extra].filter(Boolean).join(' '));
      } else if (k === 'style' && typeof v === 'object') {
        for (const [p, x] of Object.entries(v)) {
          if (x === null || x === undefined) continue;
          if (p.startsWith('--')) el.style.setProperty(p, x);
          else el.style[p] = x;
        }
      } else if (k === 'data') {
        for (const [p, x] of Object.entries(v)) el.dataset[p] = x;
      } else if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v);
      } else {
        el.setAttribute(k, v === true ? '' : k === 'placeholder' ? tidy(v) : v);
      }
    }
  }
  append(el, kids);
  if (props) {
    if (props.value !== undefined && props.value !== null) el.value = props.value; // après les <option>
    if (props.ref) props.ref(el);
  }
  return el;
}

function create(spec, ns) {
  const [tag, ...classes] = spec.split('.');
  const el = ns ? document.createElementNS(SVG, tag) : document.createElement(tag || 'div');
  if (classes.length) el.setAttribute('class', classes.join(' '));
  return el;
}

export const h = (spec, props, ...kids) => {
  const el = create(spec, false);
  if (el.tagName === 'BUTTON') el.type = 'button';
  return build(el, props, kids);
};

export const s = (spec, props, ...kids) => build(create(spec, true), props, kids);

function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function mount(el, ...kids) {
  return append(clear(el), kids);
}

export const uid = () => {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  const abc = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  return Array.from(a, (x) => abc[x % abc.length]).join('');
};

export function debounce(fn, ms = 250) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}
