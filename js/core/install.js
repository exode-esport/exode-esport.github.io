// Poser EXODE sur l'écran d'accueil : il s'ouvre alors comme une app, sans la barre d'adresse.
import { ios, installed } from './device.js';
import { patch } from './store.js';

let offer = null;
const set = (e) => { offer = e; patch({}); };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); set(e); });
window.addEventListener('appinstalled', () => set(null));

// ask : le navigateur sait le faire ; steps : à la main, sur iPhone ; vide : déjà fait, ou impossible ici
export const installable = () => (installed ? '' : offer ? 'ask' : ios ? 'steps' : '');
export async function install() {
  const e = offer;
  await e.prompt();
  set(null);
}
