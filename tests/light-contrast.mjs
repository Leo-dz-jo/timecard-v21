/* Light-mode contrast audit: every visible text node on every route. */
import { chromium } from 'playwright';

const BASE = process.env.TC_URL || 'http://127.0.0.1:3000';
const o = { args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] };
if (process.env.TC_CHROME) o.executablePath = process.env.TC_CHROME;
const browser = await chromium.launch(o);
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`${BASE}/index.html#/login`, { waitUntil: 'networkidle' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('tc_theme', 'light'); });
await page.reload({ waitUntil: 'networkidle' });

const audit = () => page.evaluate(() => {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(',').map((n) => parseFloat(n));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (top, bottom) => ({
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
    a: 1,
  });
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => {
    const l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const bgOf = (el) => {
    const layers = [];
    let n = el;
    while (n && n.nodeType === 1) {
      const cs = getComputedStyle(n);
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) layers.push(c);
      if (c && c.a >= 1) break;
      n = n.parentElement;
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  };
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  let node;
  while ((node = walker.nextNode())) {
    const text = node.textContent.trim();
    if (!text) continue;
    const el = node.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.5) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    if (rect.bottom < 0 || rect.top > window.innerHeight * 6) continue;
    if (el.closest('.splash')) continue;
    /* The profile banner paints a live cover under a scrim; its white text is
       measured against that scene, not against the page colour. */
    if (el.closest('.profile-banner')) continue;
    const fg = parse(cs.color);
    if (!fg || fg.a === 0) continue;
    /* Gradients and image backgrounds can't be sampled from computed styles. */
    let g = el, gradient = false;
    for (let i = 0; i < 5 && g; i++) { if (getComputedStyle(g).backgroundImage !== 'none') { gradient = true; break; } g = g.parentElement; }
    if (gradient) continue;
    if (cs.webkitBackgroundClip === 'text' || cs.backgroundClip === 'text') continue;
    const bg = bgOf(el);
    const composed = fg.a < 1 ? over(fg, bg) : fg;
    const r = ratio(composed, bg);
    const size = parseFloat(cs.fontSize);
    const bold = parseInt(cs.fontWeight, 10) >= 600;
    const large = size >= 24 || (size >= 18.66 && bold);
    const min = large ? 3 : 4.5;
    if (r < min) {
      const path = [];
      let n2 = el;
      for (let i = 0; i < 4 && n2; i++) { path.unshift(n2.tagName.toLowerCase() + (n2.className && typeof n2.className === 'string' ? '.' + n2.className.trim().split(/\s+/).slice(0, 2).join('.') : '')); n2 = n2.parentElement; }
      out.push({
        text: text.slice(0, 42),
        sel: path.join(' > '),
        color: cs.color,
        bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,
        ratio: Math.round(r * 100) / 100,
        size,
        weight: cs.fontWeight,
      });
    }
  }
  return out;
});

const results = {};
const shot = async (name, hash) => {
  await page.goto(`${BASE}/index.html${hash}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  results[hash] = await audit();
};

await shot('login', '#/login');
await shot('signup', '#/signup');
await shot('forgot', '#/forgot');
await shot('site', '#/');
await page.screenshot({ path: 'artifacts/light-site.png' });

await page.goto(`${BASE}/index.html#/login`, { waitUntil: 'networkidle' });
await page.fill('#loginUser', 'admin');
await page.fill('#loginPass', 'admin123');
await page.click('#loginSubmit');
await page.waitForSelector('.page');
for (const [name, hash] of [
  ['dashboard', '#/dashboard'], ['attendance', '#/attendance'], ['schedule', '#/schedule'],
  ['leave', '#/leave'], ['employees', '#/employees'], ['salary', '#/salary'],
  ['reports', '#/reports'], ['ai', '#/assistant'], ['settings', '#/settings'],
  ['profile', '#/profile'],
]) {
  await page.goto(`${BASE}/index.html${hash}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  results[name] = await audit();
  await page.screenshot({ path: `artifacts/light-${name}.png`, fullPage: name === 'dashboard' || name === 'attendance' });
}

const flat = Object.entries(results).flatMap(([k, v]) => v.map((x) => ({ page: k, ...x })));
flat.sort((a, b) => a.ratio - b.ratio);
const groups = new Map();
for (const f of flat) {
  const key = f.sel.replace(/^(div|span|a|p|td|tr|li|button|section|h[1-6])\b.*? > /, '');
  const g = groups.get(key) || { key, pages: new Set(), count: 0, min: 9, text: f.text, color: f.color, bg: f.bg, size: f.size };
  g.pages.add(f.page); g.count++; g.min = Math.min(g.min, f.ratio);
  groups.set(key, g);
}
const summary = [...groups.values()].map((g) => ({ sel: g.key, pages: [...g.pages], count: g.count, min: g.min, sample: g.text, color: g.color, bg: g.bg, size: g.size }))
  .sort((a, b) => a.min - b.min);
console.log(JSON.stringify({ total: flat.length, unique: summary.length, summary, errors }, null, 2));
await browser.close();
