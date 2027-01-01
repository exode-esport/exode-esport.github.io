// « Quoi acheter » : les objets qui répondent aux adversaires, d'après ce que font les champions et les objets dans Wild Rift.
// Aucun nom d'objet ici : tout part de leurs effets et de leurs chiffres (data/jeu.json). Un nouvel objet est donc proposé de lui-même,
// et celui qui quitte le jeu ne l'est plus. Calculs seulement, rien d'affiché.

// Ce qu'un champion achète : tireur, assassin, combattant, mage, mage qui va au contact, tank, tank d'un support, support
export function styleOf(c, support) {
  if (c.f === 'sout') return 'help';
  if (c.f === 'tank') return support ? 'guard' : 'tank';
  if (c.mag >= 60) return c.res > 1 && c.f !== 'tir' && !support ? 'melee' : 'mage';
  return { tir: 'shot', ass: 'kill' }[c.f] || 'fight';
}

// À quel point un objet lui va : 0, il ne l'achète jamais
const SUITS = {
  mage: (s, t) => (s.ap >= 50 && !t.has('allies') && !(s.pv > 320) ? 1 : 0),
  melee: (s, t) => (t.has('allies') ? 0 : s.ap >= 50 ? (s.pv >= 200 ? 1.2 : 0.8) : !s.ad && !s.ap && !s.va && !(s.mana >= 400) && (s.ar >= 40 || s.rm >= 40) ? 0.7 : 0),
  shot: (s, t) => (s.ap || s.pa || s.pv || s.mana >= 400 || t.has('allies') ? 0 : s.crit ? 1 : s.va >= 25 || s.ad >= 35 ? (s.ac ? 0.5 : 0.9) : 0),
  kill: (s, t) => (s.ad >= 40 && !s.ap && !s.crit && !s.va && !(s.pv > 300) && !(s.mana >= 400) && !t.has('allies') ? (s.pa || s.pap ? 1.2 : 0.8) : 0),
  fight: (s, t) => (s.ap || s.crit || s.pa || s.mana >= 400 || t.has('allies') ? 0 : s.ad >= 25 ? (s.pv || s.ar || s.rm ? 1.1 : 0.8) : s.ten && s.pv ? 0.9 : s.ar >= 40 || s.rm >= 40 ? 0.6 : 0),
  tank: (s, t) => (!s.ad && !s.ap && !s.va && !s.ten && !(s.mana >= 500) && !t.has('allies') && (s.ar >= 40 || s.rm >= 40) ? 1 : 0),
  guard: (s, t) => (!s.ad && !s.ap && !s.va && !(s.mana >= 500) && (s.ar || s.rm) ? (t.has('allies') ? 1.2 : 0.8) : 0),
  help: (s, t) => (s.ad || s.va || s.crit ? 0 : t.has('allies') ? 1.2 : s.ap && t.has('anti-soin') ? 0.6 : 0),
};
const SHOES = { mage: (s) => s.ap || s.pm, melee: (s) => s.ap || s.pm, shot: (s) => s.va, kill: (s) => s.pa, fight: (s) => s.ac || s.ad, tank: (s) => s.ac, guard: (s) => s.ac, help: (s) => s.ac };

const dealsMagic = (c) => c.mag >= 60 && c.deg > 1;
const dealsPhysical = (c) => c.mag <= 50 && c.deg > 1;

// Ce que l'équipe d'en face impose : [{ kind, who: champions concernés, force: 0 à 10, worth(s, t): ce que vaut un objet pour ça }]
function threats(foes, style) {
  const out = [];
  const add = (kind, who, force, worth) => { if (force > 0 && who.length) out.push({ kind, who, force, worth }); };
  const sum = (l, key) => l.reduce((t, c) => t + c[key], 0);
  const heal = foes.filter((c) => c.soin >= 2);
  add('heal', heal, heal.some((c) => c.soin > 2) || heal.length > 1 ? Math.min(10, 4 + sum(heal, 'soin')) : 3, (s, t) => (t.has('anti-soin') ? 10 : 0));
  const shield = foes.filter((c) => c.bouc >= 2);
  add('shield', shield, shield.some((c) => c.bouc > 2) || shield.length > 1 ? Math.min(8, 3 + sum(shield, 'bouc')) : 2, (s, t) => (t.has('anti-bouclier') ? 10 : 0));
  const thick = foes.filter((c) => c.f === 'tank' || c.res > 2);
  const armour = (s) => (s.pap || 0) / 7;
  add('thick', thick, [0, 4, 8, 9, 9, 9][thick.length], (s, t) => (['tank', 'guard', 'help'].includes(style) ? 0 : (t.has('anti-pv') ? 5 : 0) + (t.has('pen-ar') || t.has('pen-rm') ? 3 : 0) + (style === 'mage' || style === 'melee' ? (s.pmp || 0) / 8 : armour(s))));
  const magic = foes.filter(dealsMagic);
  const blades = foes.filter(dealsPhysical);
  const hits = (l) => sum(l, 'deg') / Math.max(1, sum(foes, 'deg'));
  const body = ['tank', 'guard', 'fight', 'melee'].includes(style); // il encaisse pour les autres
  add('magic', magic, magic.length > 1 ? 10 * hits(magic) + (body ? 1 : 0) : 0, (s, t) => (s.rm ? s.rm / 12 + (t.has('bouclier-sort') || t.has('bouclier-rm') ? 2 : 0) - (s.ar ? 1.5 : 0) : 0));
  const shots = foes.filter((c) => c.f === 'tir');
  add('blade', blades, blades.length > 1 ? 10 * hits(blades) + (body ? 1 : 0) : 0, (s, t) => (s.ar ? s.ar / 14 + (shots.length && (t.has('anti-crit') || t.has('anti-va')) ? 2 : 0) + (t.has('stase') ? 2 : 0) - (s.rm ? 1.5 : 0) : 0));
  const lock = foes.filter((c) => c.ctl >= 2);
  add('lock', lock, lock.length > 2 && style !== 'kill' ? 3 + lock.length : 0, (s, t) => (t.has('purge') && style !== 'fight' ? 8 : (s.ten || 0) / 3));
  const jump = foes.filter((c) => c.f === 'ass' || c.t === 'A');
  add('jump', jump, body && style !== 'guard' ? 0 : 3 + 2 * jump.length, (s, t) => (t.has('allies') && (s.ar || s.rm) ? 5 : style !== 'guard' && (t.has('stase') || t.has('renait') || t.has('sauve')) ? 7 : 0));
  return out.sort((x, y) => y.force - x.force);
}

const usable = (o) => o.n && !o.m && !o.parti && !(o.s.mana >= 1000); // 1000 de mana et plus : la forme évoluée d'un autre objet, elle ne s'achète pas

// me : mon champion, foes : ceux d'en face (sans les inconnus), items : tous les objets. Rend { style, boots, list } :
// boots : { o, why: [{ kind, who }] }, list : [{ best: [1 ou 2 objets au choix], why: [{ kind, who }], force }…], le plus utile d'abord.
export function advice(me, foes, items, support = false) {
  const style = styleOf(me, support);
  const all = foes.length ? threats(foes, style) : [];
  const tags = new Map(items.map((o) => [o, new Set(o.t)]));
  const list = [];
  for (const { kind, who, force, worth } of all) {
    const best = items.filter((o) => o.k === 'f' && o.p > 1500 && usable(o))
      .map((o) => ({ o, v: SUITS[style](o.s, tags.get(o)) * worth(o.s, tags.get(o)) })).filter((y) => y.v >= 2).sort((a, b) => b.v - a.v || b.o.p - a.o.p);
    if (!best.length) continue;
    const same = list.find((x) => x.best.includes(best[0].o)); // un objet déjà conseillé répond aussi à ça
    if (same) { same.why.push({ kind, who }); continue; }
    const top = best.filter((y, i) => !i || (i === 1 && y.v >= 0.6 * best[0].v && !list.some((x) => x.best.includes(y.o)))).map((y) => y.o);
    list.push({ best: top, why: [{ kind, who }], force });
  }
  const shoes = items.filter((o) => o.k === 'b' && usable(o) && o.p > 900 && o.p < 1500);
  const need = (kind) => all.find((x) => x.kind === kind);
  const [magic, blade, lock] = ['magic', 'blade', 'lock'].map(need);
  const soft = { tank: 0, guard: 0, fight: 0.5, melee: 1, help: 1.5, mage: 3, shot: 3, kill: 3 }[style]; // un tireur, un mage ou un assassin garde plus longtemps ses bottes d'attaque
  const calm = (magic?.force || 0) + (lock ? lock.force / 2 : 0);
  const tough = calm >= 6.5 + soft ? [(o) => o.s.ten, [magic, lock]] : (blade?.force || 0) >= 6 + soft ? [(o) => o.s.ar, [blade]] : null;
  const pair = tough && shoes.filter((o) => tough[0](o)).sort((a, b) => a.p - b.p)[0];
  const own = shoes.filter((o) => SHOES[style](o.s)).sort((a, b) => (SHOES[style](b.s) || 0) - (SHOES[style](a.s) || 0))[0];
  const why = pair ? tough[1].filter(Boolean).sort((a, b) => b.force - a.force).slice(0, 1).map(({ kind, who }) => ({ kind, who })) : [];
  return { style, boots: pair || own ? { o: pair || own, why } : null, list };
}
