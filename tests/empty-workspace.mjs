import { chromium } from 'playwright';

const launchOpts = { args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] };
if (process.env.TC_CHROME) launchOpts.executablePath = process.env.TC_CHROME;
const browser = await chromium.launch(launchOpts);
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.on('dialog', (d) => d.accept());

const step = (s) => console.log('- ' + s);

await page.goto('http://127.0.0.1:3000/#/login');
await page.fill('#loginUser', 'admin');
await page.fill('#loginPass', 'admin123');
await page.click('#loginSubmit');
await page.waitForSelector('.shell', { timeout: 15000 });
step('signed in as admin (demo workspace)');

await page.goto('http://127.0.0.1:3000/#/setup');
await page.waitForSelector('#setupName', { timeout: 10000 });
step('setup page rendered');

await page.fill('#setupCompany', 'Acme Ltd');
await page.fill('#setupName', 'Jane Doe');
await page.fill('#setupEmail', 'jane@acme.com');
await page.fill('#setupUser', 'jane');
await page.fill('#setupPass', 'supersecret1');
await page.fill('#setupPass2', 'supersecret1');
await page.click('[data-action="data.startEmpty"]');

await page.waitForFunction(() => location.hash === '#/login', null, { timeout: 15000 });
step('demo removed -> redirected to sign in');

await page.fill('#loginUser', 'jane');
await page.fill('#loginPass', 'supersecret1');
await page.click('#loginSubmit');
await page.waitForSelector('.shell', { timeout: 15000 });
step('signed in with the new admin account');

const db = await page.evaluate(async () => {
  const raw = localStorage.getItem('tc_db_v4') || localStorage.getItem('tc_db_v3');
  return raw ? JSON.parse(raw) : null;
});
step(`users=${db?.users?.length} demo=${db?.meta?.demo} company=${db?.meta?.company} attendance=${db?.attendance?.length} shifts=${db?.shifts?.length}`);
step(`user names=${JSON.stringify((db?.users || []).map((u) => u.name))}`);
step(`role=${db?.users?.[0]?.role}`);

// real login no longer works
await page.goto('http://127.0.0.1:3000/#/settings');
await page.waitForTimeout(600);
await page.click('[data-tab="data"]');
await page.waitForTimeout(600);
const cleanCallout = await page.locator('.callout', { hasText: 'clean' }).count();
step(`settings shows clean-workspace state: ${cleanCallout > 0}`);

await page.screenshot({ path: 'artifacts/04-clean-settings.png', fullPage: true });
await page.goto('http://127.0.0.1:3000/#/dashboard');
await page.waitForTimeout(900);
await page.screenshot({ path: 'artifacts/05-clean-dashboard.png', fullPage: true });

console.log('errors:', JSON.stringify(errors));
await browser.close();
