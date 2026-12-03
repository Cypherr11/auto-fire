// AUTO FIRE offline cache: after the first visit, 3D models + the 3D engine load from the phone,
// so a match only uses data for the game itself (positions, shots), not re-downloading files.
const CACHE = 'autofire-v14a';
const CORE = ['/', '/index.html', '/style.css', '/game.js', '/audio.js', '/voice.js', '/settings.js', '/shared/world.js', '/shared/sim.js', '/manifest.webmanifest',
  '/models/soldier.glb', '/models/enemy.glb', '/models/hazmat.glb', '/models/pistol.glb', '/models/smg.glb', '/models/shotgun.glb', '/models/rifle.glb', '/models/sniper.glb'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname === '/ws' || url.pathname === '/healthz' || url.pathname.startsWith('/api/')) return;
  const heavy = url.pathname.endsWith('.glb') || url.pathname.endsWith('.jpg') || url.hostname === 'cdn.jsdelivr.net';
  if (heavy) { // cache first: big files that never change
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })));
  } else { // network first so updates arrive; fall back to cache when offline / bad network
    e.respondWith(fetch(e.request).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; }).catch(() => caches.match(e.request)));
  }
});
