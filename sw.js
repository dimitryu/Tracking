const CACHE = 'trips-v1.12.0'; // keep equal to js/version.js (checked by a test)
const SHELL = ['./', 'index.html', 'manifest.json', 'js/app.js', 'js/lib.js', 'js/i18n.js', 'js/geo.js', 'js/photo.js', 'js/version.js', 'js/ai.js', 'js/airports.js', 'js/extras.js', 'js/firebase-config.js', 'icons/icon-192.png', 'icons/icon-512.png'];
// Live data / auth / AI calls must never be served from this cache.
const BYPASS = /(places\.googleapis\.com|firestore\.googleapis\.com|open-meteo\.com|open\.er-api\.com|identitytoolkit|securetoken|googleapis\.com\/identitytoolkit|nominatim|router\.project-osrm\.org|wikipedia\.org\/w\/api|commons\.wikimedia\.org\/w\/api|api\.microlink\.io|api\.anthropic\.com|api\.openai\.com|generativelanguage|accounts\.google\.com|maps\.googleapis\.com|maps\.gstatic\.com|mts[0-9]?\.googleapis\.com|khms[0-9]?\.google\.com|firebaseapp\.com\/__\/auth)/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || BYPASS.test(r.url)) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(r, { ignoreSearch: r.mode === 'navigate' });
      const net = fetch(r, new URL(r.url).origin === location.origin ? { cache: 'no-cache' } : undefined).then((res) => { if (res && (res.ok || res.type === 'opaque')) c.put(r, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })
  );
});
