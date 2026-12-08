/* Storage guard: profile images share a budget, and a full quota is reported. */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const BASE = process.env.TC_URL || 'http://127.0.0.1:3000';
const launchOpts = { args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] };
if (process.env.TC_CHROME) launchOpts.executablePath = process.env.TC_CHROME;

const browser = await chromium.launch(launchOpts);
const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const out = {};
const KB = 1024;

await page.goto(`${BASE}/index.html#/login`, { waitUntil: 'networkidle' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('tc_theme', 'light'); });
await page.reload({ waitUntil: 'networkidle' });
await page.fill('#loginUser', 'admin');
await page.fill('#loginPass', 'admin123');
await page.click('#loginSubmit');
await page.waitForSelector('.page');

/* 1. Fill eight people's covers with ~200 KB each: 1.6 MB, over the 1.5 MB budget. */
await page.evaluate(() => {
  const db = JSON.parse(localStorage.getItem('tc_db_v5') || localStorage.getItem('tc_db_v4'));
  const pad = 'A'.repeat(200 * 1024);
  db.users.slice(0, 8).forEach((u) => {
    u.cover = { ...(u.cover || {}), type: 'preset', preset: u.cover?.preset || 'aurora', image: `data:image/jpeg;base64,${pad}`, motion: true };
  });
  db.meta.updatedAt = new Date(Date.now() + 2000).toISOString();
  localStorage.setItem('tc_db_v4', JSON.stringify(db));
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(600);

await page.goto(`${BASE}/index.html#/profile`, { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
const key = await page.evaluate(() => (localStorage.getItem('tc_db_v4') ? 'tc_db_v4' : 'tc_db_v5'));

out.usageLine = await page.locator('.profile-look .faint').last().textContent();
out.overBudgetPanel = await page.evaluate(async () => {
  const r = await fetch('index.html');
  return r.ok;
});

/* 2. Adding an avatar should be refused, with a message that names the budget. */
const bytes = readFileSync('artifacts/light-dashboard.png');
await page.setInputFiles('[data-change="profile.photoUpload"]', { name: 'me.png', mimeType: 'image/png', buffer: bytes });
await page.waitForTimeout(1500);
out.refused = await page.evaluate((k) => {
  const db = JSON.parse(localStorage.getItem(k));
  const me = db.users.find((u) => u.username === 'admin');
  return { avatar: me.avatar, savedAt: db.meta.revision };
}, key);
out.refusalToast = (await page.locator('.toast').last().textContent().catch(() => '')) || '';

/* 3. The database panel should flag the overflow. */
await page.goto(`${BASE}/index.html#/settings`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.click('[data-tab="data"]');
await page.waitForTimeout(600);
out.panelIssues = await page.locator('.db-issues li').allTextContents();

/* 4. Freeing one cover makes room again. */
await page.evaluate((k) => {
  const db = JSON.parse(localStorage.getItem(k));
  db.users[0].cover.image = '';
  db.meta.updatedAt = new Date(Date.now() + 4000).toISOString();
  localStorage.setItem(k, JSON.stringify(db));
}, key);
await page.goto(`${BASE}/index.html#/profile`, { waitUntil: 'networkidle' });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await page.setInputFiles('[data-change="profile.photoUpload"]', { name: 'me.png', mimeType: 'image/png', buffer: bytes });
await page.waitForTimeout(1600);
out.afterFreeing = await page.evaluate((k) => {
  const db = JSON.parse(localStorage.getItem(k));
  const me = db.users.find((u) => u.username === 'admin');
  return { hasAvatar: !!me.avatar, kb: Math.round((me.avatar || '').length / 1024) };
}, key);

/* 5. Last resort: if the browser quota really is exhausted, say so once. */
out.quota = await page.evaluate(() => {
  /* Fill localStorage to its limit, then free the app's own key and use that
     space again, so the next save of the workspace cannot fit. */
  const fill = (from) => {
    let i = from;
    for (; i < from + 40; i += 1) {
      try { localStorage.setItem(`tc_junk_${i}`, 'x'.repeat(400000)); } catch (e) { return i; }
    }
    return i;
  };
  const first = fill(0);
  localStorage.removeItem('tc_db_v4');
  const second = fill(first);
  return { junkKeys: second };
});
await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
const pref = page.locator('input[data-change="profile.pref"]').first();
await pref.setChecked(!(await pref.isChecked()));
await page.waitForTimeout(1400);
out.quotaToasts = (await page.locator('.toast').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());

/* The workspace must still be readable after the failed mirror write. */
await page.evaluate(() => {
  Object.keys(localStorage).filter((k) => k.startsWith('tc_junk_')).forEach((k) => localStorage.removeItem(k));
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(900);
out.afterQuota = await page.evaluate(async (k) => {
  const db = JSON.parse(localStorage.getItem(k) || '{}');
  const people = db.users?.length || 0;
  const admin = db.users?.find((u) => u.username === 'admin');
  return { people, adminHasAvatar: !!admin?.avatar, mirrored: !!localStorage.getItem(k) };
}, key);

out.errors = errors;
console.log(JSON.stringify(out, null, 2));
await browser.close();
