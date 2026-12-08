/* ===========================================================================
   Timecard — database schema
   The single source of truth for the stored workspace: every table it holds,
   what a row needs, how old databases are upgraded, and how integrity is
   checked and repaired. Nothing here imports the app, so it stays testable.

   Storage: the same object is mirrored to localStorage, IndexedDB (one object
   store per table) and Convex. Bump SCHEMA_VERSION whenever a migration is
   needed — migrateDatabase() upgrades anything older in place.
   =========================================================================== */

export const SCHEMA_VERSION = 5;

/* Storage keys. Older keys stay readable so an existing install upgrades
   instead of losing its workspace. */
export const DB_KEY = 'tc_db_v4';
export const LEGACY_DB_KEYS = ['tc_db_v3', 'tc_db_v2'];
export const SESSION_KEY = 'tc_session_v4';
export const LEGACY_SESSION_KEYS = ['tc_session_v3'];

/* Departments are records, not bare strings, so shift rules belong to the
   database rather than to a hardcoded map. */
export const DEFAULT_DEPT_SHIFTS = {
  Engineering: { start: '09:00', end: '18:00' },
  Sales: { start: '08:30', end: '17:30' },
  Operations: { start: '07:00', end: '16:00' },
  Finance: { start: '09:00', end: '18:00' },
  Support: { start: '10:00', end: '19:00' },
  People: { start: '09:00', end: '17:30' },
};

export const ROLES = ['employee', 'manager', 'hr', 'admin'];
export const USER_STATUSES = ['active', 'suspended', 'invited'];
export const LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];

/* Profile media. A cover is either a preset (animated in CSS, so it costs a few
   bytes) or a photo the person uploaded (a compressed data URL), and motion can
   be switched off without losing the choice. */
export const COVER_PRESETS = [
  { id: 'aurora', label: 'Aurora', hint: 'Slow colour bloom' },
  { id: 'mesh', label: 'Mesh drift', hint: 'Shifting gradient field' },
  { id: 'orbits', label: 'Orbits', hint: 'Drifting light spheres' },
  { id: 'waves', label: 'Waves', hint: 'Rolling signal bands' },
  { id: 'grid', label: 'Signal grid', hint: 'Pulsing data grid' },
  { id: 'plain', label: 'Plain', hint: 'Still gradient' },
];
export const COVER_PRESET_IDS = COVER_PRESETS.map((p) => p.id);
export const DEFAULT_COVER = () => ({ type: 'preset', preset: 'aurora', image: '', motion: true });
export const isImageDataUrl = (value) => typeof value === 'string' && /^data:image\/(png|jpe?g|webp|gif|avif);base64,/i.test(value);
/* A looping clip standing in for a live photo (a phone Live Photo exported as
   motion, or any short clip). Browsers cannot read HEIC, so the app plays the
   video next to it instead of pretending to decode Apple's format. */
export const isVideoDataUrl = (value) => typeof value === 'string' && /^data:video\/(mp4|webm|quicktime|ogg);base64,/i.test(value);
/* Profile media: still images, animated GIFs and short looping clips. */
export const isMediaDataUrl = (value) => isImageDataUrl(value) || isVideoDataUrl(value);
/* Media lives inside the workspace, which the browser stores in localStorage
   (~5 MB per origin). Three caps keep it from ever filling that up: 250 KB per
   still image, 700 KB per animated file (GIF or clip — they cannot be
   recompressed without losing the motion), and 2.5 MB for all of it together. */
export const MEDIA_LIMIT = 250 * 1024;
export const MEDIA_ANIM_LIMIT = 700 * 1024;
export const MEDIA_BUDGET = 2.5 * 1024 * 1024;

/* Bytes of storage used by every profile photo and cover in the workspace. */
export function mediaUsage(db) {
  let bytes = 0;
  let people = 0;
  (db?.users || []).forEach((u) => {
    const own = (u.avatar?.length || 0) + (u.cover?.image?.length || 0);
    if (own) { bytes += own; people += 1; }
  });
  return { bytes, people, budget: MEDIA_BUDGET };
}

/* ------------------------------- Tables ---------------------------------- */
/* refs: field → table. Checked by validateDatabase(); a missing reference is
   reported as an orphan instead of being deleted. */
export const TABLES = [
  {
    name: 'departments', label: 'Departments', idPrefix: 'd',
    required: ['id', 'name'],
    refs: { managerId: 'users' },
    describe: 'Teams with their own shift window, break rules and pay defaults.',
  },
  {
    name: 'users', label: 'People & accounts', idPrefix: 'u',
    required: ['id', 'name', 'username', 'email', 'role', 'status'],
    refs: { managerId: 'users' },
    describe: 'Everyone who signs in: employees, managers, HR and admins.',
  },
  {
    name: 'attendance', label: 'Attendance', idPrefix: 'a',
    required: ['id', 'userId', 'date', 'type'],
    refs: { userId: 'users' },
    describe: 'One row per person per day: clock-in, clock-out, breaks, source.',
  },
  {
    name: 'shifts', label: 'Roster & shifts', idPrefix: 's',
    required: ['id', 'userId', 'date', 'start', 'end'],
    refs: { userId: 'users' },
    describe: 'Scheduled work, including self-added shifts and swaps.',
  },
  {
    name: 'leave', label: 'Leave requests', idPrefix: 'l',
    required: ['id', 'userId', 'type', 'startDate', 'endDate', 'status'],
    refs: { userId: 'users', decidedBy: 'users' },
    describe: 'Requests, decisions, balances and fit-to-work clearances.',
  },
  {
    name: 'corrections', label: 'Attendance corrections', idPrefix: 'c',
    required: ['id', 'userId', 'date', 'status'],
    refs: { userId: 'users', decidedBy: 'users' },
    describe: 'Missed or wrong punches waiting for a manager decision.',
  },
  {
    name: 'swaps', label: 'Shift swaps', idPrefix: 'w',
    required: ['id', 'requesterId', 'targetId', 'date', 'status'],
    refs: { requesterId: 'users', targetId: 'users' },
    describe: 'Shift swap offers between two people.',
  },
  {
    name: 'notifications', label: 'Notifications', idPrefix: 'n',
    required: ['id', 'userId', 'title'],
    refs: { userId: 'users' },
    describe: 'In-app alerts per person, read or unread.',
  },
  {
    name: 'announcements', label: 'Announcements', idPrefix: 'p',
    required: ['id', 'title', 'body'],
    refs: { authorId: 'users' },
    describe: 'Company posts shown on every dashboard.',
  },
  {
    name: 'messages', label: 'Contact messages', idPrefix: 'm',
    required: ['id', 'name', 'email', 'message'],
    refs: {},
    describe: 'Enquiries from the public contact form.',
  },
  {
    name: 'audit', label: 'Audit log', idPrefix: 'g',
    required: ['id', 'at', 'action'],
    refs: { actorId: 'users' },
    describe: 'Who changed what, for every sensitive action.',
  },
  {
    name: 'verifications', label: 'Verification codes', idPrefix: 'v',
    required: ['id', 'email', 'code', 'expiresAt'],
    refs: { userId: 'users' },
    describe: 'Pending sign-up and password-reset codes.',
  },
];

export const TABLE_NAMES = TABLES.map((t) => t.name);
export const tableFor = (name) => TABLES.find((t) => t.name === name) || null;

/* ----------------------------- Settings shape ---------------------------- */
export function defaultSettings(company = 'My Company') {
  return {
    company,
    workStart: '09:00',
    workEnd: '18:00',
    standardHours: 8,
    graceMinutes: 10,
    breakMinutes: 60,
    overtimeEnabled: true,
    weekStartsMonday: true,
    gps: { enabled: false, radiusMeters: 250, lat: null, lng: null, label: '' },
    qr: { enabled: false, token: '' },
    emailjs: { serviceId: '', templateId: '', publicKey: '' },
    ai: { enabled: false, assistantName: 'Timecard AI' },
    notifications: { reminders: true, dailyDigest: true, anomalyAlerts: true },
    departments: [],
  };
}

export function emptyDatabase({ company = 'My Company', demo = false } = {}) {
  const now = new Date().toISOString();
  return {
    meta: {
      schema: SCHEMA_VERSION,
      demo,
      company,
      createdAt: now,
      updatedAt: now,
      revision: 0,
    },
    settings: defaultSettings(company),
    departments: [],
    users: [],
    attendance: [],
    shifts: [],
    leave: [],
    corrections: [],
    swaps: [],
    notifications: [],
    announcements: [],
    messages: [],
    audit: [],
    verifications: [],
  };
}

/* ------------------------------ Migrations ------------------------------- */
function toDateOnly(value) {
  if (!value) return '';
  const s = String(value);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function daySpan(start, end) {
  const a = new Date(`${toDateOnly(start)}T00:00:00`);
  const b = new Date(`${toDateOnly(end)}T00:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 1;
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

/* Upgrades in place and always returns a complete, usable database. Safe to
   call on seed data, an old export or a hand-edited backup. */
export function migrateDatabase(raw, { company = 'My Company', demo = false } = {}) {
  const base = emptyDatabase({ company, demo });
  const src = raw && typeof raw === 'object' ? raw : {};
  const settings = { ...base.settings, ...(src.settings || {}) };
  settings.gps = { ...base.settings.gps, ...(src.settings?.gps || {}) };
  settings.qr = { ...base.settings.qr, ...(src.settings?.qr || {}) };
  settings.emailjs = { ...base.settings.emailjs, ...(src.settings?.emailjs || {}) };
  settings.ai = { ...base.settings.ai, ...(src.settings?.ai || {}) };
  settings.notifications = { ...base.settings.notifications, ...(src.settings?.notifications || {}) };
  settings.departments = Array.isArray(settings.departments) ? settings.departments.filter(Boolean) : [];
  const meta = {
    ...base.meta,
    ...(src.meta || {}),
    schema: SCHEMA_VERSION,
    company: settings.company || base.meta.company,
    demo: typeof src.meta?.demo === 'boolean' ? src.meta.demo : demo,
    createdAt: src.meta?.createdAt || base.meta.createdAt,
    updatedAt: src.meta?.updatedAt || base.meta.updatedAt,
    revision: Number(src.meta?.revision) || 0,
  };

  const db = { ...base, meta, settings };
  for (const table of TABLES) {
    db[table.name] = Array.isArray(src[table.name]) ? src[table.name].filter((row) => row && typeof row === 'object') : [];
  }

  /* v2/v3 → v4: give every person the work fields added later, and make every
     department they use a real record. */
  db.users.forEach((u) => {
    u.role = ROLES.includes(u.role) ? u.role : 'employee';
    u.status = USER_STATUSES.includes(u.status) ? u.status : 'active';
    u.leaveBalances ||= { annual: 21, sick: 10, personal: 5 };
    u.preferences ||= { emailNotifications: true, pushNotifications: true };
    u.employmentType ||= 'Full-time';
    u.workArrangement ||= 'On-site';
    u.shiftStart ||= settings.workStart;
    u.shiftEnd ||= settings.workEnd;
    u.weeklyHours ??= 40;
    if (u.hourlyRate === undefined) u.hourlyRate = 0;
    u.hireDate ||= new Date().toISOString().slice(0, 10);
    u.department ||= settings.departments[0] || 'General';
    u.managerId ??= null;
    if (u.breakMinutes === undefined) u.breakMinutes = settings.breakMinutes || 0;
    if (u.breakPaid === undefined) u.breakPaid = false;
    if (u.overtimeEligible === undefined) u.overtimeEligible = true;
    /* v4 → v5: profile photo and cover. Anything unusable is dropped, not kept. */
    u.avatar = isMediaDataUrl(u.avatar) ? u.avatar : '';
    const cover = u.cover && typeof u.cover === 'object' ? u.cover : {};
    const image = isMediaDataUrl(cover.image) ? cover.image : '';
    u.cover = {
      type: cover.type === 'image' && image ? 'image' : 'preset',
      preset: COVER_PRESET_IDS.includes(cover.preset) ? cover.preset : 'aurora',
      image,
      motion: cover.motion !== false,
    };
  });

  /* Departments come from three places: existing records, the settings list
     and every department somebody actually belongs to. */
  const byName = new Map();
  db.departments.forEach((d) => { if (d && d.name) byName.set(String(d.name).trim().toLowerCase(), d); });
  const addDept = (name) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (byName.has(key)) return;
    const tpl = DEFAULT_DEPT_SHIFTS[clean];
    const dept = {
      id: `d${byName.size + 1}`,
      name: clean,
      shiftStart: tpl?.start || settings.workStart,
      shiftEnd: tpl?.end || settings.workEnd,
      breakMinutes: settings.breakMinutes || 0,
      breakPaid: false,
      overtimeEligible: settings.overtimeEnabled !== false,
      managerId: null,
      createdAt: new Date().toISOString(),
    };
    byName.set(key, dept);
    db.departments.push(dept);
  };
  settings.departments.forEach(addDept);
  db.users.forEach((u) => addDept(u.department));
  settings.departments = db.departments.map((d) => d.name);
  db.departments.forEach((d) => {
    d.shiftStart ||= settings.workStart;
    d.shiftEnd ||= settings.workEnd;
    if (d.breakMinutes === undefined) d.breakMinutes = settings.breakMinutes || 0;
    d.breakPaid = !!d.breakPaid;
    d.overtimeEligible = d.overtimeEligible !== false;
    d.managerId ??= null;
  });

  db.attendance.forEach((r) => {
    r.type ||= r.in ? 'work' : 'absent';
    r.breaks = Array.isArray(r.breaks) ? r.breaks.filter((b) => b && b.start) : [];
    if (r.in === undefined) r.in = null;
    if (r.out === undefined) r.out = null;
    if (r.in) r.in = r.in.slice(0, 5);
    if (r.out) r.out = r.out.slice(0, 5);
  });
  db.shifts.forEach((s) => { s.start ||= settings.workStart; s.end ||= settings.workEnd; s.note ||= ''; });
  db.leave.forEach((l) => {
    l.startDate = toDateOnly(l.startDate || l.from);
    l.endDate = toDateOnly(l.endDate || l.to || l.startDate);
    l.days = Number(l.days) || daySpan(l.startDate, l.endDate);
    l.status = LEAVE_STATUSES.includes(l.status) ? l.status : 'pending';
    l.reason ||= '';
    l.createdAt ||= new Date().toISOString();
  });
  db.corrections.forEach((c) => { c.status ||= 'pending'; c.createdAt ||= new Date().toISOString(); });
  db.swaps.forEach((s) => { s.status ||= 'pending'; s.createdAt ||= new Date().toISOString(); });
  db.notifications.forEach((n) => {
    n.read = !!n.read;
    n.createdAt ||= new Date().toISOString();
    n.link ||= '';
  });
  db.announcements.forEach((a) => { a.date = toDateOnly(a.date) || new Date().toISOString().slice(0, 10); });
  db.messages.forEach((m) => { m.at ||= new Date().toISOString(); });
  db.audit.forEach((a) => { a.at ||= new Date().toISOString(); });
  /* Expired codes are dead weight — keep the table clean on every load. */
  const now = Date.now();
  db.verifications = db.verifications.filter((v) => !v.used && Number(v.expiresAt) > now - 60 * 60 * 1000);

  return db;
}

/* ------------------------------- Integrity ------------------------------- */
const fieldValue = (row, path) => path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), row);

export function validateDatabase(db) {
  const issues = [];
  if (!db || typeof db !== 'object') {
    return [{ level: 'error', table: 'database', message: 'The workspace is empty or unreadable.', count: 1 }];
  }
  const ids = {};
  for (const table of TABLES) {
    const rows = Array.isArray(db[table.name]) ? db[table.name] : [];
    ids[table.name] = new Set(rows.map((r) => r?.id).filter(Boolean));
  }

  for (const table of TABLES) {
    const rows = Array.isArray(db[table.name]) ? db[table.name] : [];

    const missingIds = rows.filter((r) => !r?.id).length;
    if (missingIds) issues.push({ level: 'error', table: table.name, message: `${missingIds} row(s) have no id`, count: missingIds });

    for (const field of table.required) {
      if (field === 'id') continue;
      const bad = rows.filter((r) => {
        const v = fieldValue(r, field);
        return v === undefined || v === null || v === '';
      }).length;
      if (bad) issues.push({ level: 'error', table: table.name, message: `${bad} row(s) missing "${field}"`, count: bad });
    }

    const seen = new Set();
    let dupes = 0;
    rows.forEach((r) => {
      if (!r?.id) return;
      if (seen.has(r.id)) dupes += 1;
      seen.add(r.id);
    });
    if (dupes) issues.push({ level: 'error', table: table.name, message: `${dupes} duplicate id(s)`, count: dupes });

    for (const [field, target] of Object.entries(table.refs || {})) {
      const targetIds = ids[target] || (target === 'users' ? ids.users : null);
      if (!targetIds) continue;
      const broken = rows.filter((r) => r?.[field] && !targetIds.has(r[field])).length;
      if (broken) issues.push({ level: 'warn', table: table.name, message: `${broken} row(s) point at a missing ${target.slice(0, -1)}`, count: broken });
    }
  }

  const deptNames = new Set((db.departments || []).map((d) => String(d.name || '').toLowerCase()));
  const peopleWithoutDept = (db.users || []).filter((u) => u.department && !deptNames.has(String(u.department).toLowerCase())).length;
  if (peopleWithoutDept) issues.push({ level: 'error', table: 'users', message: `${peopleWithoutDept} person(s) belong to a department with no record`, count: peopleWithoutDept });

  const doublePunch = countDuplicatePunches(db);
  if (doublePunch) issues.push({ level: 'warn', table: 'attendance', message: `${doublePunch} duplicate day(s) for the same person`, count: doublePunch });

  /* Profile media: an unreadable image or an unknown preset is a broken cover. */
  const badAvatar = (db.users || []).filter((u) => u.avatar && !isImageDataUrl(u.avatar)).length;
  if (badAvatar) issues.push({ level: 'error', table: 'users', message: `${badAvatar} profile photo(s) are not readable images`, count: badAvatar });
  const badCover = (db.users || []).filter((u) => u.cover && (!COVER_PRESET_IDS.includes(u.cover.preset) || (u.cover.image && !isImageDataUrl(u.cover.image)))).length;
  if (badCover) issues.push({ level: 'warn', table: 'users', message: `${badCover} cover(s) use an unknown preset or image`, count: badCover });
  const mediaCap = (v) => (/^data:(video\/|image\/gif)/i.test(v || '') ? MEDIA_ANIM_LIMIT : MEDIA_LIMIT);
  const heavyMedia = (db.users || []).filter((u) => (u.avatar?.length || 0) > mediaCap(u.avatar) || (u.cover?.image?.length || 0) > mediaCap(u.cover?.image)).length;
  if (heavyMedia) issues.push({ level: 'warn', table: 'users', message: `${heavyMedia} profile file(s) are larger than their limit`, count: heavyMedia });
  const media = mediaUsage(db);
  if (media.bytes > MEDIA_BUDGET) {
    issues.push({ level: 'warn', table: 'users', message: `profile images use ${Math.round(media.bytes / 1024)} KB of the ${Math.round(MEDIA_BUDGET / 1024)} KB budget`, count: 1 });
  }

  return issues;
}

function countDuplicatePunches(db) {
  const seen = new Set();
  let dupes = 0;
  for (const r of db.attendance || []) {
    const key = `${r.userId}|${r.date}`;
    if (seen.has(key)) dupes += 1;
    else seen.add(key);
  }
  return dupes;
}

/* Fixes everything that can be fixed without destroying history: fills ids and
   required fields, creates missing department records, recomputes leave days.
   Orphaned rows are reported, never silently deleted. */
export function repairDatabase(db) {
  const fixes = [];
  if (!db || typeof db !== 'object') return { db: emptyDatabase(), fixes: [{ table: 'database', action: 'rebuilt an empty workspace', count: 1 }] };

  TABLES.forEach((table) => {
    if (!Array.isArray(db[table.name])) {
      db[table.name] = [];
      fixes.push({ table: table.name, action: 'created the missing table', count: 0 });
    }
  });

  const seenIds = {};
  for (const table of TABLES) {
    seenIds[table.name] = new Set();
    let filledIds = 0;
    let renamed = 0;
    db[table.name] = db[table.name].filter((row) => row && typeof row === 'object').map((row) => {
      if (!row.id) {
        let n = 1;
        let candidate = `${table.idPrefix}${n}`;
        while (seenIds[table.name].has(candidate)) candidate = `${table.idPrefix}${++n}`;
        row.id = candidate;
        filledIds += 1;
      }
      if (seenIds[table.name].has(row.id)) {
        let n = 1;
        let candidate = `${row.id}-${n}`;
        while (seenIds[table.name].has(candidate)) candidate = `${row.id}-${++n}`;
        row.id = candidate;
        renamed += 1;
      }
      seenIds[table.name].add(row.id);
      return row;
    });
    if (filledIds) fixes.push({ table: table.name, action: 'generated missing ids', count: filledIds });
    if (renamed) fixes.push({ table: table.name, action: 'renamed duplicate ids', count: renamed });
  }

  const beforeDepts = (db.departments || []).length;
  db.settings ||= defaultSettings();
  db.settings.departments = Array.isArray(db.settings.departments) ? db.settings.departments : [];
  const names = new Set(db.departments.map((d) => String(d.name || '').toLowerCase()));
  for (const u of db.users) {
    const name = String(u.department || db.settings.departments[0] || 'General').trim();
    if (!names.has(name.toLowerCase())) {
      db.departments.push({
        id: `d${db.departments.length + 1}`,
        name,
        shiftStart: DEFAULT_DEPT_SHIFTS[name]?.start || db.settings.workStart || '09:00',
        shiftEnd: DEFAULT_DEPT_SHIFTS[name]?.end || db.settings.workEnd || '18:00',
        breakMinutes: db.settings.breakMinutes || 0,
        breakPaid: false,
        overtimeEligible: db.settings.overtimeEnabled !== false,
        managerId: null,
        createdAt: new Date().toISOString(),
      });
      names.add(name.toLowerCase());
      u.department = name;
    }
  }
  const addedDepts = db.departments.length - beforeDepts;
  if (addedDepts) fixes.push({ table: 'departments', action: 'created records for missing departments', count: addedDepts });

  let redated = 0;
  db.leave.forEach((l) => {
    const days = daySpan(l.startDate, l.endDate);
    if (l.days !== days) { l.days = days; redated += 1; }
  });
  if (redated) fixes.push({ table: 'leave', action: 'recalculated leave days', count: redated });

  let filledUsers = 0;
  db.users.forEach((u) => {
    const snapshot = JSON.stringify(u);
    u.role = ROLES.includes(u.role) ? u.role : 'employee';
    u.status = USER_STATUSES.includes(u.status) ? u.status : 'active';
    u.leaveBalances ||= { annual: 21, sick: 10, personal: 5 };
    u.preferences ||= { emailNotifications: true, pushNotifications: true };
    u.employmentType ||= 'Full-time';
    u.workArrangement ||= 'On-site';
    u.shiftStart ||= db.settings.workStart;
    u.shiftEnd ||= db.settings.workEnd;
    u.weeklyHours ??= 40;
    u.hourlyRate ??= 0;
    if (u.breakMinutes === undefined) u.breakMinutes = db.settings.breakMinutes || 0;
    if (u.breakPaid === undefined) u.breakPaid = false;
    if (u.overtimeEligible === undefined) u.overtimeEligible = true;
    if (u.avatar && !isMediaDataUrl(u.avatar)) u.avatar = '';
    if (!u.cover || typeof u.cover !== 'object') u.cover = DEFAULT_COVER();
    if (!COVER_PRESET_IDS.includes(u.cover.preset)) u.cover.preset = 'aurora';
    if (u.cover.image && !isMediaDataUrl(u.cover.image)) u.cover.image = '';
    u.cover.type = u.cover.type === 'image' && u.cover.image ? 'image' : 'preset';
    u.cover.motion = u.cover.motion !== false;
    if (JSON.stringify(u) !== snapshot) filledUsers += 1;
  });
  if (filledUsers) fixes.push({ table: 'users', action: 'filled missing account fields', count: filledUsers });

  const now = Date.now();
  const beforeCodes = db.verifications.length;
  db.verifications = db.verifications.filter((v) => !v.used && Number(v.expiresAt) > now - 60 * 60 * 1000);
  const droppedCodes = beforeCodes - db.verifications.length;
  if (droppedCodes) fixes.push({ table: 'verifications', action: 'removed used and expired codes', count: droppedCodes });

  db.settings.departments = db.departments.map((d) => d.name);
  db.meta ||= {};
  db.meta.schema = SCHEMA_VERSION;
  db.meta.updatedAt = new Date().toISOString();
  db.meta.revision = (Number(db.meta.revision) || 0) + 1;

  return { db, fixes };
}

/* -------------------------------- Reporting ------------------------------ */
export function databaseStats(db) {
  return TABLES.map((t) => ({
    name: t.name,
    label: t.label,
    describe: t.describe,
    count: Array.isArray(db?.[t.name]) ? db[t.name].length : 0,
  }));
}

export function describeDatabase(db) {
  const stats = databaseStats(db);
  const rows = stats.reduce((sum, s) => sum + s.count, 0);
  return {
    schema: Number(db?.meta?.schema) || 0,
    expected: SCHEMA_VERSION,
    rows,
    tables: stats.filter((s) => s.count > 0),
    empty: stats.filter((s) => s.count === 0),
    updatedAt: db?.meta?.updatedAt || null,
    revision: Number(db?.meta?.revision) || 0,
    demo: !!db?.meta?.demo,
    company: db?.settings?.company || '',
  };
}
