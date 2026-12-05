const version = 'development';
const shell = [];
const cachePrefix = 'starship-efb-shell-';
const cacheName = cachePrefix + version;
const scope = new URL(self.registration.scope);
const home = new URL('index.html', scope).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (shell.length) {
      const cache = await caches.open(cacheName);
      await cache.addAll(shell.map(path => new Request(new URL(path, scope), { cache: 'reload' })));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(cachePrefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (!shell.length || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === new URL(home).pathname)) {
    event.respondWith((async () => {
      try {
        const latest = await fetch(request);
        if (latest.ok) return latest;
      } catch { /* The installed shell remains available offline. */ }
      const cache = await caches.open(cacheName);
      return await cache.match(home) ?? Response.error();
    })());
    return;
  }

  if (request.headers.has('Range')) return;
  const path = './' + url.pathname.slice(scope.pathname.length) + url.search;
  if (!shell.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(request) ?? fetch(request);
  })());
});
