// Ce que l'app demande au navigateur : copier, coller, envoyer, ouvrir un lien, enregistrer un fichier.
import { phone } from './device.js';

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export async function paste() {
  try { return await navigator.clipboard.readText(); } catch { return ''; }
}

// Sur un téléphone, la liste des applis à qui l'envoyer. Rend faux s'il n'y en a pas : il reste à copier.
export async function share(title, text) {
  if (!phone || !navigator.share) return false;
  await navigator.share({ title, text }).catch(() => {});
  return true;
}

export function openUrl(url) {
  if (/^https:\/\//i.test(url)) window.open(url, '_blank', 'noopener');
}

export function saveFile(name, mime, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// Adresse du site, sans la page ouverte
export const home = () => new URL('./', location.href).href;
