import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { signupIsolatedE2EUser } from '../fixtures/auth';
test('prepared shopping survives offline reload, records once on reconnection and clears at logout', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'offline-shopping');
  expect(
    (
      await page.request.put('/api/profile', {
        data: { level: 'Intermedio', availableTimeMinutes: 30, onboardingCompleted: true },
      })
    ).ok()
  ).toBe(true);
  const add = async (name: string, quantity: string) =>
    expect(
      (
        await page.request.post('/api/shopping-list', {
          data: { ingredientName: name, quantity, source: 'manual' },
        })
      ).status()
    ).toBe(201);
  await add('Arroz', '500 g');
  await add('Tomates', '300 g');
  await add('Huevos', '6 unidades');
  const capture = process.env.CC_OFFLINE_CAPTURE_DIR;
  const screenshot = async (name: string) => {
    if (capture) {
      await mkdir(capture, { recursive: true });
      await page.screenshot({ path: join(capture, name + '.png'), fullPage: true });
    }
  };
  page.on('dialog', (d) => void d.accept());
  await page.goto('/shopping-list');
  await expect(page.getByRole('link', { name: /Compras sin conexión/ })).toBeVisible();
  await page.getByRole('link', { name: /Compras sin conexión/ }).click();
  await expect(page.getByRole('heading', { name: 'Compras sin conexión' })).toBeVisible();
  await screenshot('preparar-mobile');
  await page.getByRole('button', { name: 'Preparar lista en este dispositivo' }).click();
  await expect(page.getByText('Lista y medidas inteligentes preparadas. Puedes abrirlas sin Internet.')).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByText('3 pendientes')).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    return Promise.all(
      names.map(async (name) =>
        (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname)
      )
    );
  });
  expect(cached.flat().sort()).toEqual(
    [
      '/offline-shopping.css',
      '/offline-shopping.html',
      '/offline-shopping.js',
      '/offline-shopping-store.js',
      '/smartmeasure-offline.html',
      '/smartmeasure-offline.css',
      '/smartmeasure-offline.js',
      '/smartmeasure-offline-engine.js',
    ].sort()
  );
  await context.setOffline(true);
  try {
    const calculator = await context.newPage();
    try {
      await calculator.goto('/smartmeasure-offline.html');
      await calculator.locator('#query').fill('harina de trigo');
      await calculator.locator('#food').selectOption({ index: 1 });
      await calculator.locator('#portion').selectOption({ index: 1 });
      await expect(calculator.locator('#result')).toContainText(' g');
      await calculator.reload();
      await expect(
        calculator.getByRole('heading', { name: 'Medidas inteligentes sin conexión' })
      ).toBeVisible();
    } finally {
      await calculator.close();
    }
    await page.goto('/shopping-list');
    await expect(page.getByRole('heading', { name: 'Compras sin conexión' })).toBeVisible();
    await expect(page.getByText('Sin conexión · modo supermercado')).toBeVisible();
    await expect(page).toHaveURL(/\/offline-shopping\.html$/);
    await page.getByRole('checkbox', { name: 'Arroz', exact: true }).check();
    await page.getByLabel('Cantidad comprada').fill('1');
    await page.getByLabel('Precio total (opcional)').fill('2500');
    await page.getByLabel('Moneda').selectOption('ARS');
    await expect(
      page.getByRole('button', { name: 'Guardar compras para sincronizar' })
    ).toBeDisabled();
    await screenshot('revision-mobile');
    await page.reload();
    await expect(page.getByRole('checkbox', { name: 'Arroz', exact: true })).toBeChecked();
    await expect(page.getByLabel('Precio total (opcional)')).toHaveValue('2500');
    await page.getByRole('checkbox', { name: /He revisado/ }).check();
    await page.getByRole('button', { name: 'Guardar compras para sincronizar' }).click();
    await expect(page.getByText('1 por sincronizar · 0 registradas')).toBeVisible();
    await screenshot('pendiente-mobile');
    await page.reload();
    await expect(page.getByText('1 por sincronizar · 0 registradas')).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
  await expect(page.getByText('0 por sincronizar · 1 registradas')).toBeVisible({ timeout: 30000 });
  await screenshot('sincronizada-mobile');
  const list = (await (await page.request.get('/api/shopping-list')).json()) as {
    items: {
      ingredient_name: string;
      status: string;
      purchase_price?: { amount: string };
      transfer_inventory_item_id: string | null;
    }[];
  };
  expect(
    list.items.filter((r) => r.ingredient_name === 'Arroz' && r.status === 'purchased')
  ).toHaveLength(1);
  expect(list.items.find((r) => r.ingredient_name === 'Arroz')).toMatchObject({
    purchase_price: { amount: '2500.00' },
    transfer_inventory_item_id: expect.any(String),
  });
  expect(list.items.filter((r) => r.status === 'pending')).toHaveLength(2);
  await page.evaluate(async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  });
  await expect(
    page.getByText('La sesión cambió. Abre de nuevo la lista de compras.')
  ).toBeVisible();
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByText('Tu lista, incluso sin señal')).toBeVisible();
    await expect(page.getByText('Tomates', { exact: true })).toHaveCount(0);
  } finally {
    await context.setOffline(false);
  }
});

test('offline API safely reconciles an exact retry and rejects other scopes or altered purchases', async ({
  page,
  browser,
}) => {
  await signupIsolatedE2EUser(page, 'offline-replay');
  expect(
    (
      await page.request.post('/api/shopping-list', {
        data: { ingredientName: 'Leche', quantity: '1 l', source: 'manual' },
      })
    ).status()
  ).toBe(201);
  const snapshotResponse = await page.request.get('/api/shopping-list/offline');
  expect(snapshotResponse.headers()['cache-control']).toContain('no-store');
  const snapshot = (await snapshotResponse.json()) as {
    scope: string;
    products: { key: string; rows: { id: string; ingredientName: string; quantity: string }[] }[];
  };
  const product = snapshot.products.find((p) => p.key === 'pending:leche')!;
  const data = {
    scope: snapshot.scope,
    purchase: {
      groupKey: product.key,
      rows: product.rows,
      actualQuantity: '1 l',
      purchasePrice: { amount: '1500', currency: 'ARS' },
    },
  };
  const send = () => page.request.post('/api/shopping-list/offline', { data });
  const results = await Promise.all([send(), send()]);
  expect(results.map((r) => r.status())).toEqual([200, 200]);
  const outcomes = await Promise.all(
    results.map(async (r) => ((await r.json()) as { status: string }).status)
  );
  expect(outcomes.sort()).toEqual(['already_confirmed', 'confirmed']);
  expect(
    (
      await page.request.post('/api/shopping-list/offline', {
        data: { ...data, purchase: { ...data.purchase, actualQuantity: '2 l' } },
      })
    ).status()
  ).toBe(409);
  expect(
    (
      await page.request.post('/api/shopping-list/offline', {
        data: { ...data, scope: 'b'.repeat(64) },
      })
    ).status()
  ).toBe(403);
  const inventory = (await (await page.request.get('/api/inventory')).json()) as {
    items: { ingredient_name: string; quantity: string }[];
  };
  expect(inventory.items.filter((r) => r.ingredient_name === 'Leche')).toHaveLength(1);
  const other = await browser.newContext({ baseURL: new URL(snapshotResponse.url()).origin });
  try {
    const p = await other.newPage();
    expect((await p.request.post('/api/shopping-list/offline', { data })).status()).toBe(401);
    await signupIsolatedE2EUser(p, 'offline-replay-other');
    expect((await p.request.post('/api/shopping-list/offline', { data })).status()).toBe(403);
  } finally {
    await other.close();
  }
});
