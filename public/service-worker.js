/* Krikbuzz Live — Service Worker (PWA offline scorecard) */

const CACHE_NAME = 'krikbuzz-v2';
const APP_SHELL = [
  '/',
  '/index.html',
  '/styles.css',
  '/app.js',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png'
];

// Install: pre-cache the app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

// Activate: clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Fetch strategy:
//   - For ball data (/api/matches/demo/balls*): network-first, cache fallback
//   - For static assets: cache-first, network fallback
//   - Other API calls: network-only (don't cache auth/chat/ask/predictions)
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Only handle same-origin GET
  if (req.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;

  // Ball data: network-first, fall back to cache when offline
  if (url.pathname.startsWith('/api/matches/') && url.pathname.endsWith('/balls')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Other API routes: network only (not cached — auth/chat/ask change constantly)
  if (url.pathname.startsWith('/api/')) return;

  // Static assets: cache-first
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      }).catch(() => {
        // Offline + not cached: for navigation, serve cached index
        if (req.mode === 'navigate') return caches.match('/index.html');
      });
    })
  );
});