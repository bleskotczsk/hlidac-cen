const V = 'hc-24', ZNACKA = new URL(location.href).searchParams.get('v') ?? V, KOSTRA = ['/', '/style.css', '/app.js', '/api.js', '/cena.js', '/graf.js', '/obrazky.js', '/varianty.js', '/oddeleni.js', '/filtr.js', '/jazyk.js', '/en.js', '/vzhled.js', '/archivo-latin.woff2', '/archivo-latin-ext.woff2', '/ikona.svg', '/ikona-192.png', '/manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => Promise.all(KOSTRA.map(async u => { const r = await fetch(`${u}?v=${ZNACKA}`, { cache: 'reload' }); if (!r.ok) throw new Error(u); await c.put(u, r); }))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // Nejdřív síť, bez připojení uložená kostra
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && KOSTRA.includes(u.pathname)) { const k = r.clone(); e.waitUntil(caches.open(V).then(c => c.put(u.pathname, k))); }
    return r;
  }).catch(() => caches.match(u.pathname).then(r => r || Response.error())));
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { /* prázdná zpráva */ }
  e.waitUntil(self.registration.showNotification(d.nadpis || 'HlídačCen', { body: d.text, tag: d.tag, renotify: !!d.tag, icon: '/ikona-192.png', data: d.url || '/' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(async o => {
    if (o[0]) { await o[0].focus(); return o[0].navigate(e.notification.data).catch(() => {}); }
    return clients.openWindow(e.notification.data);
  }));
});
