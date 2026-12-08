/* Timecard — motion layer.

   Decoration only: nothing here owns data, gates a click or changes a route.
   Every effect is built from the same two primitives — a pointer that is close
   by, and a scroll position — and each one has a reduced-motion or touch
   fallback, so the app stays usable with a keyboard, a finger or neither.

   1. magnetic controls      .btn-primary / .btn-lg / [data-magnet]
   2. holographic cards      .kpi, .feature-card, .salary-mini
   3. liquid chrome          .chrome-orb (SVG turbulence displacement)
   4. image-sequence scroll  [data-flipbook] (frames rendered once, swapped on scroll)
   5. scroll text reveal     .reveal (added to page heads, observed by core.js)
   6. dock magnification     .nav / .bottom-nav icons
   7. curved route wipe      #tc-wipe on hashchange
*/

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ------------------------------ Liquid chrome ----------------------------- */
function injectLiquidFilter() {
  if (document.getElementById('tcLiquid')) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  svg.innerHTML = `<defs>
    <filter id="tcLiquid" x="-30%" y="-30%" width="160%" height="160%">
      <feTurbulence type="fractalNoise" baseFrequency="0.009 0.016" numOctaves="2" seed="4" result="noise">
        <animate attributeName="baseFrequency" dur="17s"
          values="0.009 0.016;0.019 0.007;0.012 0.021;0.009 0.016" repeatCount="indefinite" />
      </feTurbulence>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="26" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </defs>`;
  document.body.appendChild(svg);
}

/* --------------------------------- Magnets -------------------------------- */
let magnets = [];
let magnetFrame = 0;
let pointer = null;

function collectMagnets() {
  magnets = $$('.btn-primary, .btn-lg, [data-magnet]');
  magnets.forEach((el) => el.classList.add('is-magnet'));
}

function magnetTick() {
  magnetFrame = 0;
  if (!pointer) return;
  for (const el of magnets) {
    if (!el.isConnected) continue;
    const r = el.getBoundingClientRect();
    const dx = pointer.x - (r.left + r.width / 2);
    const dy = pointer.y - (r.top + r.height / 2);
    const distance = Math.hypot(dx, dy);
    const reach = Math.max(r.width, r.height) / 2 + 52;
    if (distance > reach || distance === 0) {
      el.style.translate = '';
      el.style.scale = '';
      continue;
    }
    const pull = (1 - distance / reach) * 9;
    el.style.translate = `${((dx / distance) * pull).toFixed(2)}px ${((dy / distance) * pull).toFixed(2)}px`;
    el.style.scale = (1 + (pull / 9) * 0.025).toFixed(3);
  }
}

function onPointerMove(e) {
  if (e.pointerType === 'touch' || !finePointer() || reduced()) return;
  pointer = { x: e.clientX, y: e.clientY };
  if (!magnetFrame) magnetFrame = requestAnimationFrame(magnetTick);
}

/* Touch has no hover, so the magnet answers the finger instead: the control
   leans towards the press and springs back on release. */
function onTouchPress(e) {
  if (e.pointerType !== 'touch' || reduced()) return;
  const el = e.target.closest('.btn-primary, [data-magnet]');
  if (!el) return;
  const r = el.getBoundingClientRect();
  const dx = Math.max(-6, Math.min(6, (e.clientX - (r.left + r.width / 2)) * 0.2));
  const dy = Math.max(-6, Math.min(6, (e.clientY - (r.top + r.height / 2)) * 0.2));
  el.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
  el.style.scale = '0.97';
}

function onTouchRelease() {
  magnets.forEach((el) => {
    if (el.isConnected) { el.style.translate = ''; el.style.scale = ''; }
  });
}

/* --------------------------- Holographic cards ---------------------------- */
let holoCard = null;

function resetHolo() {
  if (!holoCard) return;
  holoCard.style.rotate = '';
  holoCard.style.translate = '';
  holoCard.classList.remove('is-tilting');
  holoCard = null;
}

function onHoloMove(e) {
  if (!finePointer() || reduced()) return;
  const card = e.target.closest('.holo');
  if (!card) { resetHolo(); return; }
  if (holoCard !== card) { resetHolo(); holoCard = card; }
  const r = card.getBoundingClientRect();
  const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  const tiltX = (0.5 - py) * 11;
  const tiltY = (px - 0.5) * 14;
  const angle = Math.hypot(tiltX, tiltY);
  if (angle < 0.01) {
    card.style.rotate = '';
  } else {
    card.style.rotate = `${(tiltX / angle).toFixed(3)} ${(tiltY / angle).toFixed(3)} 0 ${angle.toFixed(2)}deg`;
  }
  card.style.translate = '0 -2px';
  card.style.setProperty('--foil-x', `${(px * 100).toFixed(1)}%`);
  card.style.setProperty('--foil-y', `${(py * 100).toFixed(1)}%`);
  card.classList.add('is-tilting');
}

function markHolo(root) {
  $$('.kpi, .feature-card, .salary-mini, [data-holo]', root).forEach((el) => el.classList.add('holo'));
}

/* ------------------------ Scroll text reveal (headings) ------------------- */
function revealText(root) {
  $$('.page-head .eyebrow, .page-head h1, .page-head .sub', root).forEach((el) => {
    if (el.classList.contains('reveal')) return;
    el.classList.add('reveal');
  });
}

/* ------------------------------ Dock magnification ------------------------ */
function magnifyDock(items, clientX, clientY) {
  for (const item of items) {
    const icon = item.querySelector('svg');
    if (!icon) continue;
    const r = item.getBoundingClientRect();
    const distance = Math.hypot(clientX - (r.left + r.width / 2), clientY - (r.top + r.height / 2));
    const reach = Math.max(r.width, r.height) / 2 + 46;
    icon.style.scale = distance < reach ? (1 + (1 - distance / reach) * 0.34).toFixed(3) : '';
  }
}

function clearDock() {
  $$('.nav svg, .bottom-nav svg').forEach((icon) => { icon.style.scale = ''; });
}

function onDockPointer(e) {
  if (!finePointer() || reduced()) return;
  const dock = e.target.closest('.nav, .bottom-nav');
  if (!dock) { clearDock(); return; }
  magnifyDock($$('.nav-link, .bn-item', dock), e.clientX, e.clientY);
}

/* On a phone the dock magnifies under the thumb as it slides along it. */
function onDockTouch(e) {
  if (reduced()) return;
  const dock = e.target.closest('.bottom-nav');
  if (!dock) return;
  const touch = e.touches?.[0];
  if (!touch) return;
  const items = $$('.bn-item', dock);
  let nearest = null;
  let best = Infinity;
  for (const item of items) {
    const r = item.getBoundingClientRect();
    const d = Math.abs(touch.clientX - (r.left + r.width / 2));
    if (d < best) { best = d; nearest = item; }
  }
  for (const item of items) {
    const icon = item.querySelector('svg');
    if (icon) icon.style.scale = item === nearest && best < 46 ? '1.26' : '';
  }
}

/* ------------------------- Image sequence flipbook ------------------------ */
const FLIPBOOK_FRAMES = 48;
let flipFrames = null;
let flipHost = null;
let flipImg = null;
let flipLabel = null;
let flipIndex = -1;
let flipFrame = 0;

/* Frames are drawn once into real images, then the scroll position picks one:
   a flip book you scrub with the wheel or a thumb. */
function buildFlipFrames() {
  if (flipFrames) return flipFrames;
  const W = 560;
  const H = 360;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const cx = W / 2;
  const cy = H / 2 - 8;
  const R = 118;
  flipFrames = [];
  for (let i = 0; i < FLIPBOOK_FRAMES; i++) {
    const t = i / (FLIPBOOK_FRAMES - 1);
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0d2342');
    bg.addColorStop(0.6, '#0a1a33');
    bg.addColorStop(1, '#071224');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    g.strokeStyle = 'rgba(255,255,255,0.13)';
    g.lineWidth = 10;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.stroke();

    const arc = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    arc.addColorStop(0, '#85aeff');
    arc.addColorStop(1, '#35c9b6');
    g.strokeStyle = arc;
    g.lineWidth = 10;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.max(0.02, t) * Math.PI * 2);
    g.stroke();

    for (let tick = 0; tick < 60; tick++) {
      const a = (tick / 60) * Math.PI * 2;
      const major = tick % 5 === 0;
      const len = major ? 12 : 6;
      g.strokeStyle = major ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.17)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * (R - 24), cy + Math.sin(a) * (R - 24));
      g.lineTo(cx + Math.cos(a) * (R - 24 + len), cy + Math.sin(a) * (R - 24 + len));
      g.stroke();
    }

    const hand = -Math.PI / 2 + t * Math.PI * 2;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(hand) * (R - 46), cy + Math.sin(hand) * (R - 46));
    g.stroke();
    g.fillStyle = '#5bc8ff';
    g.beginPath();
    g.arc(cx, cy, 8, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = 'rgba(255,255,255,0.66)';
    g.font = '600 17px system-ui, -apple-system, Segoe UI, sans-serif';
    g.textAlign = 'center';
    g.fillText(`${String(9 + Math.floor(t * 8)).padStart(2, '0')}:00`, cx, H - 42);
    flipFrames.push(canvas.toDataURL('image/jpeg', 0.82));
  }
  return flipFrames;
}

function setFlipHost(root) {
  const host = root.querySelector('[data-flipbook]');
  flipHost = host || null;
  flipImg = host ? host.querySelector('img') : null;
  flipLabel = host ? host.querySelector('[data-flip-index]') : null;
  flipIndex = -1;
  if (host) requestFlip();
}

function flipScroll() {
  flipFrame = 0;
  if (!flipHost || !flipImg || !flipHost.isConnected) return;
  const rect = flipHost.getBoundingClientRect();
  const travel = Math.max(1, rect.height - window.innerHeight);
  const progress = Math.min(1, Math.max(0, -rect.top / travel));
  const frames = flipFrames || buildFlipFrames();
  const index = Math.round(progress * (frames.length - 1));
  if (index === flipIndex) return;
  flipIndex = index;
  flipImg.src = frames[index];
  if (flipLabel) flipLabel.textContent = `Frame ${String(index + 1).padStart(2, '0')} / ${frames.length}`;
}

function requestFlip() {
  if (!flipFrame) flipFrame = requestAnimationFrame(flipScroll);
}

/* ------------------------------ Curved route wipe ------------------------- */
let wipeTimer = 0;

function runWipe(node) {
  if (reduced() || !node) return;
  node.classList.remove('is-on');
  void node.offsetWidth; /* restart the animation */
  node.classList.add('is-on');
  clearTimeout(wipeTimer);
  wipeTimer = setTimeout(() => node.classList.remove('is-on'), 1000);
}

/* ------------------------------ Brand clock ------------------------------- */
/* Hovering the top-left logo turns the dial into a real clock: the hands point
   at the actual hour, minute and second, and the tagline under the wordmark
   becomes the time. Leaving it eases the hands back to their idle angles. */
const brandClocks = new WeakMap();

const two = (n) => String(n).padStart(2, '0');
const timeLabel = (d) => `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;

function paintBrandClock(entry) {
  const d = new Date();
  const sec = d.getSeconds();
  const min = d.getMinutes() + sec / 60;
  const hr = (d.getHours() % 12) + min / 60;
  entry.hour.style.setProperty('--hand', `${hr * 30}deg`);
  entry.minute.style.setProperty('--hand', `${min * 6}deg`);
  entry.second.style.setProperty('--hand', `${sec * 6}deg`);
  if (entry.small) entry.small.textContent = timeLabel(d);
}

function wireBrandClock(brand) {
  if (brandClocks.has(brand)) return;
  const hour = brand.querySelector('.brand-mark .dial-hour');
  const minute = brand.querySelector('.brand-mark .dial-minute');
  const second = brand.querySelector('.brand-mark .dial-second');
  if (!hour || !minute || !second) return;

  const small = brand.querySelector('small');
  const rest = small ? small.textContent : '';
  /* The tagline is decoration; announcing a ticking value would be noise. */
  if (small) small.setAttribute('aria-hidden', 'true');

  const entry = { hour, minute, second, small, rest, timer: null };
  brandClocks.set(brand, entry);

  const start = () => {
    brand.classList.add('is-live');
    paintBrandClock(entry);
    if (!entry.timer) entry.timer = setInterval(() => paintBrandClock(entry), 1000);
  };
  const stop = () => {
    brand.classList.remove('is-live');
    if (entry.timer) { clearInterval(entry.timer); entry.timer = null; }
    hour.style.removeProperty('--hand');
    minute.style.removeProperty('--hand');
    second.style.removeProperty('--hand');
    if (small) small.textContent = rest;
  };

  brand.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') start(); });
  brand.addEventListener('pointerleave', stop);
  brand.addEventListener('pointercancel', stop);
  brand.addEventListener('focus', start);
  brand.addEventListener('blur', stop);
}

function wireBrandClocks(scope = document) {
  if (!scope.querySelectorAll) return;
  scope.querySelectorAll('.brand').forEach(wireBrandClock);
}

/* --------------------------------- Boot ---------------------------------- */
let started = false;

export function initMotion() {
  if (started) return;
  started = true;
  /* The clock tells the time, so it stays even with reduced motion. */
  wireBrandClocks(document);
  if (reduced()) {
    injectLiquidFilter();
    return;
  }
  injectLiquidFilter();

  const wipe = document.createElement('div');
  wipe.id = 'tc-wipe';
  wipe.className = 'tc-wipe';
  wipe.setAttribute('aria-hidden', 'true');
  wipe.innerHTML = '<i></i><i></i>';
  document.body.appendChild(wipe);
  window.addEventListener('hashchange', () => runWipe(wipe));

  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointermove', onHoloMove, { passive: true });
  document.addEventListener('pointermove', onDockPointer, { passive: true });
  document.addEventListener('pointerdown', onTouchPress, { passive: true });
  document.addEventListener('pointerup', onTouchRelease, { passive: true });
  document.addEventListener('pointercancel', onTouchRelease, { passive: true });
  document.addEventListener('touchstart', onDockTouch, { passive: true });
  document.addEventListener('touchmove', onDockTouch, { passive: true });
  document.addEventListener('touchend', clearDock, { passive: true });
  window.addEventListener('scroll', () => { resetHolo(); requestFlip(); }, { passive: true });
  window.addEventListener('resize', requestFlip);
  window.addEventListener('blur', () => { clearDock(); resetHolo(); });
}

export function applyMotion(root = document) {
  collectMagnets();
  wireBrandClocks(root);
  markHolo(root);
  revealText(root);
  setFlipHost(root);
  resetHolo();
}
