// Service worker: lets Tasbih open offline. Network-first so new versions show up straight away.
const CACHE = 'tasbih-v4';
const SHELL = [
  './', 'index.html', 'manifest.json', 'css/app.css',
  'js/main.js', 'js/ui/dom.js', 'js/ui/sheets.js', 'js/ui/calibrate.js',
  'js/core/store.js', 'js/core/glossary.js', 'js/core/engine.js', 'js/core/features.js', 'js/core/level.js', 'js/core/spotter.js', 'js/core/calibration.js',
  'js/audio/mic.js', 'js/audio/capture-worklet.js', 'js/platform/platform.js',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/apple-touch-icon.png',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
