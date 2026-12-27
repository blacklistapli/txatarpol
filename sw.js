// Primero la red, para tener siempre la última versión; la copia solo se usa sin conexión.
const C = 'txatarpol-3';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copia = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, copia))); }
      return r;
    }).catch(async () => (await caches.open(C).then(c => c.match(e.request))) || Response.error())
  );
});
