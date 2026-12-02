import { test, expect } from '@playwright/test';
import { injectAuth } from '../fixtures/auth';

test('public install manifest and icons resolve without authentication', async ({ page }) => {
  const response = await page.request.get('/manifest.webmanifest');
  expect(response.status()).toBe(200);
  const manifest = await response.json() as { start_url: string; display: string; icons: { src: string; sizes: string }[] };
  expect(manifest.start_url).toBe('/app');
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.map((icon) => icon.sizes)).toEqual(['192x192', '512x512']);
  for (const icon of manifest.icons) {
    const result = await page.request.get(icon.src);
    expect(result.status()).toBe(200);
    expect(result.headers()['content-type']).toContain('image/png');
  }
  const worker = await page.request.get('/cocinacore-sw.js');
  expect(worker.status()).toBe(200);
  expect(worker.headers()['cache-control']).toContain('no-store');
});

test('profile keeps dietary safety visible and the PWA never caches private pages or queues offline purchases', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await injectAuth(page);
  await page.goto('/profile');
  await expect(page.getByRole('navigation', { name: 'Secciones del perfil' })).toBeVisible();
  await page.getByRole('button',{name:/^Alimentación y salud/}).click();
  await page.locator('summary').filter({hasText:'Alergias alimentarias'}).click();
  await expect(page.getByRole('button', { name: 'Maní (cacahuate)', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Frutos secos de árbol', exact: true })).toBeVisible();
  await page.getByRole('button',{name:'Configuración',exact:true}).click();
  await expect(page.getByRole('heading', { name: 'CocinaCore en tu teléfono' })).toBeVisible();
  await expect(page.getByText('Acceso de aplicación preparado.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await context.setOffline(true);
  try {
    const response = await page.goto('/shopping-list');
    expect(response?.status()).toBe(503);
    await expect(page.getByRole('heading', { name: 'Sin conexión' })).toBeVisible();
    await expect(page.getByText('No se realizó ninguna operación.', { exact: false })).toBeVisible();
    expect(await page.evaluate(() => caches.keys())).toEqual([]);
    expect(await page.evaluate(async () => {
      try { await fetch('/api/shopping-list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); return true; }
      catch { return false; }
    })).toBe(false);
  } finally {
    await context.setOffline(false);
  }
  await page.getByRole('link', { name: 'Volver a intentar' }).click();
  await expect(page).toHaveURL(/\/app$/);
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
});
