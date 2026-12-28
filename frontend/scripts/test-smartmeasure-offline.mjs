import http from 'node:http';
import { createReadStream } from 'node:fs';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

// This server serves only public test assets. It never connects to an application database.
const root = new URL('../public/', import.meta.url);
const allowed = new Set([
  'cocinacore-sw.js',
  'offline-shopping-store.js',
  'offline-shopping.html',
  'offline-shopping.css',
  'offline-shopping.js',
  'smartmeasure-offline.html',
  'smartmeasure-offline.css',
  'smartmeasure-offline-engine.js',
  'smartmeasure-offline.js',
]);
const types = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://127.0.0.1').pathname.slice(1);
  if (req.method !== 'GET' || !allowed.has(name)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    'Content-Type': types[extname(name)],
    'Cache-Control': 'no-store',
    'Service-Worker-Allowed': '/',
  });
  createReadStream(new URL(name, root)).pipe(res);
});
await new Promise((resolve, reject) =>
  server.listen(0, '127.0.0.1', resolve).once('error', reject)
);
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base + '/smartmeasure-offline.html');
  await page.getByRole('button', { name: 'Preparar uso sin conexión' }).click();
  await page.getByText('Las medidas inteligentes están preparadas', { exact: false }).waitFor();
  const shopping = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = (event) => resolve(event.data);
      registration.active.postMessage({ type: 'PREPARE_OFFLINE_SHOPPING' }, [channel.port2]);
    });
  });
  assert.equal(shopping.ok, true);
  assert.equal(shopping.smartMeasure, true);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Sin conexión', { exact: true }).waitFor();
  await page.locator('#query').fill('harina de trigo');
  await page.locator('#food').selectOption({ index: 1 });
  await page.locator('#portion').selectOption({ index: 1 });
  assert.match(await page.locator('#result').innerText(), /≈ .* g/);
  await page.locator('#profile').selectOption('australian-kitchen');
  await page.locator('#direction').selectOption('reverse');
  await page.locator('#amount').fill('100');
  assert.match(await page.locator('#result').innerText(), /≈ /);
  await page.locator('#mode').selectOption('filled');
  await page.locator('#spoon-food').selectOption('flour');
  await page.locator('#fill').selectOption('heaped');
  await page.locator('#direction').selectOption('forward');
  await page.locator('#amount').fill('1,5');
  assert.match(await page.locator('#result').innerText(), /22,5 g/);
  await page.locator('#personal').check();
  await page.locator('#grams').fill('8,5');
  assert.match(await page.locator('#result').innerText(), /12,75 g/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const cached = await page.evaluate(async () => {
    const name = (await caches.keys()).find(key => key.startsWith('cc-smartmeasure-offline-v1-'));
    if (!name) throw new Error('SmartMeasure cache missing');
    const cache = await caches.open(name);
    return (await cache.keys()).map((request) => new URL(request.url).pathname);
  });
  assert.equal(cached.length, 4);
  assert.ok(cached.every((path) => path.startsWith('/smartmeasure-offline')));
  assert.equal(overflow, false);
  assert.deepEqual(errors, []);
  await page.goto(base + '/shopping-list', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: 'Abrir Medidas inteligentes sin conexión' }).waitFor();
  console.log('SmartMeasure offline: Chromium móvil, recarga, conversiones, compras y caché PASS');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
