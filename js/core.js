/* Timecard — core utilities: DOM, dates, formatting, icons, overlays, charts, motion */

/* ------------------------------- DOM ------------------------------------- */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function el(tag, attrs = {}, html = '') {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  if (html) node.innerHTML = html;
  return node;
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function debounce(fn, ms = 220) {
  let t = null;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/* ------------------------------- Dates ----------------------------------- */
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
export const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DOW_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function isoDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export const todayISO = () => isoDate(new Date());

export function parseISO(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function addDays(s, n) {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}
export function addMonths(s, n) {
  const d = parseISO(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return isoDate(d);
}
export function startOfWeek(s = todayISO()) {
  const d = parseISO(s);
  const day = (d.getDay() + 6) % 7; // Monday-first
  d.setDate(d.getDate() - day);
  return isoDate(d);
}
export function endOfWeek(s = todayISO()) { return addDays(startOfWeek(s), 6); }
export function startOfMonth(s = todayISO()) { const d = parseISO(s); return isoDate(new Date(d.getFullYear(), d.getMonth(), 1)); }
export function endOfMonth(s = todayISO()) { const d = parseISO(s); return isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
export function daysBetween(a, b) {
  const out = [];
  let cur = a;
  let guard = 0;
  while (cur <= b && guard++ < 800) { out.push(cur); cur = addDays(cur, 1); }
  return out;
}
export function isWeekend(s) { const d = parseISO(s).getDay(); return d === 0 || d === 6; }
export function dayIdx(s) { return (parseISO(s).getDay() + 6) % 7; }

export function fmtDay(s, opts = {}) {
  const d = parseISO(s);
  return d.toLocaleDateString('en-GB', { weekday: opts.weekday ? 'long' : 'short', day: 'numeric', month: 'short', ...opts });
}
export function fmtLong(s) {
  return parseISO(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
export function fmtMonth(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
export function relDay(s) {
  const t = todayISO();
  if (s === t) return 'Today';
  if (s === addDays(t, 1)) return 'Tomorrow';
  if (s === addDays(t, -1)) return 'Yesterday';
  return fmtDay(s);
}
export function relTime(isoTs) {
  const diff = Date.now() - new Date(isoTs).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(isoTs).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function timeToMin(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}
export function minToTime(mins) {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export function fmtTime12(hhmm) {
  const mins = timeToMin(hhmm);
  if (mins === null) return '—';
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h = h24 % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${ampm}`;
}
export function fmtDur(mins) {
  if (mins === null || mins === undefined || Number.isNaN(mins)) return '—';
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  return r ? `${h}h ${r}m` : `${h}h`;
}
export function fmtHours(mins) { return (Math.max(0, mins) / 60).toFixed(2); }
export function clock12(date = new Date()) {
  let h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return { time: `${String(h).padStart(2, '0')}:${m}:${s}`, ampm };
}
export function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0] || '').join('').toUpperCase();
}
/* Reads a picked image file and returns a centre-cropped, compressed data URL.
   Keeps uploaded photos small enough to store with the workspace. */
export function imageToDataUrl(file, { width = 256, height = 256, quality = 0.82 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file) { reject(new Error('No image was chosen.')); return; }
    if (!/^image\/(png|jpe?g|webp|gif|avif)/i.test(file.type || '')) {
      reject(new Error('Choose an image file (PNG, JPEG or WebP).'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) { reject(new Error('That file is too big — pick an image under 12 MB.')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    const finish = (fn, value) => { URL.revokeObjectURL(url); fn(value); };
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('This browser cannot edit images.');
        const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
        let data = canvas.toDataURL('image/jpeg', quality);
        let q = quality;
        /* Stay under the 250 KB the database accepts per image. */
        while (data.length > 240 * 1024 && q > 0.4) {
          q = Math.max(0.4, q - 0.12);
          data = canvas.toDataURL('image/jpeg', q);
        }
        finish(resolve, data);
      } catch (err) {
        finish(reject, err);
      }
    };
    img.onerror = () => finish(reject, new Error('That image could not be read. Try another file.'));
    img.src = url;
  });
}

/* Reads a picked file exactly as it is. Used for GIFs and short clips, which
   must not go through a canvas: that would keep one frame and throw the
   animation away. */
export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) { reject(new Error('No file was chosen.')); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('That file could not be read.'));
    reader.readAsDataURL(file);
  });
}

export function titleCase(s) { return String(s || '').replace(/\b\w/g, (c) => c.toUpperCase()); }
export function pluralize(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }

/* ------------------------------- Icons ----------------------------------- */
const S = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;

export const ICONS = {
  dashboard: S('<rect x="3" y="3" width="7" height="9" rx="1.6"/><rect x="14" y="3" width="7" height="5" rx="1.6"/><rect x="14" y="12" width="7" height="9" rx="1.6"/><rect x="3" y="16" width="7" height="5" rx="1.6"/>'),
  clock: S('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  calendar: S('<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M8 3v4M16 3v4M3 10h18"/>'),
  users: S('<path d="M16 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20"/><circle cx="9" cy="7" r="3.4"/><path d="M22 20v-1.5a4 4 0 0 0-3-3.87M16.5 3.6a4 4 0 0 1 0 7.2"/>'),
  leave: S('<path d="M9 3h6a2 2 0 0 1 2 2v3H7V5a2 2 0 0 1 2-2z"/><rect x="3" y="8" width="18" height="13" rx="2.5"/><path d="M12 12v5M9.5 14.5h5"/>'),
  chart: S('<path d="M3 20h18"/><rect x="5" y="11" width="3.6" height="6" rx="1"/><rect x="11" y="7" width="3.6" height="10" rx="1"/><rect x="17" y="3.5" width="3.6" height="13.5" rx="1"/>'),
  bell: S('<path d="M18 8.5a6 6 0 1 0-12 0c0 5-2 6.5-2 6.5h16s-2-1.5-2-6.5"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/>'),
  sparkles: S('<path d="M12 3l1.9 4.9L19 9.8l-5.1 1.9L12 16.6l-1.9-4.9L5 9.8l5.1-1.9L12 3z"/><path d="M18.5 16.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/>'),
  settings: S('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  user: S('<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>'),
  search: S('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.4-3.4"/>'),
  sun: S('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: S('<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/>'),
  menu: S('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  close: S('<path d="M6 6l12 12M18 6L6 18"/>'),
  plus: S('<path d="M12 5v14M5 12h14"/>'),
  check: S('<path d="M20 6L9 17l-5-5"/>'),
  arrowRight: S('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  arrowLeft: S('<path d="M19 12H5M11 18l-6-6 6-6"/>'),
  logout: S('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>'),
  shield: S('<path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>'),
  qr: S('<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1"/>'),
  pin: S('<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="2.8"/>'),
  download: S('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>'),
  upload: S('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5M12 3v12"/>'),
  camera: S('<path d="M4 8h3l1.5-2.2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.2"/>'),
  image: S('<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m4 18 5-5 3.5 3.5L16 13l4 4"/>'),
  filter: S('<path d="M3 5h18l-7 8v6l-4 2v-8L3 5z"/>'),
  chevronLeft: S('<path d="M15 18l-6-6 6-6"/>'),
  chevronRight: S('<path d="M9 18l6-6-6-6"/>'),
  chevronDown: S('<path d="M6 9l6 6 6-6"/>'),
  edit: S('<path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>'),
  trash: S('<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>'),
  alert: S('<path d="M12 3l9.5 17H2.5L12 3z"/><path d="M12 9v5M12 17.5v.5"/>'),
  info: S('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>'),
  building: S('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 21V9h6v12M3 9h18M7 7v.5M17 7v.5M7 13v.5M17 13v.5M7 17v.5M17 17v.5"/>'),
  coffee: S('<path d="M18 8h1a3 3 0 0 1 0 6h-1"/><path d="M3 8h15v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8z"/><path d="M6 2v2M10 2v2M14 2v2"/>'),
  target: S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4"/>'),
  mail: S('<rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="m2 7 10 6 10-6"/>'),
  phone: S('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2 4.2 2 2 0 0 1 4 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7A2 2 0 0 1 22 16.9z"/>'),
  lock: S('<rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),
  eye: S('<path d="M1.5 12S5 5 12 5s10.5 7 10.5 7-3.5 7-10.5 7S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: S('<path d="M3 3l18 18"/><path d="M10.6 5.2A10 10 0 0 1 12 5c7 0 10.5 7 10.5 7a17 17 0 0 1-3.2 4.3M6.6 6.6C3.4 8.6 1.5 12 1.5 12s3.5 7 10.5 7a10 10 0 0 0 4.2-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  clipboard: S('<rect x="5" y="4" width="14" height="18" rx="2.5"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>'),
  more: S('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
  home: S('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>'),
  timer: S('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6M12 2v3"/>'),
  refresh: S('<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>'),
  key: S('<circle cx="8" cy="15" r="4"/><path d="M10.8 12.2 21 2M17 6l3 3M14 9l3 3"/>'),
  zap: S('<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/>'),
  trendUp: S('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'),
  briefcase: S('<rect x="2" y="7" width="20" height="14" rx="2.5"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M2 13h20"/>'),
  fileText: S('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>'),
  printer: S('<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>'),
  award: S('<circle cx="12" cy="9" r="5.5"/><path d="M8.5 13.5 7 22l5-2.5 5 2.5-1.5-8.5"/>'),
  instagram: S('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17" cy="7" r="1"/>'),
  linkedin: S('<path d="M4 9v11M4 5v.5M9 20v-6a3 3 0 0 1 6 0v6M9 20V9"/>'),
  twitter: S('<path d="M21 5.5a8 8 0 0 1-2.4.9A4 4 0 0 0 12 9v1A9 9 0 0 1 4 5s-4 9 5 13a10 10 0 0 1-6 2c9 5 20 0 20-11a4 4 0 0 0-.1-.9A5 5 0 0 0 21 5.5z"/>'),
  wifiOff: S('<path d="M3 3l18 18"/><path d="M5 12.5a11 11 0 0 1 4-2.3M2 8.8a16 16 0 0 1 5-3M22 8.8a16 16 0 0 0-8-3.5M8.5 16.2a6 6 0 0 1 4-1.5M12 20v.5"/>'),
};

export function icon(name, cls = '') {
  return `<span class="ico ${cls}" aria-hidden="true">${ICONS[name] || ''}</span>`;
}

/* --------------------------- Theme & motion ------------------------------ */
const THEME_KEY = 'tc_theme';
export function currentTheme() { return document.documentElement.getAttribute('data-theme') || 'light'; }
export function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* ignore */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0a0b0e' : '#f5f3ee');
}
export function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  setTheme(next);
  return next;
}

export function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

let revealObserver = null;
export function initReveal(root = document) {
  // Scroll-reveal content starts at opacity 0, so every path here must end with it
  // visible. A missing or throwing IntersectionObserver used to leave whole pages
  // invisible — that is the "blank page" failure mode.
  const showAll = () => $$('.reveal:not(.in)', root).forEach((n) => n.classList.add('in'));
  if (prefersReducedMotion() || typeof IntersectionObserver !== 'function') {
    showAll();
    return;
  }
  try {
    if (!revealObserver) {
      revealObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            revealObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    }
    $$('.reveal:not(.in)', root).forEach((n) => revealObserver.observe(n));
  } catch (e) {
    showAll();
    return;
  }
  // Safety net: if the observer never fires (slow device, element already past the
  // fold), reveal the content anyway.
  setTimeout(showAll, 1400);
}

export function animateCount(node, to, { decimals = 0, duration = 850, suffix = '', prefix = '' } = {}) {
  if (!node) return;
  const from = 0;
  if (prefersReducedMotion() || to === null || to === undefined || Number.isNaN(Number(to))) {
    node.textContent = `${prefix}${Number(to || 0).toFixed(decimals)}${suffix}`;
    return;
  }
  const start = performance.now();
  const target = Number(to);
  const step = (now) => {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    node.textContent = `${prefix}${(from + (target - from) * eased).toFixed(decimals)}${suffix}`;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function animateCounts(root = document) {
  $$('[data-count]', root).forEach((node) => {
    const decimals = Number(node.dataset.countDecimals || 0);
    animateCount(node, Number(node.dataset.count), {
      decimals,
      suffix: node.dataset.countSuffix || '',
      prefix: node.dataset.countPrefix || '',
    });
  });
}

/* ------------------------------- Toasts ---------------------------------- */
const TOAST_ICONS = { success: 'check', error: 'alert', warn: 'alert', info: 'info' };
export function toast(message, type = 'info', title = '') {
  const root = $('#toastRoot');
  if (!root) return;
  const node = el('div', { class: `toast ${type}`, role: 'status' });
  node.innerHTML = `
    <span class="t-icon">${ICONS[TOAST_ICONS[type] || 'info']}</span>
    <div class="t-body">${title ? `<strong>${esc(title)}</strong>` : ''}<span>${esc(message)}</span></div>`;
  root.appendChild(node);
  setTimeout(() => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 240);
  }, 4200);
}

/* ------------------------------- Modals ---------------------------------- */
let activeModal = null;

export function openModal({ title = '', subtitle = '', body = '', footer = '', size = '', onMount, onClose } = {}) {
  closeModal(true);
  const root = $('#modalRoot');
  const backdrop = el('div', { class: 'modal-backdrop' });
  backdrop.dataset.close = 'true';
  const modal = el('div', { class: `modal ${size}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  modal.innerHTML = `
    <div class="modal-head">
      <div><h3>${esc(title)}</h3>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
      <button class="icon-btn" data-modal-close aria-label="Close dialog">${ICONS.close}</button>
    </div>
    <div class="modal-body">${body}</div>
    ${footer ? `<div class="modal-foot">${footer}</div>` : ''}`;
  backdrop.appendChild(modal);
  root.appendChild(backdrop);
  document.body.style.overflow = 'hidden';
  activeModal = { backdrop, modal, onClose };
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-modal-close]')) closeModal();
  });
  document.addEventListener('keydown', onModalKey);
  if (onMount) onMount(modal);
  const focusable = modal.querySelector('input, select, textarea, button:not([data-modal-close])');
  if (focusable && window.innerWidth > 860) setTimeout(() => focusable.focus(), 60);
  return modal;
}

function onModalKey(e) {
  if (e.key === 'Escape') closeModal();
}

export function closeModal(silent = false) {
  if (!activeModal) return;
  const { backdrop, onClose } = activeModal;
  activeModal = null;
  document.removeEventListener('keydown', onModalKey);
  backdrop.remove();
  document.body.style.overflow = '';
  if (!silent && typeof onClose === 'function') onClose();
}

export function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', danger = true, onConfirm }) {
  const modal = openModal({
    title,
    size: 'narrow',
    body: `<p class="muted" style="margin:0;font-size:13.5px;line-height:1.6;">${esc(message)}</p>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirmAction">${esc(confirmText)}</button>`,
  });
  modal.querySelector('#confirmAction').addEventListener('click', async () => {
    closeModal();
    if (onConfirm) await onConfirm();
  });
}

/* ------------------------------- Tooltip --------------------------------- */
export function initTooltips(root = document) {
  const layer = $('#tooltipLayer');
  if (!layer) return;
  let current = null;

  const show = (target) => {
    const label = target.getAttribute('data-tip');
    if (!label) return;
    const rect = target.getBoundingClientRect();
    const tip = el('div', { class: 'tooltip' }, esc(label));
    layer.appendChild(tip);
    const tw = tip.offsetWidth;
    const left = Math.min(Math.max(rect.left + rect.width / 2, tw / 2 + 8), window.innerWidth - tw / 2 - 8);
    tip.style.left = `${left}px`;
    tip.style.top = `${rect.bottom + 9}px`;
    current = tip;
  };
  const hide = () => { if (current) { current.remove(); current = null; } };

  root.addEventListener('mouseover', (e) => {
    const t = e.target.closest('[data-tip]');
    if (t && t !== current?.dataset.for) { hide(); show(t); }
  });
  root.addEventListener('mouseout', (e) => {
    if (e.target.closest('[data-tip]')) hide();
  });
  window.addEventListener('scroll', hide, { passive: true });
}

/* -------------------------------- Charts --------------------------------- */
let chartId = 0;

function niceMax(value) {
  if (value <= 0) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(value)));
  const norm = value / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * mag;
}

export function barChart(labels, values, { height = 220, color = 'var(--accent)', altColor = null, format = (v) => v } = {}) {
  const W = 720;
  const H = height;
  const padL = 40;
  const padR = 10;
  const padT = 12;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const max = niceMax(Math.max(...values, 1));
  const slot = plotW / Math.max(1, labels.length);
  const bw = Math.min(38, slot * 0.56);
  const ticks = 4;
  let grid = '';
  for (let i = 0; i <= ticks; i++) {
    const y = padT + (plotH / ticks) * i;
    const val = max - (max / ticks) * i;
    grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" class="grid-line"/>`;
    /* Small maxima (a quiet day, a new week) read better with one decimal than
       with three ticks all rounded to the same whole number. */
    const shown = max <= 5 ? Math.round(val * 10) / 10 : Math.round(val);
    grid += `<text x="${padL - 8}" y="${y + 3.5}" text-anchor="end" class="axis-label">${esc(format(shown))}</text>`;
  }
  const bars = values.map((v, i) => {
    const h = Math.max(2, (v / max) * plotH);
    const x = padL + slot * i + (slot - bw) / 2;
    const y = padT + plotH - h;
    const fill = altColor && i === values.length - 1 ? altColor : color;
    return `<rect class="bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${fill}" style="animation-delay:${i * 35}ms">
      <title>${esc(labels[i])}: ${esc(format(v))}</title></rect>
      <text x="${(x + bw / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" class="axis-label">${esc(labels[i])}</text>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Bar chart">${grid}${bars}</svg>`;
}

export function lineChart(labels, series, { height = 230, format = (v) => v, showArea = true } = {}) {
  const W = 720;
  const H = height;
  const padL = 40;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const allValues = series.flatMap((s) => s.values);
  const max = niceMax(Math.max(...allValues, 1));
  const id = `lg${++chartId}`;
  const n = Math.max(1, labels.length - 1);
  const x = (i) => padL + (plotW / n) * i;
  const y = (v) => padT + plotH - (v / max) * plotH;

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const gy = padT + (plotH / 4) * i;
    grid += `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" class="grid-line"/>`;
    grid += `<text x="${padL - 8}" y="${gy + 3.5}" text-anchor="end" class="axis-label">${esc(format(Math.round(max - (max / 4) * i)))}</text>`;
  }
  const labelStep = Math.max(1, Math.ceil(labels.length / 8));
  const xLabels = labels.map((l, i) => (i % labelStep === 0 || i === labels.length - 1
    ? `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="axis-label">${esc(l)}</text>` : '')).join('');

  const paths = series.map((s) => {
    const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    const line = `M${pts.join(' L')}`;
    const area = showArea ? `<path d="${line} L${x(s.values.length - 1).toFixed(1)},${padT + plotH} L${padL},${padT + plotH} Z" fill="url(#${id})" opacity="0.9"/>` : '';
    const dots = s.values.map((v, i) => (s.values.length <= 14 || i === s.values.length - 1
      ? `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="var(--surface)" stroke="${s.color}" stroke-width="2"><title>${esc(labels[i])}: ${esc(format(v))}</title></circle>` : '')).join('');
    return `${area}<path d="${line}" class="line-path" stroke="${s.color}" stroke-width="2.5" style="--len:2600"/>${dots}`;
  }).join('');

  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Line chart">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${series[0].color}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="${series[0].color}" stop-opacity="0.01"/>
    </linearGradient></defs>
    ${grid}${xLabels}${paths}</svg>`;
}

export function donutChart(items, { size = 170, thickness = 18, centerLabel = '', centerValue = '' } = {}) {
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const r = (size - thickness) / 2;
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  const arcs = items.map((item) => {
    const frac = item.value / total;
    const dash = frac * circ;
    const seg = `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${item.color}" stroke-width="${thickness}"
      stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"
      stroke-linecap="butt" transform="rotate(-90 ${c} ${c})">
      <title>${esc(item.label)}: ${item.value}</title></circle>`;
    offset += dash;
    return seg;
  }).join('');
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Donut chart">
    <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="${thickness}"/>
    ${arcs}
    ${centerValue !== '' ? `<text x="${c}" y="${c - 2}" text-anchor="middle" class="donut-center" font-size="20" fill="var(--text)">${esc(centerValue)}</text>` : ''}
    ${centerLabel ? `<text x="${c}" y="${c + 16}" text-anchor="middle" class="axis-label" font-size="9.5" letter-spacing="0.08em">${esc(centerLabel.toUpperCase())}</text>` : ''}
  </svg>`;
}

export function sparkline(values, { width = 110, height = 34, color = 'var(--accent)' } = {}) {
  if (!values.length) return '';
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / Math.max(1, values.length - 1)) * (width - 4) + 2;
    const y = height - 3 - ((v - min) / span) * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/* ------------------------------ Table sort ------------------------------- */
export function sortRows(rows, key, dir = 'asc', accessors = {}) {
  const acc = accessors[key] || ((r) => r[key]);
  return [...rows].sort((a, b) => {
    const av = acc(a);
    const bv = acc(b);
    const an = typeof av === 'number' ? av : (av ?? '').toString().toLowerCase();
    const bn = typeof bv === 'number' ? bv : (bv ?? '').toString().toLowerCase();
    if (an < bn) return dir === 'asc' ? -1 : 1;
    if (an > bn) return dir === 'asc' ? 1 : -1;
    return 0;
  });
}

/* ------------------------------ CSV export ------------------------------- */
export function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function toCSV(headers, rows) {
  const escCell = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.map(escCell).join(','), ...rows.map((r) => r.map(escCell).join(','))].join('\r\n');
}

/* ------------------------------ Brand mark ------------------------------- */
/* The original clock-dial mark, shared by the app shell and the sign-in page. */
export function brandDial() {
  /* Real elements rather than pseudo-elements: hovering the logo turns the dial
     into the actual time, and JS can only rotate what it can reach. */
  return '<span class="brand-mark" aria-hidden="true"><span class="dial-ticks"></span>'
    + '<span class="dial-hand dial-hour"></span><span class="dial-hand dial-minute"></span>'
    + '<span class="dial-hand dial-second"></span><span class="dial-pin"></span></span>';
}
