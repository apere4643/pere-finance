const CACHE = 'budtracker-v5';
const ASSETS = ['./', './index.html', './app.js', './styles.css', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png', './vendor/xlsx.mini.min.js'];
// Receipt-reading files (vendor/tesseract/...) are large, so they are cached the first time a receipt is scanned.
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const ks = await caches.keys(); const hadOld = ks.some(k => k !== CACHE);
    await Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
    // Updating from an older version: reload open app windows once so they show the new version straight away.
    if (hadOld) { const cs = await self.clients.matchAll({ type: 'window' }); await Promise.all(cs.map(c => c.navigate(c.url).catch(() => {}))); }
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url); if (url.origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => {
    const net = fetch(req).then(res => { if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; }).catch(() => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
    return hit ? (e.waitUntil(net.catch(() => {})), hit) : net;
  }));
});
