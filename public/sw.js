// Keeps the app's own files, so it opens with no internet. Expenses are kept in IndexedDB instead. It also
// shows notifications, even when the app is closed.
const CACHE = 'paisaw-1';
const PAGES = ['/app', '/join'];
const MAX_FILES = 200;
const PAGE_WAIT_MS = 3000;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PAGES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

// The first visit loads its files before this worker exists, so the page sends the list.
self.addEventListener('message', (event) => {
  if (!Array.isArray(event.data)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        event.data.map(async (url) => {
          if (!(await cache.match(url))) await cache.add(url).catch(() => {});
        }),
      );
      const files = (await cache.keys()).filter((request) => isFile(new URL(request.url)));
      await Promise.all(files.slice(0, -MAX_FILES).map((request) => cache.delete(request)));
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && PAGES.includes(url.pathname))
    event.respondWith(page(event, url.pathname));
  else if (isFile(url)) event.respondWith(file(request));
});

// These have a hash in their name, so a saved copy is never out of date.
function isFile(url) {
  return url.pathname.startsWith('/_next/static/');
}

async function file(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

// The newest page if it arrives soon, otherwise the saved one: weak signal is as bad as none.
async function page(event, path) {
  const cache = await caches.open(CACHE);
  const fresh = fetch(event.request).then(async (response) => {
    if (response.ok && !response.redirected) await cache.put(path, response.clone());
    return response;
  });
  event.waitUntil(fresh.catch(() => {}));
  const saved = await cache.match(path);
  if (!saved) return fresh;
  const late = new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS, saved));
  return Promise.race([fresh.catch(() => saved), late]);
}

// What is in it comes from lib/notices.ts.
self.addEventListener('push', (event) => {
  const { title, body, url, tag } = event.data.json();
  const options = { body, tag, icon: '/icon-192.png', badge: '/badge.png', data: { url } };
  event.waitUntil(Promise.all([self.registration.showNotification(title, options), tellPages()]));
});

/** Open pages fetch the change at once, instead of at their next turn. */
async function tellPages() {
  for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage('changed');
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(open(event.notification.data.url));
});

/** In the app if it is open already. */
async function open(url) {
  const windows = await self.clients.matchAll({ type: 'window' });
  const app = windows.find((client) => new URL(client.url).pathname === '/app');
  if (!app) return self.clients.openWindow(url);
  await app.focus();
  return app.navigate(url);
}
