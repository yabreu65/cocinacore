/* Only a public, credential-free offline shopping shell is cacheable.
   Private lists are explicitly saved in IndexedDB, never in CacheStorage. */
importScripts('/offline-shopping-store.js');
const CACHE = 'cc-offline-shopping-shell-v1';
const SHELL = '/offline-shopping.html';
const ASSETS = [
  SHELL,
  '/offline-shopping.css',
  '/offline-shopping-store.js',
  '/offline-shopping.js',
];
const AUTH = new Set(['/api/auth/login', '/api/auth/signup', '/api/auth/logout']);
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('cc-offline-shopping-shell-') && name !== CACHE)
          await caches.delete(name);
      await self.clients.claim();
    })()
  )
);
self.addEventListener('message', (event) => {
  const port = event.ports[0];
  if (event.data?.type === 'PREPARE_OFFLINE_SHOPPING') {
    event.waitUntil(
      (async () => {
        try {
          const responses = await Promise.all(
            ASSETS.map(async (path) => {
              const response = await fetch(path, {
                credentials: 'omit',
                cache: 'no-store',
                redirect: 'error',
              });
              if (!response.ok) throw new Error('Shell unavailable');
              return [path, response];
            })
          );
          const cache = await caches.open(CACHE);
          await Promise.all(responses.map(([path, response]) => cache.put(path, response)));
          port?.postMessage({ ok: true });
        } catch {
          port?.postMessage({ ok: false });
        }
      })()
    );
  }
  if (event.data?.type === 'OFFLINE_PENDING_COUNT')
    event.waitUntil(
      (async () => {
        try {
          const state = await CCOfflineDB.read();
          port?.postMessage({ count: state.queue.length + Object.keys(state.drafts).length });
        } catch {
          port?.postMessage({ count: null });
        }
      })()
    );
});
self.addEventListener('fetch', (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.method === 'POST' && AUTH.has(url.pathname)) {
    event.respondWith(
      (async () => {
        const response = await fetch(req);
        if (response.ok) {
          try {
            await CCOfflineDB.clear();
          } catch {}
          for (const client of await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
          }))
            client.postMessage({ type: 'OFFLINE_SHOPPING_CLEARED' });
        }
        return response;
      })()
    );
    return;
  }
  if (req.method !== 'GET') return;
  if (ASSETS.includes(url.pathname) && url.search === '') {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(async () => {
        return (
          (await caches.match(url.pathname, { cacheName: CACHE })) ||
          new Response('Sin conexión', { status: 503 })
        );
      })
    );
    return;
  }
  if (req.mode !== 'navigate') return;
  // A fallback document must have its own canonical URL. In particular,
  // a reload of /shopping-list must not reuse the authenticated Next page.
  if (url.pathname === '/shopping-list' || url.pathname === '/shopping-list/') {
    event.respondWith(
      (async () => {
        const shell = await caches.match(SHELL, { cacheName: CACHE });
        if (shell && self.navigator.onLine === false)
          return Response.redirect(new URL(SHELL, self.location.origin).href, 302);
        try {
          return await fetch(req, { cache: 'no-store' });
        } catch {
          if (shell) return Response.redirect(new URL(SHELL, self.location.origin).href, 302);
          return new Response(
            '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin conexión</title><body style="font-family:system-ui;padding:24px"><h1>Sin conexión</h1><p>Prepara tu lista cuando tengas Internet. No se realizó ninguna operación.</p><p><a href="/app">Volver a intentar</a></p></body></html>',
            {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
            }
          );
        }
      })()
    );
    return;
  }
  event.respondWith(
    fetch(req, { cache: 'no-store' }).catch(async () => {
      const shell = await caches.match(SHELL, { cacheName: CACHE });
      return new Response(
        '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CocinaCore sin conexión</title></head><body style="font-family:system-ui;padding:24px"><h1>Sin conexión</h1><p>CocinaCore necesita internet para mostrar tus datos y registrar compras. No se realizó ninguna operación.</p>' +
          (shell
            ? '<p><a href="/offline-shopping.html">Abrir lista de compras guardada</a></p>'
            : '') +
          '<p><a href="/app">Volver a intentar</a></p></body></html>',
        {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        }
      );
    })
  );
});
