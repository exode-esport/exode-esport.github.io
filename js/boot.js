// Premier fichier chargé. Deux parties à la même adresse : la page visiteurs, pour qui passe, et l'espace membres. Chacune ne charge que ses fichiers.
import { pref } from './core/kv.js';
import { installed } from './core/device.js';

// Un membre arrive droit dans son espace. « ?visite » montre la page visiteurs à tout le monde.
const forced = new URLSearchParams(location.search).has('visite');
const inside = () => !forced && (/^#\//.test(location.hash) || installed || pref.get('member', !!pref.get('email')));

let here = inside();
addEventListener('hashchange', () => { if (inside() !== here || /^#\/invitation\//.test(location.hash)) location.reload(); });

async function start() {
  if (!here && !(await (await import('./visit.js')).visit(forced))) here = true;
  if (here) await import('./main.js');
}

// Un fichier n'est pas arrivé, le réseau a coupé au mauvais moment : on recharge une fois tout seul, puis on laisse un bouton
start().catch((e) => {
  console.error(e);
  if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') { setTimeout(() => location.reload(), 1200); return; }
  const box = document.createElement('div');
  box.className = 'boot';
  const text = document.createElement('p');
  text.textContent = 'EXODE n’a pas pu se charger. Vérifie ta connexion.';
  const again = document.createElement('button');
  again.className = 'btn btn-red';
  again.textContent = 'Réessayer';
  again.onclick = () => location.reload();
  box.append(text, again);
  document.querySelector('#app').replaceChildren(box);
});
