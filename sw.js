/* Keeps the whole app on the phone so it opens with no signal.
 * Change VERSION with every release, or phones keep the old files. */
const VERSION = 'logbook-0.1.0';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'vendor/jsQR.js',
  'js/app.js', 'js/form.js', 'js/position.js', 'js/schema.js', 'js/setup.js', 'js/store.js', 'js/sync.js', 'js/time.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Only this app's caches: other apps on the same github.io address have their own.
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('logbook-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION)
    .then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});
