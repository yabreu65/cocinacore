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
// Public, versioned assets only. No account or shopping data enters this cache.
const SMART_CACHE = 'cc-smartmeasure-offline-v1-d1b1f102a685';
const SMART_ASSETS = [
  '/smartmeasure-offline.html', '/smartmeasure-offline.css',
  '/smartmeasure-offline-engine.js', '/smartmeasure-offline.js',
];
async function prepareSmartMeasure() {
  const cache = await caches.open(SMART_CACHE);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    await cache.addAll(SMART_ASSETS.map(path => new Request(path, {
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal,
    })));
  } finally {
    clearTimeout(timeout);
  }
  // Keep the previous complete version until the replacement is fully cached.
  for (const name of await caches.keys())
    if (name.startsWith('cc-smartmeasure-offline-') && name !== SMART_CACHE)
      await caches.delete(name);
}
async function matchSmartAsset(path) {
  const current = await caches.match(path, { cacheName: SMART_CACHE });
  if (current) return current;
  for (const name of (await caches.keys()).reverse()) {
    if (name.startsWith('cc-smartmeasure-offline-') && name !== SMART_CACHE) {
      const previous = await caches.match(path, { cacheName: name });
      if (previous) return previous;
    }
  }
  return undefined;
}
const AUTH = new Set(['/api/auth/login', '/api/auth/signup', '/api/auth/logout']);
self.addEventListener('install', (event) => event.waitUntil((async () => {
  const previous = (await caches.keys()).some(name =>
    name.startsWith('cc-smartmeasure-offline-') && name !== SMART_CACHE);
  if (previous) {
    try { await prepareSmartMeasure(); } catch {}
  }
  await self.skipWaiting();
})()));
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
          let smartMeasure = false;
          try { await prepareSmartMeasure(); smartMeasure = true; } catch {}
          port?.postMessage({ ok: true, smartMeasure });
        } catch {
          port?.postMessage({ ok: false });
        }
      })()
    );
  }
  if (event.data?.type === 'PREPARE_OFFLINE_SMARTMEASURE')
    event.waitUntil((async () => {
      try { await prepareSmartMeasure(); port?.postMessage({ ok: true }); }
      catch { port?.postMessage({ ok: false }); }
    })());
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
  if (SMART_ASSETS.includes(url.pathname) && url.search === '') {
    event.respondWith((async () => {
      const cached = await matchSmartAsset(url.pathname);
      if (cached) return cached;
      try { return await fetch(req, { cache: 'no-store' }); }
      catch { return new Response('Prepará las medidas inteligentes cuando tengas conexión.', { status: 503 }); }
    })());
    return;
  }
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
          ((await matchSmartAsset('/smartmeasure-offline.html'))
            ? '<p><a href="/smartmeasure-offline.html">Abrir Medidas inteligentes sin conexión</a></p>' : '') +
          '<p><a href="/app">Volver a intentar</a></p></body></html>',
        {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        }
      );
    })
  );
});
