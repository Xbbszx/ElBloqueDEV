// Service worker mínimo: siempre va primero a la red, así nunca sirve versiones viejas.
// Solo si no hay conexión responde con lo guardado o con la página «sin conexión».
const CACHE = 'foropayos-offline-v1';
const OFFLINE = 'offline.html';
const SHELL = [OFFLINE, 'styles.css', 'forum.css', 'favicon.svg', 'fonts/bricolage.woff2', 'fonts/instrument.woff2', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  // Supabase y demás orígenes van directos: nunca se guardan datos del foro.
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).catch(async () => {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match(OFFLINE);
      return Response.error();
    }),
  );
});
