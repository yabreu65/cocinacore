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

const db = new Pool({ connectionString: validateE2ETargets(process.env).databaseUrl });
test.afterAll(async () => {
  await db.end();
  await closeE2EDatabase();
});
test('food photo mobile review registers only verified new lots, without purchase expenses', async ({
  page,
  browser,
}) => {
  await assertE2EDisposableIsolation(db);
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'food-photo');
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
      await page.request.post('/api/inventory', {
        data: { ingredientName: 'Huevo', quantity: '2', unit: 'unidad' },
      })
    ).status()
  ).toBe(201);
  const counts = async () => ({
    stock: Number(
      (
        await db.query<{ count: string }>(
          'select count(*) from public.recipe_inventory_items where tenant_id=$1',
          [identity.tenantId]
        )
      ).rows[0].count
    ),
    moves: Number(
      (
        await db.query<{ count: string }>(
          'select count(*) from public.inventory_movements where tenant_id=$1',
          [identity.tenantId]
        )
      ).rows[0].count
    ),
    purchases: Number(
      (
        await db.query<{ count: string }>(
          "select count(*) from public.inventory_movements where tenant_id=$1 and movement_type='purchase'",
          [identity.tenantId]
        )
      ).rows[0].count
    ),
  });
  const before = await counts();
  const imageHash = 'a'.repeat(64);
  const draft = {
    lines: [
      { name: 'Huevos', quantity: '6', unit: 'unidad', evidence: 'count' },
      { name: 'Tomate', quantity: null, unit: null, evidence: 'unknown' },
      { name: 'Arroz', quantity: '500', unit: 'g', evidence: 'label' },
    ],
  };
  let release: (() => void) | undefined;
  await page.route('**/api/inventory/photo/scan', async (route) => {
    expect(route.request().headers()['content-type']).toBe('image/jpeg');
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    await route.fulfill({ json: { draft, imageHash } });
  });
  await page.goto('/recipes/inventory');
  const capture = process.env.CC_FOOD_CAPTURE_DIR;
  const button = page.getByRole('button', { name: /Reconocer alimentos/ });
  await expect(button).toBeEnabled();
  if (capture) {
    await mkdir(capture, { recursive: true });
    await page.screenshot({ path: join(capture, 'despensa-mobile.png') });
  }
  await button.click();
  const scanner = page.getByRole('region', { name: 'Reconocer alimentos por fotografía' });
  await expect(scanner.getByRole('button', { name: 'Tomar foto' })).toBeVisible();
  if (capture) await page.screenshot({ path: join(capture, 'foto-mobile.png') });
  // Synthetic diagram, recognition mocked; real storage and auth below.
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 420;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f4ece1';
    ctx.fillRect(0, 0, 600, 420);
    ctx.fillStyle = '#f9f4d4';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(70 + i * 82, 80, 30, 42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#b92f29';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(80 + i * 80, 225, 35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(380, 160, 170, 205);
    ctx.fillStyle = '#214436';
    ctx.font = '24px sans-serif';
    ctx.fillText('ARROZ', 405, 245);
    ctx.fillText('500 g', 405, 280);
    return c.toDataURL('image/png').split(',')[1];
  });
  await scanner
    .locator('input[type=file]')
    .last()
    .setInputFiles({
      name: 'alimentos-prueba.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64'),
    });
  await scanner.getByRole('button', { name: 'Reconocer alimentos', exact: true }).click();
  await expect(scanner.getByRole('button', { name: 'Cancelar lectura' })).toBeVisible();
  await expect.poll(() => typeof release).toBe('function');
  if (capture) await page.screenshot({ path: join(capture, 'escaneo-mobile.png') });
  release?.();
  await expect(
    scanner.getByRole('heading', { name: 'Revisa los alimentos reconocidos' })
  ).toBeVisible();
  const confirm = scanner.getByRole('button', { name: 'Confirmar e ingresar a despensa' });
  await expect(confirm).toBeDisabled();
  expect(await counts()).toEqual(before);
  await expect(scanner.getByRole('textbox', { name: 'Cantidad' }).nth(1)).toHaveAttribute(
    'aria-invalid',
    'true'
  );
  if (capture)
    await page.screenshot({ path: join(capture, 'revision-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await scanner.getByRole('textbox', { name: 'Cantidad' }).nth(1).fill('0,75');
  await scanner.getByRole('combobox', { name: 'Unidad' }).nth(1).selectOption('kg');
  await scanner.getByRole('checkbox', { name: /He comprobado/ }).check();
  await expect(confirm).toBeDisabled();
  await scanner.getByRole('checkbox', { name: /Ya tienes este alimento/ }).check();
  await scanner.getByRole('checkbox', { name: /He comprobado/ }).check();
  await confirm.click();
  await expect(scanner.getByRole('heading', { name: 'Alimentos ingresados' })).toBeVisible();
  if (capture) await page.screenshot({ path: join(capture, 'confirmacion-mobile.png') });
  expect(await counts()).toEqual({
    stock: before.stock + 3,
    moves: before.moves + 3,
    purchases: before.purchases,
  });
  const committed = {
    imageHash,
    reviewed: true,
    lines: [
      { name: 'Huevos', quantity: '6', unit: 'unidad', separateLot: true },
      { name: 'Tomate', quantity: '0.75', unit: 'kg', separateLot: false },
      { name: 'Arroz', quantity: '500', unit: 'g', separateLot: false },
    ],
  };
  expect(
    (await page.request.post('/api/inventory/photo/confirm', { data: committed })).status()
  ).toBe(409);
  expect(
    (
      await page.request.post('/api/inventory/photo/confirm', {
        data: {
          ...committed,
          imageHash: 'b'.repeat(64),
          lines: [{ ...committed.lines[0], separateLot: false }],
        },
      })
    ).status()
  ).toBe(409);
  const second = {
    imageHash: 'c'.repeat(64),
    reviewed: true,
    lines: [{ name: 'Cebolla', quantity: '2', unit: 'unidad', separateLot: false }],
  };
  const results = await Promise.all([
    page.request.post('/api/inventory/photo/confirm', { data: second }),
    page.request.post('/api/inventory/photo/confirm', { data: second }),
  ]);
  expect(results.map((r) => r.status()).sort()).toEqual([201, 409]);
  expect(await counts()).toEqual({
    stock: before.stock + 4,
    moves: before.moves + 4,
    purchases: before.purchases,
  });
  await scanner.getByRole('button', { name: 'Ver mi despensa' }).click();
  await expect(page.getByRole('heading', { name: 'Inventario de ingredientes' })).toBeVisible();
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const p = await other.newPage();
    await signupIsolatedE2EUser(p, 'food-photo-other');
    expect(
      (await p.request.post('/api/inventory/photo/confirm', { data: committed })).status()
    ).toBe(201);
  } finally {
    await other.close();
  }
});
