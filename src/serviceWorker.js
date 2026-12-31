// Lets the app start and work without internet. The build fills in the two constants (see vite.config.ts).
const VERSION = '__VERSION__';
const FILES = ['__FILES__'];

// Other apps can live on the same website: only touch what belongs to this one
const PREFIX = 'smart-video-player-pro-';
const CACHE = PREFIX + VERSION;
const HTML = './index.html';
const SLOW_MS = 4000;

self.addEventListener('install', (event) => {
  // All files at once, also those that were never opened. A new version waits until the old one is closed,
  // so an open page never loses the files that it still needs.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'no-cache' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

/** The newest version from the internet. The saved one when there is no internet, or when it is very slow. */
async function openPage(request) {
  const saved = async () => (await caches.open(CACHE)).match(HTML);
  const fresh = fetch(request, { cache: 'no-cache' });
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS)).then(saved);
  try {
    const answer = await Promise.race([fresh, slow]);
    if (answer && answer.status < 500) return answer;
    return (await saved()) ?? (await fresh);
  } catch {
    return (await saved()) ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Videos are never saved here
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('range')) return;
  if (request.destination === 'video' || request.destination === 'audio') return;
  if (request.mode === 'navigate') {
    const isApp = url.pathname.replace(/index\.html$/, '') === new URL(self.registration.scope).pathname;
    // The other public pages need internet. Without it, there is always the app
    event.respondWith(isApp ? openPage(request) : fetch(request).catch(() => Response.redirect(self.registration.scope)));
  }
  // In all versions: a page can already be the new one while the old worker is still at work
  else event.respondWith(caches.match(request, { ignoreVary: true }).then((saved) => saved ?? fetch(request)));
});
