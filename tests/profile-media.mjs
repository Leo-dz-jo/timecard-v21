/* Profile photo + live cover: upload, preset switch, motion toggle, persistence. */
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

await page.goto(`${BASE}/index.html#/login`, { waitUntil: 'networkidle' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('tc_theme', 'light'); });
await page.reload({ waitUntil: 'networkidle' });
await page.fill('#loginUser', 'employee');
await page.fill('#loginPass', 'employee123');
await page.click('#loginSubmit');
await page.waitForSelector('.page');

await page.goto(`${BASE}/index.html#/profile`, { waitUntil: 'networkidle' });
await page.waitForTimeout(700);

out.before = await page.evaluate(() => {
  const db = JSON.parse(localStorage.getItem('tc_db_v4'));
  const me = db.users.find((u) => u.username === 'employee');
  return { schema: db.meta.schema, avatar: me.avatar, cover: me.cover, bannerPreset: document.querySelector('.profile-banner .cover-media')?.dataset.preset };
});
out.presets = await page.locator('.cover-choice').count();
out.bannerHeight = await page.locator('.profile-banner').evaluate((el) => Math.round(el.getBoundingClientRect().height));

/* 1. Upload a profile photo (real image bytes). */
const bytes = readFileSync('artifacts/light-dashboard.png');
await page.setInputFiles('[data-change="profile.photoUpload"]', { name: 'me.png', mimeType: 'image/png', buffer: bytes });
await page.waitForTimeout(1600);
out.afterAvatar = await page.evaluate(() => {
  const db = JSON.parse(localStorage.getItem('tc_db_v4'));
  const me = db.users.find((u) => u.username === 'employee');
  return {
    isJpeg: me.avatar.slice(0, 22),
    kb: Math.round(me.avatar.length / 1024),
    bannerImg: !!document.querySelector('.pb-avatar .avatar.has-photo img'),
    topbarImg: !!document.querySelector('.profile-btn .avatar.has-photo img'),
  };
});

/* 2. Pick the wave preset, then turn motion off. */
await page.click('[data-preset="waves"]');
await page.waitForTimeout(900);
out.afterPreset = await page.evaluate(() => ({
  preset: JSON.parse(localStorage.getItem('tc_db_v4')).users.find((u) => u.username === 'employee').cover.preset,
  attr: document.querySelector('.profile-banner .cover-media')?.dataset.preset,
  active: document.querySelectorAll('.cover-choice.is-active').length,
}));

await page.uncheck('[data-change="profile.coverMotion"]');
await page.waitForTimeout(800);
out.motionOff = await page.evaluate(() => {
  const el = document.querySelector('.profile-banner .cover-media');
  const layer = el.querySelector('.cv-layer');
  return { attr: el.dataset.motion, animation: getComputedStyle(layer).animationName, stored: JSON.parse(localStorage.getItem('tc_db_v4')).users.find((u) => u.username === 'employee').cover.motion };
});

/* 3. Upload a cover photo, then delete it again. */
await page.setInputFiles('[data-change="profile.coverUpload"]', { name: 'cover.png', mimeType: 'image/png', buffer: bytes });
await page.waitForTimeout(1600);
out.afterCoverPhoto = await page.evaluate(() => {
  const el = document.querySelector('.profile-banner .cover-media');
  const me = JSON.parse(localStorage.getItem('tc_db_v4')).users.find((u) => u.username === 'employee');
  return { type: me.cover.type, kb: Math.round((me.cover.image || '').length / 1024), hasImageStyle: /background-image/.test(el.getAttribute('style') || '') };
});
await page.locator('.profile-banner').screenshot({ path: 'artifacts/profile-cover-photo.png' });

await page.click('[data-action="profile.coverRemovePhoto"]');
await page.waitForTimeout(900);
out.afterCoverRemove = await page.evaluate(() => {
  const me = JSON.parse(localStorage.getItem('tc_db_v4')).users.find((u) => u.username === 'employee');
  return { type: me.cover.type, image: me.cover.image, preset: document.querySelector('.profile-banner .cover-media')?.dataset.preset };
});

/* 4. Remove the profile photo, then set one again for the screenshot. */
await page.click('[data-action="profile.photoRemove"]');
await page.waitForTimeout(800);
out.afterAvatarRemove = await page.evaluate(() => {
  const me = JSON.parse(localStorage.getItem('tc_db_v4')).users.find((u) => u.username === 'employee');
  return { avatar: me.avatar, initialsShown: document.querySelector('.pb-avatar .avatar')?.textContent.trim() };
});

/* 5. Reload: everything survives, schema is v5, other screens pick the photo up. */
await page.setInputFiles('[data-change="profile.photoUpload"]', { name: 'me.png', mimeType: 'image/png', buffer: bytes });
await page.waitForTimeout(1500);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);
out.persisted = await page.evaluate(() => {
  const me = JSON.parse(localStorage.getItem('tc_db_v4')).users.find((u) => u.username === 'employee');
  return { schema: JSON.parse(localStorage.getItem('tc_db_v4')).meta.schema, hasAvatar: !!me.avatar, preset: me.cover.preset, bannerImg: !!document.querySelector('.pb-avatar .avatar.has-photo img') };
});
await page.screenshot({ path: 'artifacts/profile-banner.png', fullPage: false });
await page.locator('#profileLook').screenshot({ path: 'artifacts/profile-customizer.png' });

/* 6. Dark mode. */
await page.evaluate(() => { localStorage.setItem('tc_theme', 'dark'); document.documentElement.setAttribute('data-theme', 'dark'); });
await page.goto(`${BASE}/index.html#/profile`, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.locator('.profile-banner').screenshot({ path: 'artifacts/profile-banner-dark.png' });

/* 7. The photo travels: sign in as admin and open the directory. */
await page.evaluate(() => localStorage.removeItem('tc_session_v4'));
await page.goto(`${BASE}/index.html#/login`, { waitUntil: 'networkidle' });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('#loginUser', { timeout: 15000 });
await page.waitForTimeout(500);
await page.fill('#loginUser', 'admin');
await page.fill('#loginPass', 'admin123');
await page.click('#loginSubmit');
await page.waitForSelector('.page');
await page.goto(`${BASE}/index.html#/employees`, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
out.directory = {
  photoAvatars: await page.locator('table.data .avatar.has-photo img').count(),
  initialsAvatars: await page.locator('table.data .avatar:not(.has-photo)').count(),
};
await page.screenshot({ path: 'artifacts/profile-in-directory.png', clip: { x: 0, y: 220, width: 1360, height: 420 } });

/* 8. The database panel reports no media problems. */
await page.goto(`${BASE}/index.html#/settings`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.click('[data-tab="data"]');
await page.waitForTimeout(600);
out.dbPanel = { heading: await page.locator('.db-head h2').textContent(), issues: await page.locator('.db-issues li').count() };
await page.evaluate(() => { localStorage.setItem('tc_theme', 'light'); document.documentElement.setAttribute('data-theme', 'light'); });
out.errors = errors;
console.log(JSON.stringify(out, null, 2));
await browser.close();
