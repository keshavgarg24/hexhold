// Keeps the map tiles and built files on the device, so repeat visits load fast.
const CACHE = 'hexhold-v4';
const LIMIT = 1600;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Map addresses carry the world version, so a rebuilt world is never served from an old copy.
  const reusable = [
    '/assets/',
    '/world/tiles/',
    '/world/heights/',
    '/world/overview/',
    '/world/search/',
  ].some((p) => url.pathname.startsWith(p));
  // Parts of a file (the detail blocks) are left to the browser's own cache, which can store them.
  if (event.request.headers.has('range')) return;
  if (event.request.method !== 'GET' || url.origin !== location.origin || !reusable) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(event.request);
      if (hit) return hit;
      const response = await fetch(event.request);
      if (response.ok) {
        await cache.put(event.request, response.clone());
        const keys = await cache.keys();
        if (keys.length > LIMIT) await cache.delete(keys[0]);
      }
      return response;
    }),
  );
});
