const CACHE_NAME = 'cidao-pwa-v153';
const ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then(c =>
      Promise.allSettled(ASSETS.map(a => c.add(new Request(a, { cache: 'reload' }))))
    ).catch(() => {})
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
  const target = typeof req === 'string' ? req : req.url;
  if (typeof AbortController === 'undefined') return fetch(target, { cache: 'no-cache' });
  const ac = new AbortController();
  const tm = setTimeout(() => ac.abort(), ms);
  return fetch(target, { signal: ac.signal, cache: 'no-cache' }).finally(() => clearTimeout(tm));
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (e.request.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')) {
    e.respondWith(
      fetchWithTimeout(e.request, 6000)
        .then(r => {
          if (r && r.status === 200 && r.type === 'basic') {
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
      const fetchAndCache = () => fetch(e.request).then(r => {
        if (r && r.status === 200 && r.type === 'basic') {
          const cl = r.clone();
          e.waitUntil(caches.open(CACHE_NAME).then(ca => ca.put(e.request, cl)).catch(() => {}));
        }
        return r;
      }).catch(() => cached || new Response('', { status: 503 }));

      if (cached) {
        if (url.pathname.endsWith('/manifest.json')) e.waitUntil(fetchAndCache());
        return cached;
      }
      return fetchAndCache();
    })
  );
});
