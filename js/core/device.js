// Sur quoi le site est ouvert
const ua = navigator.userAgent;
export const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // un iPad se présente comme un Mac
export const android = /Android/.test(ua);
export const phone = ios || android;
// Ouvert depuis l'icône de l'écran d'accueil, sans la barre d'adresse
export const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
