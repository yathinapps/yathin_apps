/* Destin Time service worker.
   - App shell: network-first, cached copy when offline.
   - Map style, tilejson, sprites and fonts (small, few files): stale-while-revalidate.
   - Vector tiles: always from the network; only tiles the user chose to download
     ("Download this area") are served from the cache, and only when the network fails.
   - Everything else (search, routing, Overpass, AI, satellite) is never cached. */
const V = 'destin-shell-v1';
const MAP_CACHE = 'destin-map-v1';
const TILE_CACHE = 'destin-tiles-v1';
const SHELL = ['./', './index.html', './app.css', './app.js', './manifest.webmanifest',
  './icons/icon-32.png', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png'];
const CDN = ['https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js', 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await c.addAll(SHELL);
    await Promise.all(CDN.map(u => fetch(u, { mode: 'cors' }).then(r => r.ok && c.put(u, r)).catch(() => {})));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('destin-shell-') && k !== V) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function networkFirst(req, cacheName) {
  const c = await caches.open(cacheName);
  try {
    const r = await fetch(req);
    if (r.ok) c.put(req, r.clone());
    return r;
  } catch (err) {
    const m = await c.match(req, { ignoreSearch: true });
    if (m) return m;
    if (req.mode === 'navigate') { const i = await c.match('./index.html'); if (i) return i; }
    throw err;
  }
}
async function staleWhileRevalidate(req, cacheName) {
  const c = await caches.open(cacheName);
  const hit = await c.match(req);
  const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => null);
  return hit || (await net) || new Response('', { status: 504 });
}
const TILE_RE = /^https:\/\/tiles\.openfreemap\.org\/planet\/[^/]+\/(\d+)\/(\d+)\/(\d+)\.pbf/;
async function tile(req, m) {
  const key = `https://tiles.openfreemap.org/__offline/${m[1]}/${m[2]}/${m[3]}.pbf`;
  try {
    const r = await fetch(req);
    if (r.ok || r.status === 204) return r;
    throw new Error('bad');
  } catch (err) {
    const c = await caches.open(TILE_CACHE);
    const hit = await c.match(key);
    if (hit) return hit;
    return new Response(null, { status: 204 }); // empty tile, map keeps working offline
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (url.pathname.startsWith(new URL('./', self.registration.scope).pathname)) e.respondWith(networkFirst(req, V));
    return;
  }
  if (url.hostname === 'tiles.openfreemap.org') {
    const m = req.url.match(TILE_RE);
    if (m) return e.respondWith(tile(req, m));
    if (/^\/(styles|fonts|sprites)\//.test(url.pathname) || url.pathname === '/planet') return e.respondWith(staleWhileRevalidate(req, MAP_CACHE));
    return;
  }
  if (url.hostname === 'unpkg.com' || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    return e.respondWith(staleWhileRevalidate(req, V));
  }
  // search, routing, Overpass, AI, satellite and OSM raster: straight to the network, never cached
});
