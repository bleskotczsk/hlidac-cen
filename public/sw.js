const V = 'hc-27', ZNACKA = new URL(location.href).searchParams.get('v') ?? V;
// Bez en.js: angličtinu má uloženou jen ten, kdo ji používá
const TEXTY = ['/style.css', '/app.js', '/api.js', '/cena.js', '/graf.js', '/obrazky.js', '/varianty.js', '/oddeleni.js', '/filtr.js', '/jazyk.js', '/vzhled.js'], STALE = ['/archivo-latin.woff2', '/archivo-latin-ext.woff2', '/ikona.svg', '/ikona-192.png', '/manifest.webmanifest'];
/** Soubor patří k verzi, o kterou si stránka řekla. Kdyby mezitím naběhla nová, uložili bychom ji pod starou značkou. */
const sedi = (r, v) => r.ok && r.headers.get('x-web') === v;
// Tytéž soubory má prohlížeč už stažené ze stránky, bere je proto ze své mezipaměti a po síti nejdou podruhé
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => Promise.all([
  ...TEXTY.map(async u => { const a = `${u}?v=${ZNACKA}`, r = await fetch(a); if (!sedi(r, ZNACKA)) throw new Error(u); await c.put(a, r); }),
  ...STALE.map(async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); await c.put(u, r); }),
  fetch('/', { cache: 'no-cache' }).then(async r => { if (!sedi(r, ZNACKA)) throw new Error('/'); await c.put('/', r); }),
])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
/** Úvodní stránku ukážeme z uložené kopie hned a novou si na pozadí stáhneme na příště. Že na serveru běží nová verze, pozná aplikace z první odpovědi a načte se znovu. */
async function stranka(e) {
  const c = await caches.open(V), mam = await c.match('/');
  const sit = fetch(e.request).then(async r => { if (r.ok && r.headers.get('x-web')) await c.put('/', r.clone()); return r; });
  if (!mam) return sit;
  e.waitUntil(sit.catch(() => {})); return mam;
}
async function ulozeny(e, u) {
  const v = u.searchParams.get('v'), klic = v ? u.pathname + '?v=' + v : u.pathname, c = await caches.open(V), mam = await c.match(klic); if (mam) return mam;
  const r = await fetch(e.request); if (v ? sedi(r, v) : r.ok) e.waitUntil(c.put(klic, r.clone()));
  return r;
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (u.pathname === '/') e.respondWith(stranka(e));
  else if (u.searchParams.has('v') ? /^\/[a-z]+\.(js|css)$/.test(u.pathname) && u.pathname !== '/sw.js' : STALE.includes(u.pathname)) e.respondWith(ulozeny(e, u));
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
