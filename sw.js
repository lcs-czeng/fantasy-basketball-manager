// Keeps the app itself available offline. Always tries the network first, so updates arrive at once.
const CACHE = 'app-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); } return r; }).catch(async () => (await caches.match(e.request)) || (e.request.mode === 'navigate' && await caches.match('./')) || Response.error()));
});

self.addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch { /* still has to show something */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Fantasy', { body: m.body || 'Open the app for details.', tag: m.tag, icon: 'icons/icon-192.png', data: { open: m.open } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const open = e.notification.data?.open || 'Matchup';
  e.waitUntil(clients.matchAll({ type: 'window' }).then(async list => { const w = list[0]; if (!w) return clients.openWindow(`./#${open}`); w.postMessage({ open }); return w.focus(); }));
});
