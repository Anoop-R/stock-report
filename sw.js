/* Keeps a copy of the app on this computer so it opens without internet.
   Pages: network first (picks up updates), saved copy when offline. Script/style files: saved copy first. */
const CACHE = 'stock-app-v2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './favicon.png'];

const assetsIn = (html) => Array.from(new Set((html.match(/\.\/assets\/[^"')\s]+/g) || [])));

async function saveVersion(html) {
  const c = await caches.open(CACHE);
  let want = assetsIn(html);
  try { const r = await fetch('./asset-list.json', { cache: 'no-store' }); if (r.ok) want = Array.from(new Set([...want, ...(await r.json())])); } catch (e) { /* offline */ }
  await Promise.all(want.map(async (u) => { if (!(await c.match(u))) { try { const r = await fetch(u); if (r.ok) await c.put(u, r); } catch (e) { /* offline */ } } }));
  // remove files from older versions
  const keep = new Set(want.map((u) => new URL(u, self.registration.scope).href));
  for (const req of await c.keys()) if (req.url.includes('/assets/') && !keep.has(req.url)) await c.delete(req);
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL);
    const html = await (await c.match('./index.html')).text();
    await saveVersion(html);
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const r = await fetch(req, { cache: 'no-store' });
        if (r.ok) {
          const copy = r.clone();
          e.waitUntil((async () => { const html = await copy.clone().text(); await c.put('./index.html', copy); await saveVersion(html); })());
        }
        return r;
      } catch (err) {
        return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
      }
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const r = await fetch(req);
    if (r.ok && new URL(req.url).pathname.includes('/assets/')) c.put(req, r.clone());
    return r;
  })());
});
