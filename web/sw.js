// Service worker de HBMol: red primero, con respaldo de caché si la red falla
// o tarda demasiado. Las llamadas a Apps Script (otro origen) no se cachean.
const CACHE = 'hbmol-web-v4';
const ASSETS = ['./', './index.html', './consulta.html', './informes.js', './logo-colegio.jpg', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];
const TIMEOUT_MS = 3000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(new Promise(resolve => {
    let listo = false;
    const timer = setTimeout(() => {
      if (listo) return; listo = true;
      caches.match(e.request).then(c => resolve(c || caches.match('./index.html')));
    }, TIMEOUT_MS);
    fetch(e.request, { cache: 'no-store' }).then(res => {
      if (res.ok) caches.open(CACHE).then(c => c.put(e.request, res.clone()));
      if (listo) return; listo = true; clearTimeout(timer); resolve(res);
    }).catch(() => {
      if (listo) return; listo = true; clearTimeout(timer);
      caches.match(e.request).then(c => resolve(c || caches.match('./index.html')));
    });
  }));
});
