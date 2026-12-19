import { expect, test } from '@playwright/test';
import { Pool } from 'pg';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { validateE2ETargets } from '../database-target';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import {
  assertE2EDisposableIsolation,
  resolveAuthenticatedE2EIdentity,
  closeE2EDatabase,
} from '../fixtures/database';

const database = new Pool({ connectionString: validateE2ETargets(process.env).databaseUrl });
test.afterAll(async () => {
  await database.end();
  await closeE2EDatabase();
});

test('mobile receipt review commits food, purchases and costs atomically, with duplicate protection and isolation', async ({
  page,
  browser,
}) => {
  await assertE2EDisposableIsolation(database);
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'receipt-import');
  const identity = await resolveAuthenticatedE2EIdentity(page);
  expect(
    (
      await page.request.put('/api/profile', {
        data: { level: 'Intermedio', availableTimeMinutes: 30, onboardingCompleted: true },
      })
    ).ok()
  ).toBe(true);
  expect(
    (
      await page.request.put('/api/shopping-list/budget', {
        data: { weekly: '50000', monthly: '200000', currency: 'ARS', timeZone: 'UTC' },
      })
    ).ok()
  ).toBe(true);
  const date = new Date().toISOString().slice(0, 10);
  const draft = {
    merchant: 'Mercado de prueba',
    number: '0001-00000421',
    date,
    currency: 'ARS',
    total: '3500.00',
    lines: [
      {
        name: 'Arroz de prueba',
        quantity: '1',
        unit: 'kg',
        amount: '2000',
        itemKind: 'food',
      },
      {
        name: 'Tomates de prueba',
        quantity: '0.75',
        unit: 'kg',
        amount: '1000',
        itemKind: 'food',
      },
      {
        name: 'Jabón de prueba',
        quantity: '1',
        unit: 'unidad',
        amount: '500',
        itemKind: 'household',
      },
    ],
  };
  const imageHash = 'c'.repeat(64);
  const confirmed = { ...draft, imageHash, timeZone: 'UTC', reviewed: true };
  const counts = async () => ({
    stock: Number(
      (
        await database.query<{ count: string }>(
          'select count(*) from public.recipe_inventory_items where tenant_id=$1',
          [identity.tenantId]
        )
      ).rows[0].count
    ),
    movements: Number(
      (
        await database.query<{ count: string }>(
          'select count(*) from public.inventory_movements where tenant_id=$1',
          [identity.tenantId]
        )
      ).rows[0].count
    ),
  });
  const before = await counts();
  expect(
    (
      await page.request.post('/api/shopping-list/receipt/confirm', {
        data: { ...confirmed, total: '3499.99' },
      })
    ).status()
  ).toBe(400);
  expect(await counts()).toEqual(before);
  // The only mocked network boundary is paid image recognition; confirmation, RLS,
  // financial reads, inventory creation and concurrency use the real isolated database.
  let scans = 0;
  let releaseScan: (() => void) | undefined;
  await page.route('**/api/shopping-list/receipt/scan', async (route) => {
    scans++;
    expect(route.request().headers()['content-type']).toBe('image/jpeg');
    if (scans === 1) {
      await route.fulfill({
        status: 422,
        json: {
          code: 'invalid_document',
          error:
            'La imagen no parece un ticket de supermercado con productos identificables. Elige una factura válida.',
        },
      });
      return;
    }
    await new Promise<void>((resolve) => {
      releaseScan = resolve;
    });
    await route.fulfill({
      json: {
        draft: {
          ...draft,
          number: null,
          lines: draft.lines.map((line, index) =>
            index === 0 ? { ...line, quantity: null } : line
          ),
        },
        imageHash,
      },
    });
  });
  await page.goto('/shopping-list');
  const capture = process.env.CC_RECEIPT_CAPTURE_DIR;
  if (capture) {
    await mkdir(capture, { recursive: true });
    await page.screenshot({ path: join(capture, 'compras-mobile.png'), fullPage: true });
  }
  await page.getByRole('button', { name: /Escanear factura/ }).click();
  const scanner = page.getByRole('region', { name: 'Escanear factura del supermercado' });
  await expect(scanner.getByRole('button', { name: 'Tomar foto' })).toBeVisible();
  if (capture)
    await page.screenshot({ path: join(capture, 'escanear-mobile.png'), fullPage: true });
  const png = await page.evaluate((d) => {
    const canvas = document.createElement('canvas');
    canvas.width = 500;
    canvas.height = 650;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 500, 650);
    ctx.fillStyle = '#111';
    ctx.font = '22px monospace';
    const lines = [
      'MERCADO DE PRUEBA',
      'TICKET FICTICIO',
      '0001-00000421',
      d,
      '----------------------------',
      'ARROZ 1 KG           2000,00',
      'TOMATES 0.75 KG      1000,00',
      'JABON                 500,00',
      '----------------------------',
      'TOTAL ARS            3500,00',
      'SIN VALIDEZ FISCAL',
    ];
    lines.forEach((line, i) => ctx.fillText(line, 22, 40 + i * 48));
    return canvas.toDataURL('image/png').split(',')[1];
  }, date);
  await scanner
    .locator('input[type=file]')
    .last()
    .setInputFiles({
      name: 'ticket-prueba.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64'),
    });
  await scanner.getByRole('button', { name: 'Leer factura' }).click();
  await expect(scanner.getByRole('alert')).toContainText('La imagen no parece un ticket');
  if (capture) await page.screenshot({ path: join(capture, 'documento-invalido.png') });
  expect(await counts()).toEqual(before);
  await scanner.getByRole('button', { name: 'Leer factura' }).click();
  await expect(scanner.getByRole('button', { name: 'Cancelar lectura' })).toBeVisible();
  await expect(scanner.locator('[class*="scanBeam"]')).toBeVisible();
  await expect.poll(() => typeof releaseScan).toBe('function');
  if (capture) await page.screenshot({ path: join(capture, 'leyendo-factura.png') });
  releaseScan?.();
  await expect(scanner.getByRole('heading', { name: 'Revisa los datos detectados' })).toBeVisible();
  expect(scans).toBe(2);
  await expect(scanner.getByText(/2 campos por revisar/)).toBeVisible();
  await expect(
    scanner.getByRole('textbox', { name: 'Número completo de factura' })
  ).toHaveAttribute('aria-invalid', 'true');
  await expect(scanner.getByRole('textbox', { name: 'Cantidad' })).toHaveAttribute(
    'aria-invalid',
    'true'
  );
  if (capture)
    await page.screenshot({ path: join(capture, 'campos-pendientes.png'), fullPage: true });
  await scanner.getByRole('textbox', { name: 'Número completo de factura' }).fill(draft.number);
  await scanner.getByRole('textbox', { name: 'Cantidad' }).fill('1');
  await expect(scanner.getByText(/Datos completos/)).toBeVisible();
  await scanner.getByRole('button', { name: 'Cerrar edición de Arroz de prueba' }).click();
  expect(await counts()).toEqual(before);
  const confirm = scanner.getByRole('button', { name: 'Confirmar e ingresar a tus despensas' });
  await expect(confirm).toBeDisabled();
  await expect(scanner.getByText('3 productos para ingresar')).toBeVisible();
  await expect(scanner.getByText('2 alimentos · 1 productos del hogar')).toBeVisible();
  await expect(scanner.getByText('ARS 3500.00', { exact: true })).toBeVisible();
  await expect(scanner.getByRole('textbox', { name: 'Nombre del producto' })).toHaveCount(0);
  await scanner.getByRole('button', { name: 'Editar Arroz de prueba' }).click();
  await expect(scanner.getByRole('textbox', { name: 'Nombre del producto' })).toHaveValue(
    'Arroz de prueba'
  );
  await scanner.getByRole('button', { name: 'Cerrar edición de Arroz de prueba' }).click();
  await expect(scanner.getByRole('textbox', { name: 'Nombre del producto' })).toHaveCount(0);

  if (capture)
    await page.screenshot({ path: join(capture, 'revision-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await scanner.getByRole('checkbox', { name: /He revisado el ticket/ }).check();
  await scanner.getByRole('textbox', { name: 'Total pagado en la factura' }).fill('3501');
  await expect(confirm).toBeDisabled();
  await scanner.getByRole('textbox', { name: 'Total pagado en la factura' }).fill('3500');
  await scanner.getByRole('checkbox', { name: /He revisado el ticket/ }).check();
  await confirm.click();
  await expect(scanner.getByRole('heading', { name: 'Factura registrada' })).toBeVisible();
  await expect(
    scanner.getByText('3 productos ingresados en tus despensas y gastos.')
  ).toBeVisible();
  if (capture)
    await page.screenshot({ path: join(capture, 'confirmada-mobile.png'), fullPage: true });
  expect(await counts()).toEqual({ stock: before.stock + 3, movements: before.movements + 3 });
  const rows = await database.query(
    'select ingredient_name,quantity,unit,purchase_location,item_kind from public.recipe_inventory_items where tenant_id=$1 and ingredient_name like $2 order by ingredient_name',
    [identity.tenantId, '% de prueba']
  );
  expect(rows.rows).toEqual([
    {
      ingredient_name: 'Arroz de prueba',
      quantity: '1',
      unit: 'kg',
      purchase_location: draft.merchant,
      item_kind: 'food',
    },
    {
      ingredient_name: 'Jabón de prueba',
      quantity: '1',
      unit: 'unidad',
      purchase_location: draft.merchant,
      item_kind: 'household',
    },
    {
      ingredient_name: 'Tomates de prueba',
      quantity: '0.75',
      unit: 'kg',
      purchase_location: draft.merchant,
      item_kind: 'food',
    },
  ]);
  const foodInventory = await page.request.get('/api/inventory');
  expect(foodInventory.ok()).toBe(true);
  const foodPantry = (await foodInventory.json()) as { items: { ingredient_name: string }[] };
  expect(foodPantry.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ingredient_name: 'Arroz de prueba' }),
      expect.objectContaining({ ingredient_name: 'Tomates de prueba' }),
    ])
  );
  expect(foodPantry.items).not.toContainEqual(
    expect.objectContaining({ ingredient_name: 'Jabón de prueba' })
  );
  const spend = await page.request.get(
    '/api/shopping-list/monthly-spend?month=' + date.slice(0, 7) + '&timeZone=UTC'
  );
  expect(spend.ok()).toBe(true);
  expect(await spend.json()).toMatchObject({
    covered: 3,
    total: 3,
    subtotals: [{ currency: 'ARS', amount: '3500.00' }],
  });
  const budget = await page.request.get('/api/shopping-list/budget-spend?timeZone=UTC');
  expect(await budget.json()).toMatchObject({
    monthlySpend: { covered: 2, total: 2, subtotals: [{ currency: 'ARS', amount: '3000.00' }] },
  });
  const householdSpend = await page.request.get(
    '/api/shopping-list/household-spend?month=' + date.slice(0, 7) + '&timeZone=UTC'
  );
  expect(householdSpend.ok()).toBe(true);
  expect(await householdSpend.json()).toMatchObject({
    covered: 1,
    total: 1,
    subtotals: [{ currency: 'ARS', amount: '500.00' }],
  });
  const price = await page.request.get(
    '/api/shopping-list/price-history?ingredient=' + encodeURIComponent('Arroz de prueba')
  );
  expect(await price.json()).toMatchObject({
    entries: [{ quantity: '1', unit: 'kg', paid: { currency: 'ARS', amount: '2000.00' } }],
  });
  const list = await page.request.get('/api/shopping-list');
  expect(await list.json()).toMatchObject({
    items: expect.arrayContaining([
      expect.objectContaining({
        source: 'receipt',
        status: 'purchased',
        ingredient_name: 'Arroz de prueba',
        purchase_price: { currency: 'ARS', amount: '2000.00' },
      }),
    ]),
  });
  expect(
    (await page.request.post('/api/shopping-list/receipt/confirm', { data: confirmed })).status()
  ).toBe(409);
  expect(
    (
      await page.request.post('/api/shopping-list/receipt/confirm', {
        data: { ...confirmed, imageHash: 'd'.repeat(64) },
      })
    ).status()
  ).toBe(409);
  // A second legitimate ticket is submitted twice concurrently.
  const previousMonthDate = new Date(
    Date.UTC(new Date(date).getUTCFullYear(), new Date(date).getUTCMonth() - 1, 15)
  )
    .toISOString()
    .slice(0, 10);
  const second = {
    ...confirmed,
    date: previousMonthDate,
    number: '0001-00000422',
    imageHash: 'e'.repeat(64),
  };
  const concurrent = await Promise.all([
    page.request.post('/api/shopping-list/receipt/confirm', { data: second }),
    page.request.post('/api/shopping-list/receipt/confirm', { data: second }),
  ]);
  expect(concurrent.map((r) => r.status()).sort()).toEqual([201, 409]);
  expect(await counts()).toEqual({ stock: before.stock + 6, movements: before.movements + 6 });
  expect(
    await (
      await page.request.get(
        '/api/shopping-list/monthly-spend?month=' + previousMonthDate.slice(0, 7) + '&timeZone=UTC'
      )
    ).json()
  ).toMatchObject({ total: 3, subtotals: [{ currency: 'ARS', amount: '3500.00' }] });
  expect(
    await (
      await page.request.get(
        '/api/shopping-list/monthly-spend?month=' + date.slice(0, 7) + '&timeZone=UTC'
      )
    ).json()
  ).toMatchObject({ total: 3, subtotals: [{ currency: 'ARS', amount: '3500.00' }] });

  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const otherPage = await other.newPage();
    await signupIsolatedE2EUser(otherPage, 'receipt-other');
    expect(
      await (
        await otherPage.request.get(
          '/api/shopping-list/monthly-spend?month=' + date.slice(0, 7) + '&timeZone=UTC'
        )
      ).json()
    ).toMatchObject({ total: 0, subtotals: [] });
    expect(
      (
        await otherPage.request.post('/api/shopping-list/receipt/confirm', { data: confirmed })
      ).status()
    ).toBe(201);
  } finally {
    await other.close();
  }
});
