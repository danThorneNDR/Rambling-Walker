const root = self.registration.scope;
const cacheName = `rambling-walker:${root}`;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const page = await fetch(root, { cache: 'reload' });
    if (!page.ok) throw new Error('Unable to cache the walking app');
    const html = await page.clone().text();
    const assets = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), ([, path]) =>
      new URL(path, root).href,
    ).filter((url) => url.startsWith(root));
    await cache.addAll(assets);
    await cache.put(root, page);
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(root)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const key = request.mode === 'navigate' ? root : request.url;
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(key, response.clone());
      return response;
    } catch (error) {
      const cached = await cache.match(key);
      if (cached) return cached;
      throw error;
    }
  })());
});
