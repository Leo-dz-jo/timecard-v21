/* Timecard — data layer: persistence, demo seed, auth, permissions, workforce queries */

import {
  isoDate, todayISO, addDays, addMonths, startOfWeek, startOfMonth, endOfMonth,
  daysBetween, isWeekend, timeToMin, minToTime, parseISO, dayIdx,
} from './core.js?v=50';
import {
  dbGet, dbSet, dbDel, photoSet, photoGet,
  readCollections, writeCollections, clearCollections,
} from './db.js?v=50';
import { EMAILJS } from './config.js?v=50';
import { convexEnabled, convexConfigured, convexGet, convexSet, convexMarkSynced, convexResetSnapshot } from './convex.js?v=50';
import {
  SCHEMA_VERSION, DB_KEY, LEGACY_DB_KEYS, SESSION_KEY, LEGACY_SESSION_KEYS,
  DEFAULT_DEPT_SHIFTS, migrateDatabase, validateDatabase, repairDatabase as repairSchema,
  databaseStats, describeDatabase, defaultSettings, emptyDatabase, TABLES,
  COVER_PRESETS, COVER_PRESET_IDS, DEFAULT_COVER, isImageDataUrl, isMediaDataUrl,
  MEDIA_LIMIT, MEDIA_ANIM_LIMIT, MEDIA_BUDGET, mediaUsage,
} from './schema.js?v=50';

export { MEDIA_LIMIT, MEDIA_ANIM_LIMIT, MEDIA_BUDGET };

export { COVER_PRESETS };

/* Kept at v3 on purpose: changing it would invalidate every stored password
   hash (including an existing install's login). */
const SALT = 'tc::v3';

let db = null;
const listeners = new Set();

/* ------------------------------ Persistence ------------------------------ */
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => { try { fn(db); } catch (e) { console.error(e); } }); }

export function getDB() { return db; }

/* -------------------------------- Cloud sync ------------------------------
   One workspace document is shared through Convex, so every device in the
   company sees the same people, shifts and requests. Saves are debounced into
   a single push; while offline the pending marker survives a reload, so coming
   back online sends exactly what happened on this device. */

const SYNC_PENDING = 'tc_sync_pending';
const SYNC_LAST = 'tc_sync_last';
const SYNC_ATTEMPTS = 'tc_sync_attempts';
const SYNC_BACKUP = 'tc_local_backup';

let syncTimer = null;
let syncing = false;
let retryDelay = 0;
/* Opening the app must not look like an edit: the boot write is not queued, so
   a device merely starting up never overwrites what another one just saved. */
let booting = true;

const readKey = (key) => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
const writeKey = (key, value) => {
  try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch { /* quota */ }
};

export function syncStatus() {
  return {
    configured: convexEnabled(),
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    pendingSince: readKey(SYNC_PENDING),
    pending: !!readKey(SYNC_PENDING),
    lastAt: readKey(SYNC_LAST),
    attempts: Number(readKey(SYNC_ATTEMPTS) || 0),
  };
}

/* Every save marks the workspace as "not yet in the cloud" and schedules one
   push. The marker is localStorage, so closing the tab offline loses nothing. */
function queueSync() {
  if (!convexEnabled() || booting) return;
  writeKey(SYNC_PENDING, new Date().toISOString());
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncNow().catch(() => {}); }, 1200);
}

function scheduleRetry() {
  retryDelay = Math.min(30000, retryDelay ? retryDelay * 2 : 2000);
  writeKey(SYNC_ATTEMPTS, String(Number(readKey(SYNC_ATTEMPTS) || 0) + 1));
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncNow().catch(() => {}); }, retryDelay);
}

async function pushLocal() {
  const ok = await convexSet(db);
  if (ok) {
    writeKey(SYNC_PENDING, '');
    writeKey(SYNC_ATTEMPTS, '');
    writeKey(SYNC_LAST, new Date().toISOString());
    retryDelay = 0;
    return true;
  }
  if (typeof navigator === 'undefined' || navigator.onLine) scheduleRetry();
  return false;
}

/* The copy a newer cloud document is about to replace, kept so an offline
   session can be recovered instead of vanishing. */
function keepLocalBackup() {
  try { localStorage.setItem(SYNC_BACKUP, JSON.stringify({ at: new Date().toISOString(), db })); } catch { /* quota */ }
}

export function localBackupInfo() {
  try {
    const raw = localStorage.getItem(SYNC_BACKUP);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return { at: parsed?.at || '', users: parsed?.db?.users?.length || 0 };
  } catch { return null; }
}

export function restoreLocalBackup() {
  try {
    const raw = localStorage.getItem(SYNC_BACKUP);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed?.db?.users?.length) return false;
    db = migrate(parsed.db);
    /* What the cloud holds no longer matches this copy: send all of it. */
    convexResetSnapshot();
    persist();
    window.dispatchEvent(new CustomEvent('tc:refresh'));
    return true;
  } catch (e) { return false; }
}

/* Re-rendering over somebody's half-typed form is rude, so a cloud update
   waits for the field to lose focus. */
function refreshWhenIdle() {
  const el = typeof document === 'undefined' ? null : document.activeElement;
  const typing = !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
  if (typing) { setTimeout(refreshWhenIdle, 4000); return; }
  window.dispatchEvent(new CustomEvent('tc:refresh'));
}

/* Newest win. A device that has been offline pushes what it did, unless the
   cloud already holds a newer workspace — then that one is adopted and the
   local copy is kept as a backup. */
export async function syncNow() {
  if (!convexEnabled() || !db || syncing) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  syncing = true;
  try {
    const remote = await convexGet();
    if (remote && Array.isArray(remote.users) && remote.users.length) {
      const remoteAt = Date.parse(remote?.meta?.updatedAt || '') || 0;
      const localAt = Date.parse(db?.meta?.updatedAt || '') || 0;
      const localIsDemo = !!db?.meta?.demo;
      const remoteIsDemo = !!remote?.meta?.demo;
      if (remoteAt > localAt || (localIsDemo && !remoteIsDemo)) {
        /* Only unsynced work is worth keeping; a plain demo seed is not. */
        if (readKey(SYNC_PENDING)) keepLocalBackup();
        db = migrate(remote);
        writeKey(SYNC_PENDING, '');
        writeKey(SYNC_LAST, new Date().toISOString());
        /* Adopted rows are already in the cloud; no need to send them back. */
        convexMarkSynced(db);
        try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch { /* quota */ }
        dbSet(DB_KEY, db).catch(() => {});
        scheduleCollectionsWrite();
        emit();
        refreshWhenIdle();
        return true;
      }
      if (!readKey(SYNC_PENDING)) {
        writeKey(SYNC_LAST, new Date().toISOString());
        return true;
      }
    }
    return await pushLocal();
  } finally {
    syncing = false;
  }
}

/* Structured IndexedDB writes are debounced: a burst of edits ends in a single
   transaction per table instead of one per change. */
let idbTimer = null;
let idbPending = false;
function scheduleCollectionsWrite() {
  idbPending = true;
  if (idbTimer) return;
  idbTimer = setTimeout(() => {
    idbTimer = null;
    if (!idbPending || !db) return;
    idbPending = false;
    writeCollections(db).catch(() => {});
  }, 180);
}

function persist() {
  if (db?.meta) {
    db.meta.schema = SCHEMA_VERSION;
    db.meta.updatedAt = new Date().toISOString();
    db.meta.revision = (Number(db.meta.revision) || 0) + 1;
  }
  /* Every stored row needs a key: the IndexedDB stores are keyed by id, and a
     row without one would silently miss the table store. */
  if (db) {
    for (const table of TABLES) {
      const rows = db[table.name];
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (row && !row.id) row.id = nid(table.idPrefix);
      }
    }
  }
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    storageFull = false;
  } catch (e) {
    /* Out of quota: localStorage is the mirror, so the IndexedDB copy below
       still holds the data. Tell the app rather than failing silently. */
    storageFull = true;
    try { window.dispatchEvent(new CustomEvent('tc:storage-full')); } catch { /* no window (tests) */ }
  }
  // Mirror to IndexedDB: whole-workspace snapshot plus one store per table.
  dbSet(DB_KEY, db).catch(() => {});
  scheduleCollectionsWrite();
  // Mirror to Convex (cloud database) when configured: one debounced push,
  // retried on reconnect when the device was offline.
  queueSync();
}

let storageFull = false;
export function storageIsFull() { return storageFull; }

export function save({ silent = false } = {}) {
  persist();
  if (!silent) emit();
}

export function mutate(fn, opts = {}) {
  const result = fn(db);
  save(opts);
  return result;
}

/* --------------------------------- Hash ---------------------------------- */
export async function hashPassword(pw) {
  const input = `${SALT}:${pw}`;
  try {
    if (window.crypto?.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { /* fall through */ }
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    h1 = Math.imul(h1 ^ input.charCodeAt(i), 16777619) >>> 0;
    h2 = Math.imul(h2 + input.charCodeAt(i), 2654435761) >>> 0;
  }
  return `fb${h1.toString(16)}${h2.toString(16)}`;
}

/* Finds an existing workspace in order of preference: Convex cloud, the
   per-table IndexedDB stores, the IndexedDB snapshot, then localStorage —
   including the storage keys used by earlier versions. */
async function loadWorkspace() {
  /* Every storage location is read, then the most recently updated copy wins.
     That way a debounced IndexedDB write can never resurrect old data over a
     newer localStorage write. */
  const candidates = [];
  const consider = (obj) => {
    if (obj && Array.isArray(obj.users) && obj.users.length) {
      candidates.push({ obj, at: Date.parse(obj.meta?.updatedAt || '') || 0 });
    }
  };
  if (convexEnabled()) {
    try { consider(await convexGet()); } catch (e) { /* offline */ }
  }
  try { consider(await readCollections()); } catch (e) { /* no tables */ }
  try { consider(await dbGet(DB_KEY)); } catch (e) { /* no snapshot */ }
  for (const key of [DB_KEY, ...LEGACY_DB_KEYS]) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) consider(JSON.parse(raw));
    } catch (e) { /* try the next key */ }
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.at - a.at);
  return candidates[0].obj;
}

export async function initDB() {
  const stored = await loadWorkspace();
  if (stored) {
    db = migrate(stored);
  } else if (convexConfigured() && (typeof navigator === 'undefined' || navigator.onLine)) {
    /* A brand-new device must join the company workspace, not replace it with
       demo data: the cloud copy wins when this browser has nothing stored.
       convexGet waits for the browser bundle, so this also covers a module
       that loaded before the SDK was ready. */
    const remote = await convexGet().catch(() => null);
    db = remote?.users?.length ? migrate(remote) : await seedDB();
  } else {
    db = await seedDB();
  }
  persist();
  booting = false;
  return db;
}

/* Upgrade a stored workspace to the current schema. The work happens in
   schema.js; this keeps the reference used across the data layer. */
function migrate(d) {
  return migrateDatabase(d, { company: d?.settings?.company || 'My Company', demo: !!d?.meta?.demo });
}

/* --------------------------------- Seed ---------------------------------- */
const DEPT_SHIFT = DEFAULT_DEPT_SHIFTS;

/* -------------------- Departments, job titles, work terms --------------- */
/* A broad catalogue so people can describe the work they actually do. */
export const DEPARTMENT_GROUPS = [
  { group: 'Food & beverage', items: ['Crew', 'Kitchen', 'Barista / Bar', 'Front of house', 'Cashier', 'Bakery'] },
  { group: 'Retail & sales', items: ['Retail store', 'Sales', 'Merchandising', 'Customer support', 'Call centre'] },
  { group: 'Operations', items: ['Operations', 'Production', 'Logistics & Warehouse', 'Facilities', 'Security'] },
  { group: 'Field & site work', items: ['Field service', 'Maintenance', 'Construction', 'Drivers & delivery', 'Cleaning & housekeeping'] },
  { group: 'Office & professional', items: ['Engineering', 'Product', 'Finance', 'People / HR', 'Marketing', 'Legal', 'Administration', 'IT'] },
  { group: 'Care & education', items: ['Nursing', 'Clinic', 'Caregiving', 'Teaching', 'Tutoring'] },
  { group: 'Other', items: ['General', 'Internship', 'Other'] },
];

export const JOB_TITLES = [
  'Crew member', 'Shift leader / Supervisor', 'Store manager', 'Team leader',
  'Cashier', 'Barista', 'Server / Waiter', 'Host', 'Kitchen staff / Cook', 'Baker',
  'Warehouse associate', 'Forklift operator', 'Picker / Packer', 'Delivery driver',
  'Merchandiser', 'Sales associate', 'Account executive', 'Customer support agent',
  'Call centre agent', 'Receptionist', 'Office administrator', 'Executive assistant',
  'Accountant', 'Payroll officer', 'HR officer', 'Recruiter', 'Marketing specialist',
  'Software engineer', 'QA / Tester', 'Product manager', 'Designer', 'Data analyst',
  'IT support', 'Technician', 'Electrician', 'Plumber', 'Maintenance worker',
  'Cleaner', 'Security guard', 'Nurse', 'Caregiver', 'Teacher', 'Tutor',
  'Intern', 'Trainee', 'Other',
];

export const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Temporary / Seasonal', 'Internship', 'Casual / On-call'];
export const WORK_ARRANGEMENTS = ['On-site', 'Hybrid', 'Remote'];

/* Adds a department to the company list when someone works somewhere new. */
/* Every department is a row in db.departments. Creating a person in a new
   department also creates the department, with its own shift and break rules. */
export function ensureDepartment(name, patch = {}) {
  const clean = String(name || '').trim() || 'General';
  const tpl = DEFAULT_DEPT_SHIFTS[clean];
  const s = settings() || {};
  db.departments = db.departments || [];
  db.settings.departments = db.settings.departments || [];
  let record = db.departments.find((d) => String(d.name).toLowerCase() === clean.toLowerCase());
  if (!record) {
    record = {
      id: nid('d'),
      name: clean,
      shiftStart: tpl?.start || s.workStart || '09:00',
      shiftEnd: tpl?.end || s.workEnd || '18:00',
      breakMinutes: s.breakMinutes || 0,
      breakPaid: false,
      overtimeEligible: s.overtimeEnabled !== false,
      managerId: null,
      createdAt: new Date().toISOString(),
    };
    db.departments.push(record);
  }
  Object.assign(record, patch);
  if (!db.settings.departments.some((d) => String(d).toLowerCase() === clean.toLowerCase())) {
    db.settings.departments.push(clean);
  }
  return clean;
}

function dropDepartmentIfUnused(name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  const used = (db.users || []).some((u) => String(u.department || '').toLowerCase() === clean.toLowerCase());
  if (used) return;
  db.departments = (db.departments || []).filter((d) => String(d.name).toLowerCase() !== clean.toLowerCase());
  db.settings.departments = (db.settings.departments || []).filter((d) => String(d).toLowerCase() !== clean.toLowerCase());
}

export function departmentRecords() {
  return [...(db?.departments || [])].sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

export function departmentRecord(name) {
  const clean = String(name || '').trim().toLowerCase();
  return (db?.departments || []).find((d) => String(d.name).toLowerCase() === clean) || null;
}

/* Normalises the shift, break and pay details captured at sign-up / creation. */
function workProfile(payload) {
  const s = settings() || {};
  const num = (v, fallback) => (v === undefined || v === '' || v === null || Number.isNaN(Number(v)) ? fallback : Number(v));
  const flag = (v, fallback = false) => (v === undefined || v === null || v === '' ? fallback : v === true || v === 'on' || v === 'true' || v === '1');
  return {
    employmentType: payload?.employmentType || 'Full-time',
    workArrangement: payload?.workArrangement || 'On-site',
    shiftStart: payload?.shiftStart || s.workStart || '09:00',
    shiftEnd: payload?.shiftEnd || s.workEnd || '18:00',
    weeklyHours: num(payload?.weeklyHours, 40),
    breakMinutes: num(payload?.breakMinutes, s.breakMinutes ?? 0),
    breakPaid: flag(payload?.breakPaid, false),
    overtimeEligible: flag(payload?.overtimeEligible, true),
    hourlyRate: num(payload?.hourlyRate, 0),
  };
}

const PEOPLE = [
  { name: 'Amara Okoye', role: 'admin', dept: 'Operations', title: 'Chief Operations Officer', username: 'admin', pw: 'admin123', rate: 58 },
  { name: 'Daniel Mensah', role: 'hr', dept: 'People', title: 'People & Culture Manager', username: 'hr', pw: 'hr123', rate: 42 },
  { name: 'Priya Raman', role: 'manager', dept: 'Engineering', title: 'Engineering Lead', username: 'manager', pw: 'manager123', rate: 62 },
  { name: 'Aisha Bello', role: 'employee', dept: 'Engineering', title: 'Senior Frontend Engineer', username: 'employee', pw: 'employee123', rate: 46 },
  { name: 'Marcus Chen', role: 'manager', dept: 'Sales', title: 'Head of Sales', username: 'marcus.chen', pw: 'employee123', rate: 54 },
  { name: 'Tomás Rivera', role: 'employee', dept: 'Engineering', title: 'Backend Engineer', username: 'tomas.rivera', pw: 'employee123', rate: 44 },
  { name: 'Nadia Haddad', role: 'employee', dept: 'Engineering', title: 'QA Engineer', username: 'nadia.haddad', pw: 'employee123', rate: 38 },
  { name: 'Jonas Weber', role: 'employee', dept: 'Engineering', title: 'DevOps Engineer', username: 'jonas.weber', pw: 'employee123', rate: 48 },
  { name: 'Sofia Marchetti', role: 'employee', dept: 'Sales', title: 'Account Executive', username: 'sofia.marchetti', pw: 'employee123', rate: 40 },
  { name: 'Ibrahim Diallo', role: 'employee', dept: 'Sales', title: 'Sales Development Rep', username: 'ibrahim.diallo', pw: 'employee123', rate: 32 },
  { name: 'Claire Dubois', role: 'employee', dept: 'Sales', title: 'Account Executive', username: 'claire.dubois', pw: 'employee123', rate: 41 },
  { name: 'Kwame Asante', role: 'employee', dept: 'Operations', title: 'Operations Coordinator', username: 'kwame.asante', pw: 'employee123', rate: 31 },
  { name: 'Lena Fischer', role: 'employee', dept: 'Operations', title: 'Logistics Planner', username: 'lena.fischer', pw: 'employee123', rate: 33 },
  { name: 'Rina Takahashi', role: 'employee', dept: 'Finance', title: 'Financial Analyst', username: 'rina.takahashi', pw: 'employee123', rate: 43 },
  { name: 'Omar Farouk', role: 'employee', dept: 'Finance', title: 'Accountant', username: 'omar.farouk', pw: 'employee123', rate: 39 },
  { name: 'Grace Mwangi', role: 'manager', dept: 'Support', title: 'Support Team Lead', username: 'grace.mwangi', pw: 'employee123', rate: 37 },
  { name: 'Viktor Petrov', role: 'employee', dept: 'Support', title: 'Support Specialist', username: 'viktor.petrov', pw: 'employee123', rate: 28 },
  { name: 'Elena Costa', role: 'employee', dept: 'Support', title: 'Support Specialist', username: 'elena.costa', pw: 'employee123', rate: 28 },
  { name: 'Hana Kim', role: 'hr', dept: 'People', title: 'Recruiter', username: 'hana.kim', pw: 'employee123', rate: 35 },
];

function mulberry32(a) {
  return function random() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function seedDB() {
  const rand = mulberry32(20260214);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const int = (min, max) => Math.floor(rand() * (max - min + 1)) + min;

  const users = [];
  let seq = 0;
  for (const p of PEOPLE) {
    seq += 1;
    const [first, ...rest] = p.name.split(' ');
    users.push({
      id: `u${seq}`,
      employeeId: `EMP-${String(1000 + seq)}`,
      name: p.name,
      username: p.username,
      email: `${first.toLowerCase()}.${rest.join('').toLowerCase() || 'team'}@northwind.example`,
      phone: `+1 (415) 555-${String(100 + seq)}`,
      role: p.role,
      department: p.dept,
      title: p.title,
      status: 'active',
      hireDate: isoDate(new Date(2021 + (seq % 4), (seq * 3) % 12, 2 + (seq % 25))),
      hourlyRate: p.rate,
      passwordHash: await hashPassword(p.pw),
      leaveBalances: { annual: 21, sick: 10, personal: 5 },
      preferences: { emailNotifications: true, pushNotifications: true },
      managerId: p.dept === 'Engineering' ? 'u3' : p.dept === 'Sales' ? 'u5' : p.dept === 'Support' ? 'u16' : p.role === 'employee' ? 'u1' : null,
    });
  }
  const byName = (n) => users.find((u) => u.name === n);

  const attendance = [];
  let aid = 0;
  const start = addDays(todayISO(), -74);
  const days = daysBetween(start, todayISO());

  for (const user of users) {
    const shift = DEPT_SHIFT[user.department] || { start: '09:00', end: '18:00' };
    const shiftStart = timeToMin(shift.start);
    const shiftEnd = timeToMin(shift.end);
    for (const date of days) {
      if (isWeekend(date)) continue;
      // Demo employee keeps today open so clock-in can be demonstrated live.
      if (date === todayISO() && user.username === 'employee') continue;

      const roll = rand();
      if (roll < 0.035) {
        attendance.push({ id: `a${++aid}`, userId: user.id, date, type: 'absent', in: null, out: null, breaks: [], note: 'No record', source: 'system' });
        continue;
      }
      if (roll < 0.055) {
        attendance.push({ id: `a${++aid}`, userId: user.id, date, type: 'leave', in: null, out: null, breaks: [], note: 'Approved leave', source: 'system' });
        continue;
      }

      const lateRoll = rand();
      const drift = lateRoll < 0.16 ? int(12, 42) : int(-9, 8);
      const inMin = shiftStart + drift;
      // Today is always seeded as a live, in-progress shift so the demo workspace
      // looks accurate whenever it is opened (workers are on the clock, none checked out).
      const isOpenToday = date === todayISO();
      let outMin = null;
      if (!isOpenToday) {
        const otRoll = rand();
        const extra = otRoll < 0.18 ? int(30, 95) : otRoll < 0.24 ? -int(15, 45) : int(-6, 14);
        outMin = shiftEnd + extra;
      }
      const breakStart = inMin + int(210, 300);
      const breakEnd = breakStart + int(30, 65);
      const rec = {
        id: `a${++aid}`,
        userId: user.id,
        date,
        type: 'work',
        in: minToTime(inMin),
        out: outMin === null ? null : minToTime(Math.min(outMin, 1430)),
        breaks: [{ start: minToTime(breakStart), end: minToTime(breakEnd) }],
        source: pick(['web', 'mobile', 'qr', 'mobile']),
        verified: rand() < 0.7 ? { gps: true, distance: int(8, 220) } : {},
        note: '',
      };
      attendance.push(rec);
    }
  }

  // Shifts for the previous, current and next week.
  const shifts = [];
  let sid = 0;
  const weekStart = addDays(startOfWeek(todayISO()), -7);
  for (let w = 0; w < 3; w++) {
    const base = addDays(weekStart, w * 7);
    for (const user of users) {
      const tpl = DEPT_SHIFT[user.department] || { start: '09:00', end: '18:00' };
      for (let d = 0; d < 5; d++) {
        const date = addDays(base, d);
        if (user.department === 'Support' && d === 0 && rand() < 0.5) continue;
        shifts.push({
          id: `s${++sid}`,
          userId: user.id,
          date,
          start: tpl.start,
          end: tpl.end,
          department: user.department,
          note: d === 2 && rand() < 0.2 ? 'Late coverage' : '',
        });
      }
    }
  }

  const leave = [
    { userId: byName('Sofia Marchetti').id, type: 'annual', startDate: addDays(todayISO(), 4), endDate: addDays(todayISO(), 8), reason: 'Family trip to Florence', status: 'pending', createdAt: new Date(Date.now() - 86400000 * 2).toISOString() },
    { userId: byName('Tomás Rivera').id, type: 'sick', startDate: addDays(todayISO(), -1), endDate: todayISO(), reason: 'Flu recovery', status: 'approved', decidedBy: byName('Priya Raman').id, decidedAt: new Date(Date.now() - 86400000).toISOString(), createdAt: new Date(Date.now() - 86400000 * 2).toISOString() },
    { userId: byName('Elena Costa').id, type: 'personal', startDate: addDays(todayISO(), 2), endDate: addDays(todayISO(), 2), reason: 'Apartment move', status: 'pending', createdAt: new Date(Date.now() - 86400000 * 3).toISOString() },
    { userId: byName('Ibrahim Diallo').id, type: 'annual', startDate: addDays(todayISO(), 12), endDate: addDays(todayISO(), 16), reason: 'Wedding season', status: 'approved', decidedBy: byName('Marcus Chen').id, decidedAt: new Date(Date.now() - 86400000 * 5).toISOString(), createdAt: new Date(Date.now() - 86400000 * 7).toISOString() },
    { userId: byName('Nadia Haddad').id, type: 'annual', startDate: addDays(todayISO(), -12), endDate: addDays(todayISO(), -8), reason: 'Hiking in Patagonia', status: 'approved', decidedBy: byName('Priya Raman').id, decidedAt: new Date(Date.now() - 86400000 * 16).toISOString(), createdAt: new Date(Date.now() - 86400000 * 20).toISOString() },
    { userId: byName('Viktor Petrov').id, type: 'sick', startDate: addDays(todayISO(), 3), endDate: addDays(todayISO(), 4), reason: 'Medical appointment', status: 'rejected', decidedBy: byName('Grace Mwangi').id, decidedAt: new Date(Date.now() - 86400000 * 1).toISOString(), comment: 'Please reschedule — we are short-staffed on those days.', createdAt: new Date(Date.now() - 86400000 * 4).toISOString() },
  ].map((l, i) => ({ id: `l${i + 1}`, ...l, days: daysBetween(l.startDate, l.endDate).length }));

  // Match seeded leave days against attendance so charts stay coherent.
  for (const l of leave.filter((x) => x.status === 'approved')) {
    for (const date of daysBetween(l.startDate, l.endDate)) {
      const existing = attendance.find((a) => a.userId === l.userId && a.date === date);
      if (existing) { existing.type = 'leave'; existing.in = null; existing.out = null; existing.breaks = []; existing.note = 'Approved leave'; }
      else attendance.push({ id: `a${++aid}`, userId: l.userId, date, type: 'leave', in: null, out: null, breaks: [], note: 'Approved leave', source: 'system' });
    }
  }

  const corrections = [
    { id: 'c1', userId: byName('Kwame Asante').id, date: addDays(todayISO(), -4), in: '07:02', out: '16:10', reason: 'Forgot to clock out before leaving the site', status: 'pending', createdAt: new Date(Date.now() - 86400000).toISOString() },
    { id: 'c2', userId: byName('Elena Costa').id, date: addDays(todayISO(), -7), in: '10:00', out: '19:05', reason: 'App crashed during clock-out', status: 'approved', decidedBy: byName('Grace Mwangi').id, createdAt: new Date(Date.now() - 86400000 * 6).toISOString() },
  ];

  const swaps = [
    { id: 'w1', requesterId: byName('Claire Dubois').id, targetId: byName('Ibrahim Diallo').id, date: addDays(todayISO(), 6), note: 'Client workshop conflict', status: 'pending', createdAt: new Date(Date.now() - 86400000).toISOString() },
  ];

  const notifications = [];
  let nid = 0;
  const pushNote = (userId, type, title, body, link = '') => notifications.push({
    id: `n${++nid}`, userId, type, title, body, link, read: false,
    createdAt: new Date(Date.now() - 3600000 * (nid % 30)).toISOString(),
  });
  for (const u of users) {
    pushNote(u.id, 'announcement', 'Q3 all-hands on Friday', 'Join the company update at 15:00 in the main room and online.', '/notifications');
    pushNote(u.id, 'system', 'Welcome to the new Timecard', 'Your attendance, schedule and leave now live in one place.', '/dashboard');
  }
  pushNote(byName('Priya Raman').id, 'leave', 'Leave request awaiting review', 'Sofia Marchetti requested annual leave for next week.', '/leave');
  pushNote(byName('Priya Raman').id, 'attendance', '3 team members are late today', 'Review today\'s attendance for Engineering.', '/attendance');
  pushNote(byName('Amara Okoye').id, 'attendance', 'Overtime is trending up', 'Support logged the most overtime this month.', '/reports');
  pushNote(byName('Aisha Bello').id, 'schedule', 'Shift updated', 'Your Thursday shift now starts at 09:00.', '/schedule');
  pushNote(byName('Aisha Bello').id, 'attendance', 'Clock-in reminder', 'Your shift starts at 09:00 — remember to clock in.', '/clock');

  const announcements = [
    { id: 'p1', title: 'Q3 all-hands on Friday', body: 'Company update at 15:00 in the main room and online. Coffee and pastries provided.', authorId: byName('Amara Okoye').id, date: addDays(todayISO(), -1) },
    { id: 'p2', title: 'New time-tracking policy', body: 'From next month all site visits require QR verification at the entrance. GPS check-in is available on mobile.', authorId: byName('Daniel Mensah').id, date: addDays(todayISO(), -4) },
    { id: 'p3', title: 'Support team shift rotation', body: 'Night coverage rotates weekly starting Monday. Check your schedule for the update.', authorId: byName('Grace Mwangi').id, date: addDays(todayISO(), -6) },
  ];

  const audit = [
    { id: 'g1', at: new Date(Date.now() - 3600000 * 5).toISOString(), actorId: byName('Amara Okoye').id, action: 'settings.update', detail: 'Enabled GPS verification radius 250m' },
    { id: 'g2', at: new Date(Date.now() - 86400000 * 2).toISOString(), actorId: byName('Daniel Mensah').id, action: 'employee.update', detail: 'Updated department for Elena Costa' },
    { id: 'g3', at: new Date(Date.now() - 86400000 * 3).toISOString(), actorId: byName('Priya Raman').id, action: 'leave.approve', detail: 'Approved sick leave for Tomás Rivera' },
  ];

  const departments = Object.keys(DEPT_SHIFT).map((name, i) => ({
    id: `d${i + 1}`,
    name,
    shiftStart: DEPT_SHIFT[name].start,
    shiftEnd: DEPT_SHIFT[name].end,
    breakMinutes: 60,
    breakPaid: false,
    overtimeEligible: true,
    managerId: (users.find((u) => u.department === name && u.role === 'manager') || {}).id || null,
    createdAt: new Date().toISOString(),
  }));

  return {
    meta: {
      schema: SCHEMA_VERSION,
      version: SCHEMA_VERSION,
      demo: true,
      company: 'Northwind Systems',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      revision: 0,
    },
    departments,
    settings: {
      company: 'Northwind Systems',
      workStart: '09:00',
      workEnd: '18:00',
      standardHours: 8,
      graceMinutes: 10,
      breakMinutes: 60,
      overtimeEnabled: true,
      weekStartsMonday: true,
      gps: { enabled: true, radiusMeters: 250, lat: 37.7939, lng: -122.3969, label: 'Northwind HQ, San Francisco' },
      qr: { enabled: true, token: 'TC-NW-8291-HQ' },
      emailjs: { serviceId: '', templateId: '', publicKey: '' },
      ai: { enabled: true, assistantName: 'Timecard AI' },
      notifications: { reminders: true, dailyDigest: true, anomalyAlerts: true },
      departments: Object.keys(DEPT_SHIFT),
    },
    users,
    attendance,
    shifts,
    leave,
    corrections,
    swaps,
    notifications,
    announcements,
    audit,
    messages: [],
    verifications: [],
  };
}

/* ------------------------------ Permissions ------------------------------ */
export const PERMISSIONS = {
  admin: ['*'],
  hr: [
    'employees.view', 'employees.manage', 'attendance.viewAll', 'attendance.edit',
    'schedule.manage', 'leave.approve', 'reports.view', 'notifications.manage',
    'assistant.use', 'audit.view', 'users.view', 'team.view',
  ],
  manager: [
    'employees.view', 'attendance.viewTeam', 'attendance.edit', 'schedule.manage',
    'leave.approve', 'reports.view', 'assistant.use', 'team.view',
  ],
  employee: ['attendance.own', 'leave.apply', 'schedule.own', 'assistant.use'],
};

export function can(permission, user = currentUser()) {
  if (!user) return false;
  const perms = PERMISSIONS[user.role] || [];
  return perms.includes('*') || perms.includes(permission);
}

export function roleLabel(role) {
  return { admin: 'Administrator', hr: 'HR Personnel', manager: 'Manager', employee: 'Employee' }[role] || role;
}

/* --------------------------------- Auth ---------------------------------- */
let sessionUserId = null;

export function currentUser() {
  if (!sessionUserId) return null;
  return (db?.users || []).find((u) => u.id === sessionUserId) || null;
}

export function restoreSession() {
  try {
    let raw = localStorage.getItem(SESSION_KEY);
    if (!raw) {
      for (const key of LEGACY_SESSION_KEYS) {
        raw = localStorage.getItem(key);
        if (raw) { localStorage.setItem(SESSION_KEY, raw); break; }
      }
    }
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s?.userId) return null;
    const user = (db?.users || []).find((u) => u.id === s.userId);
    if (!user || user.status !== 'active') return null;
    sessionUserId = user.id;
    return user;
  } catch (e) { return null; }
}

export function startSession(user) {
  sessionUserId = user.id;
  try { localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id, at: Date.now() })); } catch (e) { /* ignore */ }
  logAudit(user.id, 'auth.login', `${user.name} signed in`);
}

export function endSession() {
  const user = currentUser();
  if (user) logAudit(user.id, 'auth.logout', `${user.name} signed out`);
  sessionUserId = null;
  try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
}

export async function login(identifier, password) {
  const id = String(identifier || '').trim().toLowerCase();
  if (!id || !password) return { ok: false, error: 'Enter your username and password.' };
  const user = db.users.find((u) => u.username.toLowerCase() === id || u.email.toLowerCase() === id);
  if (!user) return { ok: false, error: 'No account matches those details.' };
  if (user.status !== 'active') return { ok: false, error: 'This account is suspended. Contact your administrator.' };
  const hash = await hashPassword(password);
  if (hash !== user.passwordHash) return { ok: false, error: 'Incorrect password. Please try again.' };
  startSession(user);
  save();
  return { ok: true, user };
}

export async function signup(payload) {
  const name = String(payload?.name || '').trim();
  const username = String(payload?.username || '').trim();
  const email = String(payload?.email || '').trim().toLowerCase();
  const password = String(payload?.password || '');
  if (!name) return { ok: false, error: 'Enter your full name.' };
  if (!username || username.length < 3) return { ok: false, error: 'Username must be at least 3 characters.' };
  if (!/^[a-z0-9._-]+$/i.test(username)) return { ok: false, error: 'Username may only contain letters, numbers, dots, dashes and underscores.' };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Enter a valid email address.' };
  if (!password || password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  if (allUsers().some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    return { ok: false, error: 'That username is already taken.' };
  }
  if (allUsers().some((u) => u.email.toLowerCase() === email)) {
    return { ok: false, error: 'That email is already registered.' };
  }
  const department = ensureDepartment(payload?.department);
  const seq = allUsers().length + 1;
  const user = {
    id: nid('u'),
    employeeId: `EMP-${1000 + seq}`,
    name,
    username,
    email,
    phone: payload?.phone || '',
    role: 'employee',
    department,
    title: payload?.title || 'New hire',
    status: 'active',
    hireDate: todayISO(),
    ...workProfile(payload),
    passwordHash: await hashPassword(password),
    leaveBalances: { annual: 21, sick: 10, personal: 5 },
    preferences: { emailNotifications: true, pushNotifications: true },
    managerId: null,
  };
  db.users.push(user);
  logAudit(user.id, 'auth.signup', `${user.name} created an account`);
  startSession(user);
  save();
  return { ok: true, user };
}

/* ------------------------- EmailJS verification -------------------------- */
function genCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/* Settings win over the build config, so an admin can test keys in one browser
   while js/config.js keeps the shipped site working for every visitor. */
export function emailJSConfig() {
  const saved = (db?.settings?.emailjs) || {};
  return {
    serviceId: saved.serviceId || EMAILJS.serviceId || '',
    templateId: saved.templateId || EMAILJS.templateId || '',
    publicKey: saved.publicKey || EMAILJS.publicKey || '',
  };
}

export function emailJSConfigured() {
  const c = emailJSConfig();
  return !!(c.serviceId && c.templateId && c.publicKey);
}

function emailJSReady() {
  return emailJSConfigured() && typeof emailjs !== 'undefined';
}

/* EmailJS is loaded in the background by index.html (never blocking first paint).
   Only wait for it when the mail is actually about to be sent. */
async function ensureEmailJS() {
  if (typeof emailjs !== 'undefined') return true;
  if (typeof window.__loadCdn === 'function') {
    await window.__loadCdn('emailjs', 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js', 8000);
  }
  return typeof emailjs !== 'undefined';
}

export async function sendVerificationEmail(toEmail, code, purpose) {
  const c = emailJSConfig();
  if (!emailJSConfigured()) {
    /* No keys: the caller shows the code on screen so the flow still completes. */
    return { ok: true, devCode: code, sent: false, reason: 'not-configured' };
  }
  const loaded = await ensureEmailJS();
  if (!loaded) {
    return {
      ok: false,
      reason: 'offline',
      error: 'The email service could not be loaded. Check your connection and try again.',
    };
  }
  const label = purpose === 'password reset' ? 'Password reset'
    : purpose === 'test' ? 'Timecard test email'
      : 'Verify your Timecard email';
  try {
    if (!window.__emailjsInited) { emailjs.init({ publicKey: c.publicKey }); window.__emailjsInited = true; }
    /* A wide set of variable names so the usual EmailJS templates work as-is. */
    await emailjs.send(c.serviceId, c.templateId, {
      to_email: toEmail,
      to_name: toEmail.split('@')[0],
      email: toEmail,
      user_email: toEmail,
      reply_to: toEmail,
      verification_code: code,
      passcode: code,
      code,
      purpose: purpose || 'verification',
      subject: `${label} — code ${code}`,
      title: label,
      app_name: (db?.settings?.company) || 'Timecard',
      expires_in: '10 minutes',
      message: `Your ${purpose || 'verification'} code is ${code}. It expires in 10 minutes. If you did not request it, ignore this email.`,
    }, { publicKey: c.publicKey });
    return { ok: true, sent: true, reason: 'sent' };
  } catch (e) {
    const detail = (e && (e.text || e.message)) || 'unknown error';
    return {
      ok: false,
      reason: 'rejected',
      error: `EmailJS rejected the request (${detail}). Check the service, template and public key in Settings → Integrations.`,
    };
  }
}

/* Used by Settings → Integrations to prove the keys work before going live. */
export async function sendTestEmail(toEmail) {
  if (!emailJSConfigured()) {
    return { ok: false, error: 'Add your EmailJS Service ID, Template ID and public key first.' };
  }
  const to = String(toEmail || '').trim();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return { ok: false, error: 'Enter a valid email address to send the test to.' };
  }
  return sendVerificationEmail(to, genCode(), 'test');
}

export async function requestSignupCode(payload) {
  const name = String(payload?.name || '').trim();
  const username = String(payload?.username || '').trim();
  const email = String(payload?.email || '').trim().toLowerCase();
  const password = String(payload?.password || '');
  if (!name) return { ok: false, error: 'Enter your full name.' };
  if (!username || username.length < 3) return { ok: false, error: 'Username must be at least 3 characters.' };
  if (!/^[a-z0-9._-]+$/i.test(username)) return { ok: false, error: 'Username may only contain letters, numbers, dots, dashes and underscores.' };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Enter a valid email address.' };
  if (!password || password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  if (allUsers().some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    return { ok: false, error: 'That username is already taken.' };
  }
  if (allUsers().some((u) => u.email.toLowerCase() === email)) {
    return { ok: false, error: 'That email is already registered.' };
  }
  const code = genCode();
  const expiresAt = Date.now() + 10 * 60 * 1000;
  db.verifications = db.verifications || [];
  db.verifications.push({ id: nid('v'), type: 'signup', email, code, expiresAt, used: false,     payload: {
      name, username, email, password,
      department: payload?.department,
      title: payload?.title,
      employmentType: payload?.employmentType,
      workArrangement: payload?.workArrangement,
      shiftStart: payload?.shiftStart,
      shiftEnd: payload?.shiftEnd,
      weeklyHours: payload?.weeklyHours,
      breakMinutes: payload?.breakMinutes,
      breakPaid: payload?.breakPaid,
      overtimeEligible: payload?.overtimeEligible,
      hourlyRate: payload?.hourlyRate,
    } });
  save();
  const r = await sendVerificationEmail(email, code, 'signup');
  if (!r.ok) return r;
  return { ok: true, sent: r.sent, devCode: r.devCode };
}

export async function verifySignupCode(email, code) {
  const em = String(email || '').trim().toLowerCase();
  const c = String(code || '').trim();
  db.verifications = db.verifications || [];
  const entry = [...db.verifications].reverse().find((v) => v.type === 'signup' && v.email === em && !v.used);
  if (!entry) return { ok: false, error: 'No pending verification for this email.' };
  if (Date.now() > entry.expiresAt) return { ok: false, error: 'Verification code has expired. Request a new one.' };
  if (entry.code !== c) return { ok: false, error: 'Incorrect verification code.' };
  const p = entry.payload;
  const department = ensureDepartment(p.department);
  const seq = allUsers().length + 1;
  const user = {
    id: nid('u'),
    employeeId: `EMP-${1000 + seq}`,
    name: p.name,
    username: p.username,
    email: p.email,
    phone: '',
    role: 'employee',
    department,
    title: p.title || 'New hire',
    status: 'active',
    hireDate: todayISO(),
    ...workProfile(p),
    passwordHash: await hashPassword(p.password),
    leaveBalances: { annual: 21, sick: 10, personal: 5 },
    preferences: { emailNotifications: true, pushNotifications: true },
    managerId: null,
  };
  db.users.push(user);
  entry.used = true;
  logAudit(user.id, 'auth.signup', `${user.name} created an account (verified)`);
  startSession(user);
  save();
  return { ok: true, user };
}

export async function requestPasswordReset(identifier) {
  const id = String(identifier || '').trim().toLowerCase();
  if (!id) return { ok: false, error: 'Enter your username or email.' };
  const user = allUsers().find((u) => u.username.toLowerCase() === id || u.email.toLowerCase() === id);
  if (!user) return { ok: false, error: 'No account matches those details.' };
  const code = genCode();
  const expiresAt = Date.now() + 10 * 60 * 1000;
  db.verifications = db.verifications || [];
  db.verifications.push({ id: nid('v'), type: 'reset', email: user.email, code, expiresAt, used: false, userId: user.id });
  save();
  const r = await sendVerificationEmail(user.email, code, 'password reset');
  if (!r.ok) return r;
  return { ok: true, email: user.email, sent: r.sent, devCode: r.devCode };
}

export async function resetPasswordWithCode(email, code, newPassword) {
  const em = String(email || '').trim().toLowerCase();
  const c = String(code || '').trim();
  if (!newPassword || newPassword.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  db.verifications = db.verifications || [];
  const entry = [...db.verifications].reverse().find((v) => v.type === 'reset' && v.email === em && !v.used);
  if (!entry) return { ok: false, error: 'No pending reset for this email.' };
  if (Date.now() > entry.expiresAt) return { ok: false, error: 'Verification code has expired. Request a new one.' };
  if (entry.code !== c) return { ok: false, error: 'Incorrect verification code.' };
  const user = userById(entry.userId);
  if (!user) return { ok: false, error: 'Account not found.' };
  user.passwordHash = await hashPassword(newPassword);
  entry.used = true;
  logAudit(user.id, 'auth.reset', 'Password reset via verification code');
  startSession(user);
  save();
  return { ok: true, user };
}

export async function changePassword(userId, currentPw, nextPw) {
  const user = userById(userId);
  if (!user) return { ok: false, error: 'Account not found.' };
  if ((await hashPassword(currentPw)) !== user.passwordHash) return { ok: false, error: 'Current password is incorrect.' };
  if (!nextPw || nextPw.length < 8) return { ok: false, error: 'Use at least 8 characters for the new password.' };
  user.passwordHash = await hashPassword(nextPw);
  logAudit(currentUser()?.id, 'auth.password', `Password changed for ${user.name}`);
  save();
  return { ok: true };
}

/* ------------------------------- Queries --------------------------------- */
export const allUsers = () => db?.users || [];
export const userById = (id) => (db?.users || []).find((u) => u.id === id) || null;
export const departments = () => Array.from(new Set(allUsers().map((u) => u.department))).sort();
export const settings = () => db.settings;

export function visibleUserIds(user = currentUser()) {
  if (!user) return [];
  if (can('employees.manage', user) || can('attendance.viewAll', user)) return allUsers().map((u) => u.id);
  if (can('attendance.viewTeam', user)) {
    return allUsers().filter((u) => u.department === user.department || u.id === user.id).map((u) => u.id);
  }
  return [user.id];
}

export function visibleUsers(user = currentUser()) {
  const ids = new Set(visibleUserIds(user));
  return allUsers().filter((u) => ids.has(u.id));
}

export const attendanceAll = () => db?.attendance || [];
export const shiftFor = (userId, date) => (db?.shifts || []).find((s) => s.userId === userId && s.date === date) || null;
export const shiftsFor = (userId, from, to) => (db?.shifts || []).filter((s) => s.userId === userId && s.date >= from && s.date <= to);
export const recordFor = (userId, date) => (db?.attendance || []).find((a) => a.userId === userId && a.date === date) || null;
export const todayRecord = (userId) => recordFor(userId, todayISO());

export function recordsFor(userId, from, to) {
  return (db?.attendance || []).filter((a) => a.userId === userId && a.date >= from && a.date <= to);
}
export function recordsInRange(userIds, from, to) {
  const set = new Set(userIds);
  return (db?.attendance || []).filter((a) => set.has(a.userId) && a.date >= from && a.date <= to);
}
export const leaveAll = () => db?.leave || [];
export const leaveFor = (userId) => (db?.leave || []).filter((l) => l.userId === userId);
export const correctionsAll = () => db?.corrections || [];
export const swapsAll = () => db?.swaps || [];
export const announcements = () => [...(db?.announcements || [])].sort((a, b) => b.date.localeCompare(a.date));
export const auditLog = () => [...(db?.audit || [])].sort((a, b) => b.at.localeCompare(a.at));

/* ---------------------------- Attendance math ---------------------------- */
export function nowMinutes(date = new Date()) {
  return date.getHours() * 60 + date.getMinutes();
}

export function currentTimeHHMM(date = new Date()) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function shiftWindow(user, date) {
  const shift = shiftFor(user.id, date);
  const s = settings();
  /* Precedence: personal shift → department shift rules → company defaults. */
  const dept = departmentRecord(user?.department);
  const start = shift?.start || dept?.shiftStart || s.workStart || '09:00';
  const end = shift?.end || dept?.shiftEnd || s.workEnd || '18:00';
  return { start, end, startMin: timeToMin(start) ?? 540, endMin: timeToMin(end) ?? 1080, shift };
}

export function breakMinutes(rec) {
  if (!rec || !Array.isArray(rec.breaks)) return 0;
  return rec.breaks.reduce((sum, b) => {
    const start = timeToMin(b.start);
    const end = b.end ? timeToMin(b.end) : nowMinutes();
    if (start === null || end === null) return sum;
    return sum + Math.max(0, end - start);
  }, 0);
}

export function onBreak(rec) {
  if (!rec || !Array.isArray(rec.breaks) || !rec.breaks.length) return false;
  return !rec.breaks[rec.breaks.length - 1].end;
}

/**
 * Derived attendance metrics for a record.
 * Live records (clocked in, not out) use the current time.
 */
export function recordStats(rec, user = userById(rec?.userId), date = rec?.date) {
  const empty = { worked: 0, late: 0, early: 0, overtime: 0, breakMin: 0, status: 'absent', in: null, out: null, live: false };
  if (!rec) return empty;
  if (rec.type === 'leave') return { ...empty, status: 'leave' };
  if (rec.type === 'absent') return { ...empty, status: 'absent' };

  const inMin = timeToMin(rec.in);
  if (inMin === null) return { ...empty, status: 'absent' };

  const s = settings();
  const win = user ? shiftWindow(user, date || rec.date) : { startMin: timeToMin(s.workStart), endMin: timeToMin(s.workEnd) };
  const outMin = timeToMin(rec.out);
  const live = outMin === null;
  const endMin = live ? nowMinutes() : outMin;
  const brk = breakMinutes(rec);
  const breakDeduction = user?.breakPaid ? 0 : brk;
  const worked = Math.max(0, endMin - inMin - breakDeduction);
  const late = Math.max(0, inMin - (win.startMin + (s.graceMinutes || 0)));
  const early = live ? 0 : Math.max(0, win.endMin - outMin);
  const standard = (s.standardHours || 8) * 60;
  const overtime = s.overtimeEnabled === false ? 0 : Math.max(0, worked - standard);

  let status = 'present';
  if (live) status = 'working';
  else if (late > 0) status = 'late';
  return { worked, late, early, overtime, breakMin: brk, status, in: rec.in, out: rec.out, live };
}

export function statusOf(rec, user) {
  if (!rec) return 'absent';
  const st = recordStats(rec, user).status;
  return st;
}

export function attendanceSummary(user, from, to) {
  const us = Array.isArray(user) ? user : [user];
  const ids = us.map((u) => u.id);
  const recs = recordsInRange(ids, from, to);
  const totals = { days: 0, worked: 0, overtime: 0, late: 0, lateCount: 0, absent: 0, leave: 0, early: 0, present: 0 };
  for (const rec of recs) {
    const u = userById(rec.userId);
    const st = recordStats(rec, u, rec.date);
    if (st.status === 'absent') { totals.absent += 1; continue; }
    if (st.status === 'leave') { totals.leave += 1; continue; }
    totals.present += 1;
    totals.days += 1;
    totals.worked += st.worked;
    totals.overtime += st.overtime;
    totals.early += st.early;
    if (st.late > 0) { totals.late += st.late; totals.lateCount += 1; }
  }
  return totals;
}

export function shiftLabel(rec) { return rec ? `${rec.in || '—'} – ${rec.out || '…'}` : '—'; }

/* ------------------------------ Mutations -------------------------------- */
let idSeq = Date.now() % 100000;
const nid = (p) => `${p}${++idSeq}`;

export function logAudit(actorId, action, detail) {
  if (!db) return;
  db.audit.unshift({ id: nid('g'), at: new Date().toISOString(), actorId, action, detail });
  if (db.audit.length > 300) db.audit.length = 300;
}

export function notify(userId, { type = 'system', title, body = '', link = '' }) {
  db.notifications.unshift({
    id: nid('n'), userId, type, title, body, link, read: false, createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 500) db.notifications.length = 500;
}

export function notificationsFor(user) {
  if (!user) return [];
  return db.notifications.filter((n) => n.userId === user.id || n.userId === 'all')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export function unreadCount(user = currentUser()) {
  return notificationsFor(user).filter((n) => !n.read).length;
}
export function markNotificationRead(id) {
  const n = db.notifications.find((x) => x.id === id);
  if (n) { n.read = true; save(); }
}
export function markAllNotificationsRead(user = currentUser()) {
  notificationsFor(user).forEach((n) => { n.read = true; });
  save();
}

export function clockIn(user, { source = 'web', geo = null, note = '', photo = null } = {}) {
  const date = todayISO();
  const existing = recordFor(user.id, date);
  if (existing && existing.type === 'work' && existing.in) {
    return { ok: false, error: 'You are already clocked in today.' };
  }
  const time = currentTimeHHMM();
  if (existing) {
    existing.in = time;
    existing.out = null;
    existing.breaks = [];
    existing.type = 'work';
    existing.source = source;
    existing.note = note;
    if (geo) existing.verified = geo;
  } else {
    db.attendance.push({
      id: nid('a'), userId: user.id, date, type: 'work', in: time, out: null,
      breaks: [], source, note, verified: geo || {},
    });
  }
  logAudit(user.id, 'attendance.clockIn', `Clocked in at ${time} (${source})`);
  save();
  const rec = existing || db.attendance[db.attendance.length - 1];
  return { ok: true, time, recordId: rec?.id };
}

export function clockOut(user, { source = 'web', photo = null } = {}) {
  const rec = recordFor(user.id, todayISO());
  if (!rec || !rec.in || rec.out) return { ok: false, error: 'You are not currently clocked in.' };
  if (onBreak(rec)) rec.breaks[rec.breaks.length - 1].end = currentTimeHHMM();
  rec.out = currentTimeHHMM();
  rec.source = source;
  const st = recordStats(rec, user, rec.date);
  logAudit(user.id, 'attendance.clockOut', `Clocked out at ${rec.out} · ${(st.worked / 60).toFixed(2)}h worked`);
  if (st.overtime > 30) {
    notify(user.id, { type: 'attendance', title: 'Overtime recorded', body: `${Math.round(st.overtime)} minutes of overtime was added to today.`, link: '/attendance' });
  }
  save();
  return { ok: true, time: rec.out, stats: st, recordId: rec.id };
}

export function toggleBreak(user) {
  const rec = recordFor(user.id, todayISO());
  if (!rec || !rec.in || rec.out) return { ok: false, error: 'Clock in before starting a break.' };
  const brk = rec.breaks[rec.breaks.length - 1];
  if (brk && !brk.end) {
    brk.end = currentTimeHHMM();
    logAudit(user.id, 'attendance.breakEnd', 'Break ended');
    save();
    return { ok: true, state: 'ended' };
  }
  rec.breaks.push({ start: currentTimeHHMM(), end: null });
  logAudit(user.id, 'attendance.breakStart', 'Break started');
  save();
  return { ok: true, state: 'started' };
}

export function leaveBalance(user, type) {
  if (!user) return { allowance: 0, used: 0, remaining: 0 };
  const allowance = user.leaveBalances?.[type] ?? 0;
  const year = todayISO().slice(0, 4);
  const used = leaveAll()
    .filter((l) => l.userId === user.id && l.type === type && l.status === 'approved' && l.startDate.startsWith(year))
    .reduce((sum, l) => sum + (l.days || daysBetween(l.startDate, l.endDate).length), 0);
  const pending = leaveAll()
    .filter((l) => l.userId === user.id && l.type === type && l.status === 'pending' && l.startDate.startsWith(year))
    .reduce((sum, l) => sum + (l.days || 1), 0);
  return { allowance, used, pending, remaining: Math.max(0, allowance - used) };
}

export const LEAVE_TYPES = [
  { value: 'annual', label: 'Annual leave', color: 'var(--accent)', soft: 'var(--accent-soft)' },
  { value: 'sick', label: 'Sick leave', color: 'var(--ink-amber)', soft: 'var(--amber-soft)', needsCertificate: true },
  { value: 'personal', label: 'Personal leave', color: 'var(--ink-violet)', soft: 'var(--violet-soft)' },
  { value: 'emergency', label: 'Emergency leave', color: 'var(--ink-red)', soft: 'var(--red-soft)', noBalance: true },
  { value: 'fit_to_work', label: 'Fit-to-work clearance', color: 'var(--ink-teal)', soft: 'var(--teal-soft)', noBalance: true, needsCertificate: true },
  { value: 'unpaid', label: 'Unpaid leave', color: 'var(--text-muted)', soft: 'var(--surface-2)', noBalance: true },
];

export const LEAVE_TYPE_LABEL = (value) => LEAVE_TYPES.find((t) => t.value === value)?.label || value;

export function requestLeave(actor, { type, startDate, endDate, reason, certificate = '', fitToWork = false }) {
  if (!startDate || !endDate) return { ok: false, error: 'Choose a start and end date.' };
  if (endDate < startDate) return { ok: false, error: 'The end date cannot be before the start date.' };
  const meta = LEAVE_TYPES.find((t) => t.value === type) || {};
  const days = daysBetween(startDate, endDate).length;
  const balance = leaveBalance(actor, type);
  if (!meta.noBalance && days > balance.remaining) {
    return { ok: false, error: `That request is ${days} days but only ${balance.remaining} remain.` };
  }
  if (meta.needsCertificate && !String(reason || '').trim()) {
    return { ok: false, error: 'Add a short note describing the illness or medical reason.' };
  }
  const entry = {
    id: nid('l'), userId: actor.id, type, startDate, endDate, days,
    reason: reason || '', certificate: String(certificate || '').trim(), fitToWork: Boolean(fitToWork),
    status: 'pending', createdAt: new Date().toISOString(),
  };
  db.leave.unshift(entry);
  const approver = actor.managerId ? userById(actor.managerId) : null;
  if (approver) {
    notify(approver.id, {
      type: 'leave', title: 'New leave request',
      body: `${actor.name} requested ${days} day(s) of ${LEAVE_TYPE_LABEL(type)}.`, link: '/leave',
    });
  }
  allUsers().filter((u) => u.role === 'hr' || u.role === 'admin').forEach((u) => notify(u.id, {
    type: 'leave', title: 'Leave request submitted',
    body: `${actor.name} · ${startDate} → ${endDate} (${LEAVE_TYPE_LABEL(type)})`, link: '/leave',
  }));
  logAudit(actor.id, 'leave.request', `${days} day(s) ${LEAVE_TYPE_LABEL(type)} leave from ${startDate}`);
  save();
  return { ok: true, entry };
}

export function decideLeave(actor, id, status, comment = '') {
  const entry = db.leave.find((l) => l.id === id);
  if (!entry) return { ok: false, error: 'Request not found.' };
  entry.status = status;
  entry.decidedBy = actor.id;
  entry.decidedAt = new Date().toISOString();
  entry.comment = comment;
  notify(entry.userId, {
    type: 'leave',
    title: status === 'approved' ? 'Leave approved' : 'Leave declined',
    body: `${entry.startDate} → ${entry.endDate}${comment ? ` · ${comment}` : ''}`,
    link: '/leave',
  });
  logAudit(actor.id, `leave.${status}`, `${status} leave for ${userById(entry.userId)?.name || entry.userId}`);
  save();
  return { ok: true };
}

export function requestCorrection(actor, { date, in: inTime, out, reason }) {
  if (!date) return { ok: false, error: 'Choose the date to correct.' };
  db.corrections.unshift({
    id: nid('c'), userId: actor.id, date, in: inTime, out, reason,
    status: 'pending', createdAt: new Date().toISOString(),
  });
  const approver = actor.managerId ? userById(actor.managerId) : null;
  if (approver) notify(approver.id, { type: 'attendance', title: 'Correction requested', body: `${actor.name} · ${date}`, link: '/attendance' });
  logAudit(actor.id, 'attendance.correction', `Correction requested for ${date}`);
  save();
  return { ok: true };
}

export function decideCorrection(actor, id, status) {
  const entry = db.corrections.find((c) => c.id === id);
  if (!entry) return { ok: false, error: 'Request not found.' };
  entry.status = status;
  entry.decidedBy = actor.id;
  entry.decidedAt = new Date().toISOString();
  if (status === 'approved') {
    const rec = recordFor(entry.userId, entry.date);
    if (rec) {
      if (entry.in) rec.in = entry.in;
      if (entry.out) rec.out = entry.out;
      rec.type = 'work';
    } else {
      db.attendance.push({
        id: nid('a'), userId: entry.userId, date: entry.date, type: 'work',
        in: entry.in || null, out: entry.out || null, breaks: [], source: 'correction', note: entry.reason,
      });
    }
  }
  notify(entry.userId, {
    type: 'attendance', title: `Correction ${status}`,
    body: `${entry.date}${entry.in ? ` · in ${entry.in}` : ''}${entry.out ? ` · out ${entry.out}` : ''}`,
    link: '/attendance',
  });
  logAudit(actor.id, `attendance.correction.${status}`, `${entry.date} for ${userById(entry.userId)?.name}`);
  save();
  return { ok: true };
}

export function requestSwap(actor, { date, targetId, note }) {
  if (!date) return { ok: false, error: 'Choose a shift date.' };
  db.swaps.unshift({
    id: nid('w'), requesterId: actor.id, targetId: targetId || null, date,
    note: note || '', status: 'pending', createdAt: new Date().toISOString(),
  });
  if (targetId) notify(targetId, { type: 'schedule', title: 'Shift swap request', body: `${actor.name} asked to swap ${date}.`, link: '/schedule' });
  logAudit(actor.id, 'schedule.swap', `Swap requested for ${date}`);
  save();
  return { ok: true };
}

export function decideSwap(actor, id, status) {
  const entry = db.swaps.find((s) => s.id === id);
  if (!entry) return { ok: false, error: 'Request not found.' };
  entry.status = status;
  entry.decidedBy = actor.id;
  notify(entry.requesterId, { type: 'schedule', title: `Swap ${status}`, body: `Your request for ${entry.date} was ${status}.`, link: '/schedule' });
  logAudit(actor.id, `schedule.swap.${status}`, `Swap ${entry.date}`);
  save();
  return { ok: true };
}

export function assignShift(actor, { userId, date, start, end, note = '' }) {
  const existing = shiftFor(userId, date);
  if (existing) {
    Object.assign(existing, { start, end, note, department: userById(userId)?.department });
  } else {
    db.shifts.push({ id: nid('s'), userId, date, start, end, department: userById(userId)?.department, note });
  }
  notify(userId, { type: 'schedule', title: 'Shift updated', body: `${date} · ${start}–${end}`, link: '/schedule' });
  // Self-service: when an employee adds or changes their own shift, let the
  // manager (and HR) know so the roster stays trustworthy.
  if (actor.id === userId) {
    const target = userById(userId);
    const leads = new Set([target?.managerId, ...allUsers().filter((u) => u.role === 'hr' || u.role === 'admin').map((u) => u.id)].filter(Boolean));
    leads.forEach((leadId) => {
      if (leadId === actor.id) return;
      notify(leadId, {
        type: 'schedule', title: 'Self-scheduled shift',
        body: `${target?.name || 'An employee'} added ${date} · ${start}–${end}`, link: '/schedule',
      });
    });
  }
  logAudit(actor.id, 'schedule.assign', `${date} ${start}-${end} for ${userById(userId)?.name}`);
  save();
  return { ok: true };
}

export function removeShift(actor, userId, date) {
  const idx = db.shifts.findIndex((s) => s.userId === userId && s.date === date);
  if (idx === -1) return { ok: false, error: 'No shift found.' };
  db.shifts.splice(idx, 1);
  notify(userId, { type: 'schedule', title: 'Shift removed', body: `Your shift on ${date} was removed.`, link: '/schedule' });
  logAudit(actor.id, 'schedule.remove', `Removed ${date} for ${userById(userId)?.name}`);
  save();
  return { ok: true };
}

export function saveAttendance(actor, userId, date, { in: inTime, out, note = '' }) {
  let rec = recordFor(userId, date);
  if (!rec) {
    rec = { id: nid('a'), userId, date, type: 'work', in: inTime || null, out: out || null, breaks: [], source: 'admin', note };
    db.attendance.push(rec);
  } else {
    rec.in = inTime || null;
    rec.out = out || null;
    rec.type = inTime ? 'work' : 'absent';
    rec.note = note;
  }
  logAudit(actor.id, 'attendance.edit', `Edited ${date} for ${userById(userId)?.name}`);
  save();
  return { ok: true, rec };
}

export function addEmployee(actor, payload) {
  if (allUsers().some((u) => u.username.toLowerCase() === payload.username.toLowerCase())) {
    return { ok: false, error: 'That username is already taken.' };
  }
  if (allUsers().some((u) => u.email.toLowerCase() === payload.email.toLowerCase())) {
    return { ok: false, error: 'That email is already in use.' };
  }
  const nextNum = 1000 + allUsers().length + 1;
  const department = ensureDepartment(payload.department);
  const user = {
    id: nid('u'),
    employeeId: payload.employeeId || `EMP-${nextNum}`,
    name: payload.name,
    username: payload.username,
    email: payload.email,
    phone: payload.phone || '',
    role: payload.role || 'employee',
    department,
    title: payload.title || '',
    status: 'active',
    hireDate: payload.hireDate || todayISO(),
    ...workProfile(payload),
    weeklyHours: Number(payload.weeklyHours) || 40,
    passwordHash: payload.passwordHash,
    leaveBalances: { annual: 21, sick: 10, personal: 5 },
    preferences: { emailNotifications: true, pushNotifications: true },
    managerId: payload.managerId || null,
  };
  db.users.push(user);
  logAudit(actor.id, 'employee.create', `Created ${user.name} (${user.department})`);
  save();
  return { ok: true, user };
}

export function updateEmployee(actor, userId, patch) {
  const user = userById(userId);
  if (!user) return { ok: false, error: 'Employee not found.' };
  const previousDepartment = user.department;
  if (patch.department) patch.department = ensureDepartment(patch.department);
  Object.assign(user, patch);
  if (previousDepartment && previousDepartment !== user.department) dropDepartmentIfUnused(previousDepartment);
  logAudit(actor.id, 'employee.update', `Updated ${user.name}`);
  save();
  return { ok: true, user };
}

/* Profile photo and cover. Both images are compressed by the caller (canvas) and
   arrive as data URLs, so the workspace stays self-contained and syncs to the
   cloud with everything else. */
export function setProfileMedia(actor, userId, patch = {}) {
  const user = userById(userId);
  if (!user) return { ok: false, error: 'Person not found.' };
  const avatar = patch.avatar === undefined ? user.avatar || '' : (patch.avatar || '');
  const cover = patch.cover ? { ...DEFAULT_COVER(), ...(user.cover || {}), ...patch.cover } : { ...DEFAULT_COVER(), ...(user.cover || {}) };

  if (avatar && !isMediaDataUrl(avatar)) return { ok: false, error: 'Choose an image, a GIF or a short video.' };
  if (cover.image && !isMediaDataUrl(cover.image)) return { ok: false, error: 'Choose an image, a GIF or a short video.' };
  /* Animated files are stored untouched so they keep moving, so they get their
     own, larger allowance instead of the still-photo cap. */
  const cap = (v) => (/^data:(video\/|image\/gif)/i.test(v) ? MEDIA_ANIM_LIMIT : MEDIA_LIMIT);
  if ((avatar && avatar.length > cap(avatar)) || (cover.image && cover.image.length > cap(cover.image))) {
    return { ok: false, error: `That file is too large. Photos must stay under ${Math.round(MEDIA_LIMIT / 1024)} KB; GIFs and clips under ${Math.round(MEDIA_ANIM_LIMIT / 1024)} KB.` };
  }
  if (!COVER_PRESET_IDS.includes(cover.preset)) cover.preset = COVER_PRESETS[0].id;
  cover.type = cover.type === 'image' && cover.image ? 'image' : 'preset';
  cover.motion = cover.motion !== false;

  /* The whole workspace shares one budget: refuse a change that would push the
     stored images past it, so saving can never run out of browser storage. */
  const others = mediaUsage(db).bytes - (user.avatar?.length || 0) - (user.cover?.image?.length || 0);
  if (others + avatar.length + cover.image.length > MEDIA_BUDGET) {
    const used = Math.round((others + avatar.length + cover.image.length) / 1024);
    return {
      ok: false,
      error: `Profile image storage is full (${used} KB of ${Math.round(MEDIA_BUDGET / 1024)} KB). Remove a cover photo to free space.`,
    };
  }

  if (patch.avatar !== undefined) user.avatar = avatar;
  if (patch.cover) user.cover = cover;
  save();
  return { ok: true, user };
}

export function profileMediaUsage() {
  return mediaUsage(db);
}

export function setEmployeeStatus(actor, userId, status) {
  const user = userById(userId);
  if (!user) return { ok: false, error: 'Employee not found.' };
  if (user.id === actor.id && status !== 'active') return { ok: false, error: 'You cannot suspend your own account.' };
  user.status = status;
  logAudit(actor.id, 'employee.status', `${user.name} → ${status}`);
  save();
  return { ok: true };
}

export function saveSettings(actor, patch) {
  const before = db.settings.departments || [];
  db.settings = { ...db.settings, ...patch };
  if (patch.gps) db.settings.gps = { ...db.settings.gps, ...patch.gps };
  if (patch.qr) db.settings.qr = { ...db.settings.qr, ...patch.qr };
  if (patch.notifications) db.settings.notifications = { ...db.settings.notifications, ...patch.notifications };
  /* Keep the department table in step with the settings list. */
  if (Array.isArray(patch.departments)) {
    patch.departments.forEach((d) => ensureDepartment(d));
    before.filter((d) => !patch.departments.includes(d)).forEach(dropDepartmentIfUnused);
  }
  logAudit(actor.id, 'settings.update', 'Company settings updated');
  save();
  return { ok: true };
}

export function postAnnouncement(actor, { title, body }) {
  if (!title.trim()) return { ok: false, error: 'Add a title for the announcement.' };
  db.announcements.unshift({
    id: nid('p'), title: title.trim(), body: body.trim(), authorId: actor.id, date: todayISO(),
  });
  allUsers().filter((u) => u.status === 'active').forEach((u) => notify(u.id, {
    type: 'announcement', title: title.trim(), body: body.trim(), link: '/notifications',
  }));
  logAudit(actor.id, 'announcement.create', title.trim());
  save();
  return { ok: true };
}

export function saveMessage({ name, email, company, message }) {
  db.messages.unshift({ id: nid('m'), name, email, company, message, at: new Date().toISOString() });
  save();
  return { ok: true };
}

export function exportDatabase() {
  return JSON.stringify({
    ...db,
    meta: { ...db.meta, schema: SCHEMA_VERSION, exportedAt: new Date().toISOString() },
  }, null, 2);
}

export function replaceDatabase(obj) {
  db = migrate(obj);
  persist();
  emit();
}

/* --------------------------- Database administration --------------------- */
export function schemaVersion() { return SCHEMA_VERSION; }

export function databaseInfo() {
  return { ...describeDatabase(db), tables: databaseStats(db) };
}

export function databaseIssues() {
  return validateDatabase(db);
}

/* Repairs ids, defaults, departments and leave day counts, then reports what
   changed. Rows that point at missing people are reported by databaseIssues(),
   never deleted here. */
export function repairWorkspace(actor) {
  const result = repairSchema(db);
  db = result.db;
  db.settings.departments = (db.departments || []).map((d) => d.name);
  if (actor?.id) logAudit(actor.id, 'database.repair', result.fixes.length ? `Database repaired (${result.fixes.length} fix groups)` : 'Database checked — no repairs needed');
  save();
  return { ok: true, fixes: result.fixes, issues: validateDatabase(db) };
}

export function resetDemoData() {
  try { localStorage.removeItem(DB_KEY); } catch (e) { /* ignore */ }
  LEGACY_DB_KEYS.forEach((key) => { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } });
  dbDel(DB_KEY).catch(() => {});
  clearCollections().catch(() => {});
  if (convexEnabled()) { convexSet(null).catch(() => {}); }
}

/* Replace the demo workspace with an empty one owned by you. Everything demo
   related (19 sample people, 75 days of attendance, shifts, leave, messages and
   announcements) is discarded; only the admin account you create here remains. */
export async function startEmptyWorkspace(payload = {}) {
  const company = String(payload.company || '').trim() || 'My Company';
  const name = String(payload.name || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();
  const username = String(payload.username || '').trim();
  const password = String(payload.password || '');
  const confirm = String(payload.confirmPassword ?? password);

  if (name.length < 2) return { ok: false, error: 'Enter your full name.' };
  if (username.length < 3) return { ok: false, error: 'Username must be at least 3 characters.' };
  if (!/^[a-z0-9._-]+$/i.test(username)) return { ok: false, error: 'Username may only contain letters, numbers, dots, dashes and underscores.' };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: 'Enter a valid email address.' };
  if (password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  if (password !== confirm) return { ok: false, error: 'The two passwords do not match.' };

  const passwordHash = await hashPassword(password);
  const admin = {
    id: 'u1',
    employeeId: 'EMP-1001',
    name, username, email,
    phone: '',
    role: 'admin',
    department: 'General',
    title: 'Administrator',
    status: 'active',
    hireDate: todayISO(),
    hourlyRate: 0,
    breakMinutes: 0,
    breakPaid: false,
    passwordHash,
    leaveBalances: { annual: 21, sick: 10, personal: 5 },
    preferences: { emailNotifications: true, pushNotifications: true },
    managerId: null,
  };

  db = {
    ...emptyDatabase({ company, demo: false }),
    settings: { ...defaultSettings(company), breakMinutes: 0, departments: ['General'] },
    departments: [{
      id: 'd1',
      name: 'General',
      shiftStart: '09:00',
      shiftEnd: '18:00',
      breakMinutes: 0,
      breakPaid: false,
      overtimeEligible: true,
      managerId: admin.id,
      createdAt: new Date().toISOString(),
    }],
    users: [admin],
    audit: [{
      id: nid('g'),
      at: new Date().toISOString(),
      actorId: admin.id,
      action: 'workspace.start',
      detail: `Started a clean workspace for ${company}`,
    }],
  };

  persist();
  emit();
  return { ok: true, user: admin };
}

export function isDemoWorkspace() {
  return !!(db?.meta && db.meta.demo);
}

/* ------------------------------ Aggregations ----------------------------- */
export function departmentBreakdown(userIds, from, to) {
  const ids = new Set(userIds);
  const map = new Map();
  for (const rec of recordsInRange([...ids], from, to)) {
    const u = userById(rec.userId);
    if (!u) continue;
    const st = recordStats(rec, u, rec.date);
    const row = map.get(u.department) || { department: u.department, employees: 0, worked: 0, overtime: 0, late: 0, absent: 0, present: 0 };
    row.employees = allUsers().filter((x) => x.department === u.department && x.status === 'active').length;
    row.worked += st.worked;
    row.overtime += st.overtime;
    row.late += st.late > 0 ? 1 : 0;
    row.absent += st.status === 'absent' ? 1 : 0;
    row.present += st.status === 'present' || st.status === 'late' || st.status === 'working' ? 1 : 0;
    map.set(u.department, row);
  }
  return [...map.values()].sort((a, b) => b.worked - a.worked);
}

export function todaySnapshot(userIds) {
  const date = todayISO();
  const recs = recordsInRange(userIds, date, date);
  let present = 0; let late = 0; let absent = 0; let leave = 0; let working = 0;
  for (const rec of recs) {
    const st = recordStats(rec, userById(rec.userId), date);
    if (st.status === 'absent') absent += 1;
    else if (st.status === 'leave') leave += 1;
    else {
      present += 1;
      if (st.status === 'working') working += 1;
      if (st.late > 0) late += 1;
    }
  }
  const total = userIds.length;
  const unaccounted = Math.max(0, total - (present + leave + absent));
  return { present, late, absent, leave, working, total, unaccounted, date };
}

export function monthLabelOf(date = todayISO()) {
  const d = parseISO(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export { todayISO, addDays, addMonths, startOfWeek, startOfMonth, endOfMonth, isoDate, daysBetween, isWeekend, dayIdx, timeToMin };
