/* Network-only worker. Never cache authenticated pages, APIs, recipes, or shopping data. */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request, { cache: 'no-store' }).catch(() => new Response(
    '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CocinaCore sin conexión</title></head><body style="font-family:system-ui;padding:24px"><h1>Sin conexión</h1><p>CocinaCore necesita internet para mostrar tus datos y registrar compras. No se realizó ninguna operación.</p><p><a href="/app">Volver a intentar</a></p></body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )));
});
