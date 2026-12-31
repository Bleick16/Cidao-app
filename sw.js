const CACHE_PREFIX = 'cidao-pwa-';
const CACHE_NAME = 'cidao-pwa-v181';
const ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async c => {
      const results = await Promise.allSettled(
        ASSETS.map(a => c.add(new Request(a, { cache: 'reload' })))
      );
      // Fail install if critical index.html could not be cached so broken SW never activates
      const idxOk = results[1] && results[1].status === 'fulfilled';
      if (!idxOk) {
        await caches.delete(CACHE_NAME).catch(() => {});
        throw new Error('Critical precache failed: index.html');
      }
      // Wait for user confirmation via SKIP_WAITING message so active sessions are not interrupted
    })
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(
        ks.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(req, ms) {
  if (typeof AbortController === 'undefined') return fetch(req, { cache: 'no-cache' });
  const ac = new AbortController();
  const tm = setTimeout(() => ac.abort(), ms);
  return fetch(req, { signal: ac.signal, cache: 'no-cache' }).finally(() => clearTimeout(tm));
}

function isExactAppShellPath(url) {
  const scopePath = new URL(self.registration.scope).pathname;
  return url.pathname === scopePath || url.pathname === scopePath + 'index.html';
}

function isAppShellRequest(req, url) {
  if (isExactAppShellPath(url)) return true;
  if (req.mode === 'navigate') {
    const scopePath = new URL(self.registration.scope).pathname;
    if (url.pathname.startsWith(scopePath)) {
      const rel = url.pathname.slice(scopePath.length);
      return rel === '' || rel === 'index.html' || !/\.[a-z0-9]{1,8}$/i.test(rel);
    }
  }
  return false;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (isAppShellRequest(e.request, url)) {
    e.respondWith(
      fetchWithTimeout(e.request, 4000)
        .then(r => {
          if (!r || r.status >= 500) {
            return caches.match('./index.html')
              .then(c => c || caches.match('./'))
              .then(c => c || caches.match(e.request, { ignoreSearch: true }))
              .then(c => c || r);
          }
          const ct = (r.headers.get('content-type') || '').toLowerCase();
          if (r.status === 200 && r.type === 'basic' && ct.includes('text/html') && isExactAppShellPath(url)) {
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
            .then(c => c || new Response(
              '<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — Lava Rápido Cidão</title><body style="font-family:sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center;padding:24px;"><div><h2>Sem conexão no momento</h2><p>Verifique sua internet e tente novamente.</p><button onclick="location.reload()" style="padding:12px 20px;border:none;border-radius:10px;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;">Tentar novamente</button></div></body></html>',
              { status: 503, headers: { 'Content-Type': 'text/html;charset=utf-8' } }
            ))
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
          caches.open(CACHE_NAME).then(ca => ca.put(cacheKey, cl)).catch(() => {});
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
