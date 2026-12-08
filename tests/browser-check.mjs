/* Real-browser verification of the Timecard web app.
   Simulates a restricted network by blocking every third-party CDN, then checks:
   boot screen clears, landing page renders, login works, payroll renders,
   and that no console/page errors occur.

   Run:
     node tests/browser-check.mjs            # CDNs blocked (restricted network)
     node tests/browser-check.mjs --online   # CDNs allowed
*/
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';

const BASE = process.env.TC_URL || 'http://127.0.0.1:3000';
const BLOCK_CDN = !process.argv.includes('--online');
const OUT = 'artifacts';
mkdirSync(OUT, { recursive: true });

const result = { blocked: BLOCK_CDN, url: BASE, steps: [], consoleErrors: [], pageErrors: [], failedRequests: [] };

const browser = await chromium.launch({
  executablePath: '/tmp/pw/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });

if (BLOCK_CDN) {
  await context.route('**/*', (route) => {
    const host = new URL(route.request().url()).hostname;
    const thirdParty = host !== '127.0.0.1' && host !== 'localhost';
    if (thirdParty) {
      result.failedRequests.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });
}

const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') result.consoleErrors.push(m.text()); });
page.on('pageerror', (e) => result.pageErrors.push(String(e)));
page.on('requestfailed', (r) => {
  if (!result.failedRequests.includes(r.url())) result.failedRequests.push(`${r.url()} (${r.failure()?.errorText})`);
});

const t0 = Date.now();
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
result.steps.push(`goto domcontentloaded in ${Date.now() - t0}ms`);

// 1. Boot screen must clear
try {
  await page.waitForSelector('.boot', { state: 'detached', timeout: 15000 });
  result.steps.push(`boot screen cleared after ${Date.now() - t0}ms`);
} catch {
  result.steps.push('FAIL: boot screen never cleared');
}

// 2. Landing page rendered
const heroTitle = await page.locator('.hero h1, .hero h2, h1').first().innerText().catch(() => '');
const landingLinks = await page.locator('a[href="#/login"]').count();
result.steps.push(`landing h1 = ${JSON.stringify(heroTitle.slice(0, 80))}; sign-in links = ${landingLinks}`);
result.steps.push(`body text length = ${(await page.locator('body').innerText()).length}`);
await page.screenshot({ path: `${OUT}/01-landing.png`, fullPage: false });

// 3. Login flow
await page.goto(`${BASE}/#/login`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#loginUser', { timeout: 10000 });
await page.fill('#loginUser', 'employee');
await page.fill('#loginPass', 'employee123');
await page.click('#loginSubmit');
try {
  await page.waitForSelector('.shell', { timeout: 15000 });
  result.steps.push('login OK -> app shell rendered');
} catch {
  result.steps.push(`FAIL: login did not reach app shell (url=${page.url()})`);
}
await page.waitForTimeout(600);
result.steps.push(`dashboard title = ${JSON.stringify((await page.locator('h1, .page-title').first().innerText().catch(() => '')).slice(0, 60))}`);
await page.screenshot({ path: `${OUT}/02-dashboard.png` });

// 4. Payroll page (new base-salary panel)
await page.goto(`${BASE}/#/payroll`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1200);
const salaryPanel = await page.locator('.salary-panel').count();
const salaryCards = await page.locator('.salary-card').count();
const amounts = await page.locator('.salary-amount').allInnerTexts().catch(() => []);
const baseHeader = await page.locator('.payroll-table th.col-base').count();
result.steps.push(`payroll: salaryPanels=${salaryPanel} cards=${salaryCards} baseHeaders=${baseHeader} amounts=${JSON.stringify(amounts)}`);
await page.screenshot({ path: `${OUT}/03-payroll.png`, fullPage: true });

// 5. A couple of other routes for smoke coverage
for (const [hash, sel] of [['#/attendance', '.page'], ['#/schedule', '.page']]) {
  await page.goto(`${BASE}/${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  result.steps.push(`${hash}: ${(await page.locator(sel).count()) ? 'rendered' : 'FAIL: empty'}`);
}

// 6. Signup / forgot-password pages
for (const [hash, sel] of [['#/signup', '#suUser'], ['#/forgot', 'form']]) {
  await page.goto(`${BASE}/${hash}`, { waitUntil: 'domcontentloaded' });
  const ok = await page.waitForSelector(sel, { timeout: 8000 }).then(() => true).catch(() => false);
  result.steps.push(`${hash}: ${ok ? 'rendered' : 'FAIL: missing ' + sel}`);
}

result.totalMs = Date.now() - t0;
await browser.close();

writeFileSync(`${OUT}/browser-check.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
