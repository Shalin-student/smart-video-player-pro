const CACHE_NAME = 'smart-video-player-pro-v5';
const PRECACHE_URLS = [
  './',
  './index.html',
  './logo.svg',
  './icon-192.png',
  './icon-512.png',
  './manifest.webmanifest',
];
const VIDEO_EXT_RE = /\.(mp4|webm|mkv|mov|ogv|ogg|m4v|avi)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => {})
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
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol === 'blob:') return;
  if (url.origin !== self.location.origin) return;
  // Bypass all audio/video media streams & byte-range requests (prevents broken seeking on WebM/MP4/extensionless streams)
  if (
    req.headers.has('range') ||
    req.destination === 'video' ||
    req.destination === 'audio' ||
    VIDEO_EXT_RE.test(url.pathname)
  ) {
    return;
  }

  // Network-first (bypassing stale HTTP disk cache) for HTML navigations so fresh deploys take effect immediately
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/') || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const exact = await caches.match(req);
          if (exact) return exact;
          const index = await caches.match('./index.html');
          if (index) return index;
          return caches.match('./');
        })
    );
    return;
  }

  // Stale-while-revalidate for hashed static JS/CSS/icons
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
