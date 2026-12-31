// Garde le site entier dans l'appareil : il s'ouvre sans réseau, et jamais avec des fichiers de deux versions mélangées.
// outils/publier_site.py écrit ici le numéro et la liste des fichiers avec leur empreinte. Liste vide (essais) : tout passe par le réseau.
const VERSION = '2.5.1-ef2f2793';
const FILES = {
 "confidentialite.html": "dd108bac861783c1",
 "css/app.css": "0b1c47a88df91aac",
 "css/visite.css": "222f554207353886",
 "firestore.rules": "4608ad125cecd9ba",
 "img/coin-bd.webp": "c1a6169235f7d431",
 "img/coin-bg.webp": "b2b18f14a23565ec",
 "img/coin-hd.webp": "f27d9566bf5a5ac9",
 "img/coin-hg.webp": "4c55ed93ba78274e",
 "img/exd.webp": "54a5d47b81f91949",
 "img/icon-180.png": "71755ed9602278b3",
 "img/icon-192.png": "20d00065144366b8",
 "img/icon-512.png": "860d0908ec0e9606",
 "img/logo-s.webp": "135b932569b6a8d4",
 "img/portraits-jeu.jpg": "fad4ecef38bd21ed",
 "img/portraits.jpg": "331beefd1017bbbc",
 "index.html": "c66311a6825e0600",
 "js/app.js": "3faede9f7e5136e7",
 "js/boot.js": "b4113fecab8119a0",
 "js/config.js": "105134f95872a860",
 "js/core/backend-local.js": "96c9e17603d165fe",
 "js/core/backend-online.js": "eae34b601ee2332b",
 "js/core/backend.js": "7b01d1662dc48293",
 "js/core/champions.js": "e0ec0181d2579b41",
 "js/core/chat.js": "b863bb2e83edf55c",
 "js/core/constants.js": "8a4c30f56a4279dc",
 "js/core/decor.js": "92595f324e4112eb",
 "js/core/device.js": "bdec8be30875894e",
 "js/core/digits.js": "f6c0c38c7cc8f8ed",
 "js/core/dom.js": "fdde6c07560aa875",
 "js/core/format.js": "2befb6a3cf9f0728",
 "js/core/glyphs.js": "b7515cf48b039737",
 "js/core/icons.js": "0ad72ab70823dd08",
 "js/core/install.js": "5bfd9352dc6d13a3",
 "js/core/kv.js": "5549edc2a8efbd87",
 "js/core/links.js": "a779b281a06fd565",
 "js/core/marks.js": "0f2e62159a5092f3",
 "js/core/names.js": "9d0f6d96bf706c4c",
 "js/core/ocr-pages.js": "69bd0966d327fcda",
 "js/core/ocr-parse.js": "3e9e5d6fc29a58fa",
 "js/core/ocr-words.js": "64e2073c158eb4c7",
 "js/core/portraits.js": "a5f72fc5b543a587",
 "js/core/reader-worker.js": "2df83ecedf59a9c0",
 "js/core/reader.js": "985b5027cf56e5fe",
 "js/core/rivals.js": "2337d20ba519b355",
 "js/core/showcase.js": "6043693573f16a11",
 "js/core/slots.js": "013f99ae8ad9022e",
 "js/core/stats.js": "afa9351ece54b43a",
 "js/core/store.js": "67e7c360cfe11301",
 "js/core/videos.js": "e6131963b8fd957e",
 "js/core/voice-meter.js": "a8e3de544495d47d",
 "js/core/voice-room.js": "541bb2ea87bc8962",
 "js/core/voice.js": "328f28a70ee18db0",
 "js/core/web.js": "6c25c3aabbe776cc",
 "js/core/youtube.js": "6137fb5d96a89595",
 "js/data/champions.js": "b881000bf712edef",
 "js/main.js": "92383b5ffbb6ec75",
 "js/ui/charts.js": "dade90d2a4ed447c",
 "js/ui/kit.js": "37e7b64db5fc61fc",
 "js/views/admin.js": "09c39a9f1f4585a9",
 "js/views/calendar.js": "bd7703600a0ad95b",
 "js/views/capture.js": "ba6df0db26650168",
 "js/views/chat.js": "415dcdf6569e817b",
 "js/views/common.js": "28412817635298a6",
 "js/views/drafts.js": "bf0e1e432a3ffb68",
 "js/views/gate.js": "4913e335d7d31bf2",
 "js/views/home.js": "587512cf7004c2c7",
 "js/views/match-edit.js": "5f2dfe5f387940ce",
 "js/views/matches.js": "9316f2d5242afbc6",
 "js/views/me.js": "fc34648bf558a053",
 "js/views/more.js": "53061288f1e4c1d1",
 "js/views/news.js": "152e3e778438e2ed",
 "js/views/notes.js": "ef9e018e557a10d2",
 "js/views/past.js": "37aa66122f922d20",
 "js/views/person-edit.js": "172ab7232c460fd1",
 "js/views/person.js": "0e8abc76bbfa5f12",
 "js/views/rivals.js": "12df0ff5821d767b",
 "js/views/rules.js": "4a854957bb045fd9",
 "js/views/settings.js": "5920661e90d6ceb7",
 "js/views/slots.js": "57b8ba186d565ef5",
 "js/views/solo.js": "53b6a0a297958046",
 "js/views/stats.js": "12ff852f7ed03b9f",
 "js/views/teams.js": "107d167d897372d6",
 "js/views/upload.js": "85ec0db47ad8d7ef",
 "js/views/videos.js": "5164a11354829111",
 "js/views/visitors.js": "0811766c28c0d300",
 "js/views/voice.js": "618e258d64a648ac",
 "js/visit.js": "ad1a82531afbc748",
 "manifest.webmanifest": "c3bad72d5d9e61b8",
 "vendor/firebase/firebase-app.js": "cfa9ad5f7113a500",
 "vendor/firebase/firebase-auth.js": "6f05fe4fe4d7ff43",
 "vendor/firebase/firebase-firestore.js": "87a4ea4d50766b76",
 "vendor/firebase/LICENCE.txt": "0249f1a21deb055e",
 "vendor/lecteur/ort-wasm-simd-threaded.mjs": "30ed0b5cd1182ede",
 "vendor/lecteur/ort.wasm.min.mjs": "c21d9c326d453a4a"
};

const NAME = `exode-${VERSION}`;
const ROOT = new URL('./', self.location.href);
const at = (path) => new URL(path, ROOT).href;
const LIST = at('_liste');

const hex = (buf) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16);

async function download(path, sum) {
  const r = await fetch(`${at(path)}?${sum}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${path} : ${r.status}`);
  const body = await r.arrayBuffer();
  if (hex(await crypto.subtle.digest('SHA-256', body)) !== sum) throw new Error(`${path} : pas encore la bonne version`);
  return new Response(body, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } });
}

async function install() {
  const cache = await caches.open(NAME);
  const older = [];
  for (const n of await caches.keys()) {
    if (n === NAME || !n.startsWith('exode-')) continue;
    const c = await caches.open(n);
    const list = await c.match(LIST);
    if (list) older.push([c, await list.json()]);
  }
  await Promise.all(Object.entries(FILES).map(async ([path, sum]) => {
    const same = older.find(([, list]) => list[path] === sum); // rien n'a changé dans ce fichier : on le reprend
    await cache.put(at(path), (same && await same[0].match(at(path))) || await download(path, sum));
  }));
  await cache.put(LIST, new Response(JSON.stringify(FILES)));
}

self.addEventListener('install', (e) => e.waitUntil(install()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith('exode-') && n !== NAME) await caches.delete(n);
  await self.clients.claim();
})()));

// La page demande à passer tout de suite à la version qui attend
self.addEventListener('message', (e) => { if (e.data === 'maintenant') self.skipWaiting(); });

// Images envoyées à EXODE avec le bouton « Partager » d'Android : mises de côté, le site les lit en s'ouvrant (voir views/capture.js)
async function shared(request) {
  const box = await caches.open('partage');
  const files = (await request.formData()).getAll('images').filter((x) => x.type?.startsWith('image/')).slice(0, 14);
  for (const [i, x] of files.entries()) {
    await box.put(at(`partage/${Date.now()}-${i}`), new Response(x, { headers: { 'Content-Type': x.type, 'X-Name': encodeURIComponent(x.name), 'X-Date': String(x.lastModified) } }));
  }
  return Response.redirect(at('#/accueil'), 303);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.href === at('partage')) { e.respondWith(shared(e.request)); return; }
  if (e.request.method !== 'GET' || url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname)) return;
  const path = decodeURIComponent(url.pathname.slice(ROOT.pathname.length)) || 'index.html';
  if (!(path in FILES)) return;
  e.respondWith(caches.open(NAME).then((c) => c.match(at(path))).then((r) => r || fetch(e.request)));
});
