const CACHE_NAME = 'cidao-pwa-v122';
const ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(ASSETS)).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (e.request.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')) {
    e.respondWith(
      fetch(e.request)
        .then(r => {
          if (r && r.status === 200 && r.type === 'basic') {
            const cl = r.clone();
            caches.open(CACHE_NAME).then(ca => ca.put('./index.html', cl)).catch(() => {});
          }
          return r;
        })
        .catch(() => caches.match(e.request, { ignoreSearch: true }).then(c => c || caches.match('./index.html') || caches.match('./')))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then(c => c || fetch(e.request).then(r => {
      if (r && r.status === 200 && r.type === 'basic') {
        const cl = r.clone();
        caches.open(CACHE_NAME).then(ca => ca.put(e.request, cl)).catch(() => {});
      }
      return r;
    }).catch(() => new Response('', { status: 503 })))
  );
});
