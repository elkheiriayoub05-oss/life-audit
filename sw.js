// Lets the app open without internet. Always tries the newest version first.
const CACHE = 'life-audit-1';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./","app.js","brain.js","chat.js","foods.js","icon-180.png","icon-192.png","icon-512.png","life-ui.js","life.js","local.js","logic.js","manifest.webmanifest","meals-ui.js","nutrition.js","prices.js","recipes.js","storage.js","store.js","style.css"]))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('life-audit-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try { const r = await fetch(e.request, { cache: 'no-cache' }); if (r.ok) await c.put(e.request, r.clone()); return r; } catch (err) { const old = await c.match(e.request, { ignoreSearch: true }); if (old) return old; throw err; }
  })());
});
