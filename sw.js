/* Colorín (iPhone / navegador): guarda la app en el teléfono para que abra sin internet.
   Los datos y fotos NO pasan por aquí: viven en IndexedDB. Al publicar una versión nueva,
   build.py cambia VERSION y el teléfono descarga los archivos nuevos. */
const VERSION = 'colorin-1.6-7';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/web-bridge.js', './js/chars.js', './js/store.js', './js/art.js', './js/app.js', './js/studio.js', './js/learn.js', './js/frases.js', './js/review.js', './js/editor.js',
  './fonts/Nunito-Variable.ttf', './fonts/Fredoka-Variable.ttf',
  './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.indexOf('colorin-') === 0 && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(cache =>
      cache.match(req, { ignoreSearch: true }).then(hit => {
        if (hit) return hit;
        return fetch(req).then(res => {
          if (res.ok && res.type === 'basic') cache.put(req, res.clone());
          return res;
        }).catch(() => (req.mode === 'navigate' ? cache.match('./index.html') : Response.error()));
      })
    )
  );
});
