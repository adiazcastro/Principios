const VERSION = 'principios-v7';
const SHELL = ['./', 'index.html', 'styles.css', 'dots.js', 'app.js', 'manifest.webmanifest', 'fonts/outfit.woff2', 'fonts/ptsans-400.woff2', 'fonts/ptsans-700.woff2', 'fonts/quicksand.woff2', 'fonts/bitcount.woff2', 'img/circle-and-dots.svg',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'data/index.json', 'data/heuristics-nielsen.json', 'data/principios-ui.json', 'data/patrones-ui.json', 'data/componentes-ui.json', 'data/accesibilidad.json', 'data/ia-ux.json', 'data/laws-ux.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // El mazo se actualiza primero desde la red; si no hay conexión, usa lo guardado.
  if (url.pathname.includes('/data/')) {
    e.respondWith(fetch(req).then((r) => { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); return r; }).catch(() => caches.match(req)));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); return r; })));
});
