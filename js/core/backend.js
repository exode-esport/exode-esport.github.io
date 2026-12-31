// Point d'entrée unique vers les données : le mode en ligne et le mode local ont les mêmes fonctions.
import * as local from './backend-local.js';
import { FIREBASE } from '../config.js';
import { pref } from './kv.js';

let impl = local;
let handler = () => {};

export const onBackendError = (fn) => { handler = fn; impl.setErrorHandler(fn); };
export const backend = () => impl;

// La configuration compilée dans l'app est prioritaire ; sinon, celle collée par l'admin sur cet appareil.
export const onlineConfig = () => FIREBASE || pref.get('firebase', null);

export async function useOnline() {
  impl = await import('./backend-online.js');
  impl.setErrorHandler(handler);
  impl.start(onlineConfig());
  pref.set('mode', 'online');
}

export async function useLocal() {
  impl = local;
  impl.setErrorHandler(handler);
  await local.start();
  pref.set('mode', 'local');
}

export const save = (col, doc) => impl.save(col, doc);
export const remove = (col, id) => impl.remove(col, id);
export const rsvp = (...a) => impl.rsvp(...a);
export const saveClub = (p) => impl.saveClub(p);
export const saveRoles = (p) => impl.saveRoles(p);
export const saveSettings = (p) => impl.saveSettings(p);

// Texte copié depuis la console Firebase -> configuration. Accepte le bloc « const firebaseConfig = {…} » entier.
export function parseFirebaseConfig(text) {
  const out = {};
  for (const key of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) {
    const m = String(text || '').match(new RegExp(`["']?${key}["']?\\s*:\\s*["'\`]([^"'\`]+)["'\`]`));
    if (m) out[key] = m[1].trim();
  }
  return out.apiKey && out.projectId && out.appId ? out : null;
}
