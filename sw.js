const CACHE_NAME = 'cidao-pwa-v172';
const ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async c => {
      const results = await Promise.allSettled(
        ASSETS.map(a => c.add(new Request(a, { cache: 'reload' })))
      );
      // Only activate immediately if critical index.html cached successfully
      const idxOk = results[1] && results[1].status === 'fulfilled';
      if (idxOk) await self.skipWaiting();
    }).catch(() => {})
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(req, ms) {
  if (typeof AbortController === 'undefined') return fetch(req, { cache: 'no-cache' });
  const ac = new AbortController();
  const tm = setTimeout(() => ac.abort(), ms);
  return fetch(req, { signal: ac.signal, cache: 'no-cache' }).finally(() => clearTimeout(tm));
}

function isAppShellRequest(req, url) {
  if (req.mode === 'navigate') return true;
  const scopePath = new URL(self.registration.scope).pathname;
  return url.pathname === scopePath || url.pathname === scopePath + 'index.html';
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (isAppShellRequest(e.request, url)) {
    e.respondWith(
      fetchWithTimeout(e.request, 2500)
        .then(r => {
          if (!r || r.status >= 500) {
            return caches.match('./index.html')
              .then(c => c || caches.match('./'))
              .then(c => c || caches.match(e.request, { ignoreSearch: true }))
              .then(c => c || r);
          }
          if (r.status === 200 && r.type === 'basic') {
            const cl1 = r.clone();
            const cl2 = r.clone();
            e.waitUntil(
              caches.open(CACHE_NAME).then(ca => Promise.all([
                ca.put('./index.html', cl1),
                ca.put('./', cl2)
              ])).catch(() => {})
            );
          }
          return r;
        })
        .catch(() =>
          caches.match('./index.html')
            .then(c => c || caches.match('./'))
            .then(c => c || caches.match(e.request, { ignoreSearch: true }))
            .then(c => c || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain;charset=utf-8' } }))
        )
    );
    return;
  }

  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(cached => {
      const isManifest = url.pathname.endsWith('/manifest.json');
      const fetchAndCache = () => (isManifest ? fetch(e.request, { cache: 'no-cache' }) : fetch(e.request)).then(r => {
        if (r && r.status === 200 && r.type === 'basic') {
          const cl = r.clone();
          const cacheKey = isManifest ? './manifest.json' : e.request;
          e.waitUntil(caches.open(CACHE_NAME).then(ca => ca.put(cacheKey, cl)).catch(() => {}));
        }
        return r;
      }).catch(() => cached || new Response('', { status: 503, headers: { 'Content-Type': 'text/plain;charset=utf-8' } }));

      if (cached) {
        if (isManifest) e.waitUntil(fetchAndCache());
        return cached;
      }
      return fetchAndCache();
    })
  );
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
