const name = 'sekaiar-concert-r1-camera-direction';

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith('sekaiar-concert-') && key !== name).map(key => caches.delete(key)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('Range') ||
      !/\/concert-assets\/samsa-r1\/.+\.(glb|mind|jpg)$/.test(url.pathname)) return;
  const cache = caches.open(name).catch(() => undefined);
  const result = cache.then(async store => {
    const cached = await store?.match(request).catch(() => undefined);
    return { store, response: cached ?? await fetch(request), hit: Boolean(cached) };
  });
  event.respondWith(result.then(({ response }) => response));
  event.waitUntil(result.then(({ store, response, hit }) => {
    if (store && !hit && response.status === 200) return store.put(request, response.clone());
  }).catch(() => {}));
});
