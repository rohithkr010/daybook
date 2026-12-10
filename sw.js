// Service worker: precaches the app shell so Daybook opens offline.
// Strategy: network-first for same-origin GETs (so updates show up as soon as
// you're online), falling back to the cache when offline.
// Bump CACHE when adding/removing files from ASSETS.

const CACHE = 'daybook-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './js/app.js',
  './js/core/backup.js',
  './js/core/dates.js',
  './js/core/expenses.js',
  './js/core/habits.js',
  './js/core/money.js',
  './js/core/reports.js',
  './js/core/todos.js',
  './js/core/validate.js',
  './js/core/workouts.js',
  './js/data/db.js',
  './js/data/store.js',
  './js/ui/components.js',
  './js/ui/dom.js',
  './js/ui/views/dashboard.js',
  './js/ui/views/expenses.js',
  './js/ui/views/habits.js',
  './js/ui/views/reports.js',
  './js/ui/views/settings.js',
  './js/ui/views/todos.js',
  './js/ui/views/workouts.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => (await caches.match(req, { ignoreSearch: true })) ||
        (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))
  );
});
