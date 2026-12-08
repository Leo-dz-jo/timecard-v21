/* Timecard PWA service worker — offline app shell cache */
const CACHE = 'timecard-v38';
const SHELL = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/core.js',
  './js/data.js',
  './js/ui.js',
  './js/db.js',
  './js/convex.js',
  './js/motion.js',
  './js/views/public.js',
  './js/views/dashboard.js',
  './js/views/attendance.js',
  './js/views/people.js',
  './js/views/insights.js',
  './manifest.json',
  './icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // The workspace endpoint is always live: caching it would serve stale data
  // to a device that just came back online.
  if (url.pathname.startsWith('/api/')) return;

  // App code is always network-first: a stale cached module with a fresh
  // index.html is a classic source of a blank app after an update.
  if (req.mode === 'navigate' || (sameOrigin && /\.(?:js|css|html|json|svg)$/.test(url.pathname))) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        // ignoreSearch: requests carry a ?v= build stamp, the precache does not.
        .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // Fonts and other third-party assets: cache-first.
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => cached || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => cached))
  );
});
