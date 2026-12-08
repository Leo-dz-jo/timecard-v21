/* Verifies the round of fixes: signup visibility, light theme, self-service
   scheduling, leave for sickness / fit-to-work, salary card and the removed
   search shortcut badge. Run: node tests/update-check.mjs (server on :3000). */
import { chromium } from 'playwright';

const BASE = process.env.TC_URL || 'http://127.0.0.1:3000';
const out = {};
const errors = [];
const browser = await chromium.launch({
  executablePath: process.env.TC_CHROME || '/tmp/pw/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('.boot', { state: 'detached', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
  return { ctx, page };
}

async function login(page, user, pw) {
  await page.goto(`${BASE}/#/login`);
  await page.waitForSelector('#loginUser');
  await page.fill('#loginUser', user);
  await page.fill('#loginPass', pw);
  await page.click('#loginSubmit');
  await page.waitForSelector('.shell', { timeout: 10000 });
  await page.waitForTimeout(300);
}

/* 1. Signup reachable from the public nav */
{
  const { ctx, page } = await newPage();
  const links = await page.$$eval('.public-nav a', (as) => as.map((a) => `${a.textContent.trim()}=>${a.getAttribute('href')}`));
  await page.click('.public-nav a.btn-primary');
  await page.waitForTimeout(400);
  out.signupNav = { links, hash: await page.evaluate(() => location.hash), form: await page.locator('#signupForm').count() };

  /* 2. Light theme tokens */
  out.lightTheme = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    return { theme: document.documentElement.dataset.theme, bg: cs.getPropertyValue('--bg').trim(), surface: cs.getPropertyValue('--surface').trim(), text: cs.getPropertyValue('--text').trim(), bodyBg: body.backgroundColor };
  });

  /* 3. Signup with the dev verification code */
  await page.fill('#suName', 'Nina Alvarez');
  await page.fill('#suUser', 'nina.alvarez');
  await page.fill('#suEmail', 'nina.alvarez@example.com');
  await page.fill('#suPass', 'timecard123');
  await page.fill('#suPass2', 'timecard123');
  await page.click('#suSendCode');
  await page.waitForSelector('#suDevCode', { state: 'visible', timeout: 8000 });
  const codeText = await page.textContent('#suDevCode');
  const code = (codeText.match(/\b(\d{6})\b/) || [])[1];
  out.signupCodeShown = Boolean(code);
  if (code) {
    await page.fill('#suCode', code);
    await page.click('#signupSubmit');
    await page.waitForSelector('.shell', { timeout: 10000 });
    out.signupCreated = await page.evaluate(() => document.querySelector('.profile-btn .who strong')?.textContent || '');
  }
  await ctx.close();
}

/* 4. No keyboard shortcut badge in the search box */
{
  const { ctx, page } = await newPage();
  await login(page, 'employee', 'employee123');
  out.searchKbd = await page.locator('.search-box kbd').count();
  out.salaryCard = {
    present: await page.locator('.salary-mini').count(),
    text: (await page.locator('.salary-mini').innerText().catch(() => '')).replace(/\s+/g, ' ').trim(),
  };
  await page.click('.salary-mini');
  await page.waitForTimeout(500);
  out.payroll = {
    hash: await page.evaluate(() => location.hash),
    panels: await page.locator('.salary-panel').count(),
    title: (await page.locator('#salaryPanelTitle').innerText().catch(() => '')).trim(),
  };

  /* 5. Employee adds their own shift */
  await page.goto(`${BASE}/#/schedule`);
  await page.waitForSelector('.notice-bar', { timeout: 8000 });
  out.selfSchedule = { notice: /add your own shifts/i.test(await page.textContent('.notice-bar')) };
  await page.click('[data-action="sched.assign"]');
  await page.waitForSelector('#assignForm');
  const date = await page.evaluate(() => new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
  await page.fill('#asDate', date);
  await page.fill('#asStart', '09:00');
  await page.fill('#asEnd', '17:00');
  await page.fill('#asNote', 'Self-added shift');
  await page.click('button[type="submit"][form="assignForm"]');
  await page.waitForTimeout(700);
  await page.goto(`${BASE}/#/schedule`);
  await page.waitForTimeout(600);
  out.selfSchedule.added = await page.evaluate((d) => document.body.innerText.includes('Self-added') || document.querySelectorAll('.shift-pill').length > 0, date);

  /* 6. Sick leave + fit-to-work request */
  await page.goto(`${BASE}/#/leave`);
  await page.waitForSelector('[data-action="leave.apply"]');
  await page.click('[data-action="leave.apply"]');
  await page.waitForSelector('#leaveForm');
  await page.selectOption('#lvType', 'sick');
  await page.waitForTimeout(150);
  out.leaveExtras = {
    visible: await page.locator('#lvExtras').isVisible(),
    reasonLabel: await page.textContent('#lvReasonLabel'),
  };
  await page.fill('#lvReason', 'Flu — doctor advised two days rest');
  await page.fill('#lvCert', 'Clinic note 4821');
  await page.check('#lvFit');
  await page.click('button[type="submit"][form="leaveForm"]');
  await page.waitForTimeout(700);
  out.leaveSubmitted = {
    inList: await page.evaluate(() => document.body.innerText.includes('Sick leave')),
    fitPill: await page.locator('.cert-pill', { hasText: 'Fit to work' }).count(),
  };

  /* 7. AI assistant explainer */
  await page.goto(`${BASE}/#/assistant`);
  await page.waitForSelector('.chat');
  out.assistant = {
    explainer: await page.locator('.grid.grid-3 .card').count(),
    suggests: await page.locator('.suggest-grid .chip').count(),
  };
  await page.click('[data-action="assistant.ask"][data-q*="short-staffed"]');
  await page.waitForTimeout(900);
  out.assistant.answer = (await page.locator('.chat-scroll .msg').last().innerText()).replace(/\s+/g, ' ').slice(0, 160);
  await ctx.close();
}

out.errors = errors;
console.log(JSON.stringify(out, null, 2));
await browser.close();
