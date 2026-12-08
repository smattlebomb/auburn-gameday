// Service worker: app shell (precache) + images (runtime, cache-first). API JSON is mirrored by the page into the Cache API ("ag-data-v1").
const VERSION = 'ag-shell-v5';
const IMG = 'ag-img-v5';
const SHELL = ['./', 'index.html', 'css/styles.css', 'js/app.js', 'js/api.js', 'js/stats.js', 'js/ui.js', 'js/charts.js', 'js/game.js', 'js/odds.js', 'js/roster.js', 'js/depth-data.js', 'js/pstats.js', 'js/statsui.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ag-shell-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trim(cache, max) { const ks = await cache.keys(); if (ks.length > max) await Promise.all(ks.slice(0, ks.length - max).map(k => cache.delete(k))); }

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // shell: stale-while-revalidate, navigations fall back to index.html offline
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      const hit = await c.match(req, { ignoreSearch: true });
      const fetching = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
      if (hit) { e.waitUntil(fetching); return hit; }
      const r = await fetching; if (r) return r;
      if (req.mode === 'navigate') return (await c.match('index.html')) || Response.error();
      return Response.error();
    })());
    return;
  }
  if (url.hostname === 'a.espncdn.com') {
    e.respondWith((async () => {
      const c = await caches.open(IMG);
      const hit = await c.match(req);
      if (hit) return hit;
      try { const r = await fetch(req); if (r.ok || r.type === 'opaque') { c.put(req, r.clone()).then(() => trim(c, 500)); } return r; }
      catch { return hit || Response.error(); }
    })());
  }
});
