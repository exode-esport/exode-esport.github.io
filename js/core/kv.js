// Petit stockage clé/valeur dans l'appareil (IndexedDB).
let dbp = null;

function open() {
  dbp ??= new Promise((resolve, reject) => {
    const rq = indexedDB.open('exode', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
    rq.onsuccess = () => resolve(rq.result);
    rq.onerror = () => reject(rq.error);
  });
  return dbp;
}

async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode);
    const rq = fn(tx.objectStore('kv'));
    tx.oncomplete = () => resolve(rq?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const kvGet = (key) => run('readonly', (st) => st.get(key));
export const kvSet = (key, value) => run('readwrite', (st) => st.put(value, key));
export const kvDel = (key) => run('readwrite', (st) => st.delete(key));

// Réglages simples de l'appareil
const PFX = 'exode.';
export const pref = {
  get(key, fallback = null) {
    try {
      const v = localStorage.getItem(PFX + key);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      if (value === null || value === undefined) localStorage.removeItem(PFX + key);
      else localStorage.setItem(PFX + key, JSON.stringify(value));
    } catch { /* stockage plein ou refusé : le réglage ne sera pas mémorisé */ }
  },
  drop(start) { // tous ceux dont le nom commence ainsi
    try { for (const k of Object.keys(localStorage)) if (k.startsWith(PFX + start)) localStorage.removeItem(k); } catch { /* stockage refusé : il n'y a rien à effacer */ }
  },
};
