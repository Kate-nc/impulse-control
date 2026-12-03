const CACHE_NAME = 'holdon-static-v4';

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png'
];

const FONT_ASSETS = [
  './fonts/fraunces-600-latin.woff2',
  './fonts/fraunces-600-latin-ext.woff2',
  './fonts/nunito-sans-latin.woff2',
  './fonts/nunito-sans-latin-ext.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const assets = [...SHELL_ASSETS, ...FONT_ASSETS];
      const results = await Promise.allSettled(assets.map((url) => cache.add(url)));
      results.forEach((result, idx) => {
        if (result.status === 'rejected') {
          console.warn(`[Hold On. SW] Failed to precache ${assets[idx]}:`, result.reason);
        }
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never intercept cross-origin API requests (e.g. Gemini API)
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML navigations so new deployments load promptly, with offline cache fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // Cache-first for static bundled assets (JS/CSS/icons) with network fill
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
