// Premier fichier chargé. Deux parties à la même adresse : la page visiteurs, pour qui passe, et l'espace membres. Chacune ne charge que ses fichiers.
import { pref } from './core/kv.js';
import { installed } from './core/device.js';

// Un membre arrive droit dans son espace. « ?visite » montre la page visiteurs à tout le monde.
const forced = new URLSearchParams(location.search).has('visite');
const inside = () => !forced && (/^#\//.test(location.hash) || installed || pref.get('member', !!pref.get('email')));

let here = inside();
addEventListener('hashchange', () => { if (inside() !== here || /^#\/invitation\//.test(location.hash)) location.reload(); });

if (!here && !(await (await import('./visit.js')).visit(forced))) here = true;
if (here) await import('./main.js');
