import { chromium } from 'playwright';

const browser = await chromium.launch({
  executablePath: '/tmp/pw/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.goto('file://' + process.cwd() + '/index.html');
await page.waitForTimeout(8500);
const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
const bootPresent = await page.locator('.boot').count();
console.log(JSON.stringify({ text: text.slice(0, 400), bootPresent }, null, 2));
await browser.close();
