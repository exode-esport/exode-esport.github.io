// Mise en forme française des nombres et des dates.

// d : chiffres après la virgule, au plus. Un compte rond s'écrit sans virgule : « 4 », pas « 4,0 »
const nf = {};
const num = (v, d) => (nf[d] ??= new Intl.NumberFormat('fr-FR', { maximumFractionDigits: d })).format(v);

export const DASH = '–';
const ok = (v) => typeof v === 'number' && Number.isFinite(v);

export const int = (v) => (ok(v) ? num(Math.round(v), 0) : DASH);
export const dec = (v, d = 1) => (ok(v) ? num(v, d) : DASH);
export const pct = (v) => (ok(v) ? `${num(Math.round(v * 100), 0)} %` : DASH);
export const signed = (v, d = 0) => (ok(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), d) : DASH);

export const compact = (v) => {
  if (!ok(v)) return DASH;
  const a = Math.abs(v);
  if (a >= 1e6) return `${num(v / 1e6, 1)} M`;
  if (a >= 1e4) return `${num(v / 1e3, 1)} k`;
  return num(Math.round(v), 0);
};

export const byFormat = {
  int, pct, compact,
  dec1: (v) => dec(v, 1),
  dec2: (v) => dec(v, 2),
};

export const duration = (sec) => {
  if (!ok(sec) || sec <= 0) return DASH;
  const m = Math.floor(sec / 60);
  return `${m}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
};

// « 18:42 », « 18.42 » ou « 18 » -> secondes
export const parseDuration = (t) => {
  const m = String(t || '').trim().match(/^(\d{1,3})(?:\s*[:.,hm']\s*(\d{1,2}))?/);
  if (!m) return null;
  const sec = Number(m[1]) * 60 + Number(m[2] || 0);
  return sec > 0 ? sec : null;
};

// Le premier du mois s'écrit « 1er »
const D = (o) => {
  const d = new Intl.DateTimeFormat('fr-FR', o);
  return { format: (ts) => d.format(ts).replace(/(^|\s)1(?=\s\p{L})/u, (_, before) => `${before}1er`) };
};
const fDay = D({ weekday: 'short', day: 'numeric', month: 'short' });
const fDayYear = D({ day: 'numeric', month: 'short', year: 'numeric' });
const fLong = D({ weekday: 'long', day: 'numeric', month: 'long' });
const fTime = D({ hour: '2-digit', minute: '2-digit' });
const fMonth = D({ month: 'long', year: 'numeric' });
const fTiny = D({ day: '2-digit', month: '2-digit' });

const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
export const startOfDay = (ts) => new Date(ts).setHours(0, 0, 0, 0);
const dayDiff = (ts, now = Date.now()) => Math.round((startOfDay(ts) - startOfDay(now)) / 864e5);

export const time = (ts) => fTime.format(ts);
export const month = (ts) => cap(fMonth.format(ts));
export const dayLong = (ts) => cap(fLong.format(ts));
export const tiny = (ts) => fTiny.format(ts);

export const day = (ts) => {
  if (!ts) return DASH;
  const d = dayDiff(ts);
  if (d === 0) return "Aujourd'hui";
  if (d === 1) return 'Demain';
  if (d === -1) return 'Hier';
  return new Date(ts).getFullYear() === new Date().getFullYear() ? cap(fDay.format(ts)) : fDayYear.format(ts);
};

export const dayTime = (ts) => (ts ? `${day(ts)} à ${time(ts)}` : DASH);

export const ago = (ts, now = Date.now()) => {
  if (!ts) return '';
  const min = Math.round((now - ts) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 60 * 24 && dayDiff(ts, now) === 0) return `il y a ${Math.round(min / 60)} h`;
  return day(ts);
};

// La même chose au milieu d'une phrase : « Lu ven. 25 déc. »
export const since = (ts) => { const t = ago(ts); return t.charAt(0).toLowerCase() + t.slice(1); };

export const countdown = (ts, now = Date.now()) => {
  const min = Math.round((ts - now) / 60000);
  if (min <= 0) return 'En cours';
  if (min < 60) return `Dans ${min} min`;
  if (min < 60 * 24) {
    const hrs = Math.floor(min / 60);
    const rest = min % 60;
    return `Dans ${hrs} h${rest ? ` ${String(rest).padStart(2, '0')}` : ''}`;
  }
  const d = dayDiff(ts, now);
  return d === 1 ? 'Demain' : `Dans ${d} jours`;
};

// Valeurs des champs <input type="date"> et <input type="time">, en heure locale
const p2 = (x) => String(x).padStart(2, '0');
export const toDateInput = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
export const toTimeInput = (ts) => {
  const d = new Date(ts);
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
export const fromInputs = (date, hour) => {
  const [y, m, d] = String(date || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  const [hh, mm] = String(hour || '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0).getTime();
};

export const plural = (n, one, many = `${one}s`) => `${int(n)} ${Math.abs(n) >= 2 ? many : one}`;

// Texte réduit à ses lettres et chiffres, dans tous les alphabets : sert à comparer et à chercher
export const fold = (t) => String(t || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
// Lettres d'autres alphabets mises pour leur forme : « VΛLΛR ». Le jeu les montre, la lecture d'une capture en fait des lettres latines.
const SHAPE = Object.fromEntries('aαаλδдʌ∆ᴀ bβвßʙ฿ cсϲᴄ¢ dđðᴅ eεеєξσςэəǝɛᴇ€ fƒꜰ gɢ hηнʜһ iιіıɪ jјᴊ kκкᴋ lłʟ£ mμмᴍ nνиπпɴ oοоøωθφфᴏ pρрþᴘ qǫ rяʀ sѕꜱ§$ tτтᴛ uцᴜ vᴠѵ wшщᴡ₩ xχх× yυуүʏ¥ zζᴢ'
  .split(' ').flatMap(([to, ...from]) => from.map((c) => [c, to])));
// Ce qu'on voit d'un nom : fold(), plus ces lettres-là
export const look = (t) => fold([...String(t || '').normalize('NFKD').toLowerCase()].map((c) => SHAPE[c] || c).join(''));
// Clé d'un nom propre. Un nom fait seulement de symboles garde les siens.
export const nameKey = (t) => fold(t) || [...String(t || '').trim()].map((c) => c.codePointAt(0).toString(16)).join('-');

export const initials = (t) => {
  const w = String(t || '?').trim().split(/[\s._-]+/).filter(Boolean);
  return ((w[0]?.[0] || '?') + (w[1]?.[0] || w[0]?.[1] || '')).toUpperCase();
};
