import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
mkdirSync('artifacts', { recursive: true });

const BIN = '/tmp/pw/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
const BASE = 'http://127.0.0.1:3000';

async function run({ breakObserver }) {
  const browser = await chromium.launch({ executablePath: BIN, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/*', (r) => {
    const host = new URL(r.request().url()).hostname;
    return host === '127.0.0.1' ? r.continue() : r.abort();
  });
  if (breakObserver) {
    await ctx.addInitScript(() => { window.IntersectionObserver = undefined; });
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.boot', { state: 'detached', timeout: 15000 });

  await page.waitForTimeout(1200);
  const hidden = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.reveal')];
    return nodes.filter((n) => !n.classList.contains('in')).length;
  });
  const heroOpacity = await page.evaluate(() => {
    const h = document.querySelector('.hero h1');
    return h ? getComputedStyle(h).opacity : 'no-hero';
  });
  const shot = `artifacts/hero-${breakObserver ? 'no-observer' : 'normal'}.png`;
  await page.screenshot({ path: shot });
  await browser.close();
  return { breakObserver, heroOpacity, hiddenAfter1200ms: hidden, pageErrors: errors, shot };
}

const normal = await run({ breakObserver: false });
const broken = await run({ breakObserver: true });
console.log(JSON.stringify({ normal, broken }, null, 2));
