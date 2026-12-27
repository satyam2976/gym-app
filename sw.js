// Keeps the app itself on the phone, so it opens without internet. The logs are not here: app.js saves those.
// After any change to the app, raise this number: phones fetch the new files only when this file changes.
const APP = 'gym-1';
const FILES = ['./', 'data.js', 'app.js', 'manifest.webmanifest', 'icon-180.png'];
const FONT = 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap'; // same address as in index.html

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(APP);
  await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  try { // the font is nice to have: without it the phone's own font is used
    const css = await fetch(FONT), text = await css.clone().text();
    await c.addAll([...text.matchAll(/\/\* latin(?:-ext)? \*\/[^}]*?url\(([^)]+)\)/g)].map(m => m[1]));
    await c.put(FONT, css);
  } catch { /* offline or blocked */ }
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== APP) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const r = e.request, { origin, hostname } = new URL(r.url);
  if (r.method !== 'GET' || (origin !== location.origin && !/^fonts\.(googleapis|gstatic)\.com$/.test(hostname))) return;
  e.respondWith(caches.match(r.mode === 'navigate' ? './' : r, { ignoreVary: true }).then(hit => hit || fetch(r)));
});
