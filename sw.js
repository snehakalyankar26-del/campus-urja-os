/**
 * @fileoverview Offline-first Service Worker for CampusUrja OS PWA.
 * Implements Stale-While-Revalidate for cached shell assets and offline fallback page.
 */

const CACHE_NAME = 'campus-urja-shell-v4';
const SHELL_ASSETS = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './src/css/styles.css',
  './src/js/app.mjs',
  './src/js/api.mjs',
  './src/js/ui.mjs',
  './src/js/engine.mjs',
  './src/js/triage.mjs',
  './src/js/impact.mjs',
  './src/js/charts.mjs',
  './src/js/storage.mjs',
  './src/js/validators.mjs',
  './src/data/campusData.mjs',
  './src/data/i18n.mjs',
  './src/assets/icon-192.svg',
  './src/assets/icon-512.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/.netlify/functions/') || url.pathname.startsWith('/api/')) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(
          () =>
            cached ||
            (event.request.mode === 'navigate' ? caches.match('./offline.html') : undefined)
        );

      return cached || networkFetch;
    })
  );
});
