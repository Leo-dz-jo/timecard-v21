/* Database check: legacy migration, tables, integrity panel, repair, stores. */
import { chromium } from 'playwright';

const BASE = process.env.TC_URL || 'http://127.0.0.1:3000';
const launchOpts = { args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] };
if (process.env.TC_CHROME) launchOpts.executablePath = process.env.TC_CHROME;

const browser = await chromium.launch(launchOpts);
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const out = {};

await page.goto(`${BASE}/index.html#/login`, { waitUntil: 'networkidle' });

/* 1. Plant a v3-shaped workspace (no departments table, no work fields) with a
   broken row, then load the app and confirm it upgrades. */
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('tc_theme', 'light');
  const legacy = {
    meta: { version: 3, demo: false, company: 'Legacy Co', createdAt: '2026-01-01T00:00:00.000Z' },
    settings: { company: 'Legacy Co', workStart: '08:00', workEnd: '17:00', breakMinutes: 30, departments: ['Warehouse', 'Front desk'] },
    users: [
      { id: 'u1', name: 'Old Admin', username: 'oldadmin', email: 'old@example.com', role: 'admin', status: 'active', department: 'Warehouse', passwordHash: 'x', leaveBalances: { annual: 21, sick: 10, personal: 5 } },
      { id: 'u2', name: 'Orphan Row', username: 'orphan', email: 'orphan@example.com', role: 'employee', status: 'active', department: 'Front desk', passwordHash: 'x' },
    ],
    attendance: [
      { id: 'a1', userId: 'u1', date: '2026-01-05', type: 'work', in: '08:00', out: '17:00' },
      { id: 'a2', userId: 'ghost', date: '2026-01-06', type: 'work', in: '08:00', out: '17:00' },
    ],
    leave: [{ id: 'l1', userId: 'u2', type: 'annual', startDate: '2026-02-02', endDate: '2026-02-04', status: 'approved' }],
    shifts: [], notifications: [], announcements: [], messages: [], audit: [], verifications: [],
  };
  localStorage.setItem('tc_db_v3', JSON.stringify(legacy));
});

/* Wipe IndexedDB too, so the only stored workspace is the legacy one. */
await page.evaluate(async () => {
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase('timecard_db');
    req.onsuccess = resolve;
    req.onerror = resolve;
    req.onblocked = resolve;
    setTimeout(resolve, 1500);
  });
});

/* Load once so the app migrates the legacy workspace… */
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(500);

/* …then sign in with a session for the migrated admin (the legacy hash is fake). */
await page.evaluate(() => {
  const db = JSON.parse(localStorage.getItem('tc_db_v4'));
  localStorage.setItem('tc_session_v4', JSON.stringify({ userId: db.users[0].id, at: Date.now() }));
});
await page.goto(`${BASE}/index.html#/settings`, { waitUntil: 'networkidle' });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('[data-tab="data"]', { timeout: 15000 });
await page.click('[data-tab="data"]');
await page.waitForTimeout(700);

out.upgrade = await page.evaluate(() => {
  const raw = localStorage.getItem('tc_db_v4');
  if (!raw) return { migrated: false };
  const db = JSON.parse(raw);
  return {
    migrated: true,
    schema: db.meta.schema,
    legacyKeyRemoved: !localStorage.getItem('tc_db_v4') ? true : undefined,
    departments: db.departments.map((d) => ({ name: d.name, shift: `${d.shiftStart}-${d.shiftEnd}` })),
    deptSettings: db.settings.departments,
    workFields: {
      employmentType: db.users[1].employmentType,
      weeklyHours: db.users[1].weeklyHours,
      shiftStart: db.users[1].shiftStart,
      overtimeEligible: db.users[1].overtimeEligible,
    },
    leaveDays: db.leave[0].days,
    attendanceBreaks: Array.isArray(db.attendance[0].breaks),
    tables: Object.keys(db).filter((k) => Array.isArray(db[k])).length,
  };
});

/* 2. The admin panel reports the orphan row, then repair fixes what it can. */
out.panel = {
  heading: (await page.locator('.db-head h2').textContent().catch(() => '')) || '',
  tables: await page.locator('.db-table').count(),
  issues: await page.locator('.db-issues li').count(),
  healthy: await page.locator('.db-ok').count(),
};
await page.locator('.db-panel').scrollIntoViewIfNeeded();
await page.screenshot({ path: 'artifacts/database-panel.png' });

await page.click('[data-action="data.repair"]');
await page.waitForTimeout(800);
out.afterRepair = await page.evaluate(() => {
  const db = JSON.parse(localStorage.getItem('tc_db_v4'));
  return {
    departments: db.departments.map((d) => d.name),
    auditRows: db.audit.length,
    lastAction: db.audit[db.audit.length - 1]?.action,
    orphanStillReported: db.attendance.some((a) => a.userId === 'ghost'),
  };
});
out.issuesAfterRepair = await page.locator('.db-issues li').count();

/* 3. IndexedDB really holds one store per table. */
out.stores = await page.evaluate(async () => {
  const names = await new Promise((resolve) => {
    const req = indexedDB.open('timecard_db');
    req.onsuccess = (e) => resolve([...e.target.result.objectStoreNames]);
    req.onerror = () => resolve([]);
  });
  const users = await new Promise((resolve) => {
    const req = indexedDB.open('timecard_db');
    req.onsuccess = (e) => {
      const db = e.target.result;
      const r = db.transaction('users', 'readonly').objectStore('users').getAll();
      r.onsuccess = () => resolve(r.result.length);
      r.onerror = () => resolve(-1);
    };
    req.onerror = () => resolve(-1);
  });
  return { names: names.sort(), usersInStore: users };
});

out.errors = errors;
console.log(JSON.stringify(out, null, 2));
await browser.close();
