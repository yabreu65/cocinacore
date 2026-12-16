import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { signupIsolatedE2EUser } from '../fixtures/auth';

test('leftovers mobile: persist, reuse through actual recipe endpoint, consume partially and discard without changing pantry', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'leftovers');
  expect(
    (
      await page.request.put('/api/profile', {
        data: { level: 'Intermedio', availableTimeMinutes: 30, onboardingCompleted: true },
      })
    ).ok()
  ).toBe(true);
  const before: unknown = await (await page.request.get('/api/inventory')).json();
  const capture = process.env.CC_LEFTOVERS_CAPTURE_DIR;
  async function screenshot(name: string) {
    if (capture) {
      await mkdir(capture, { recursive: true });
      await page.screenshot({ path: join(capture, name + '.png'), fullPage: true });
    }
  }
  await page.goto('/recipes/inventory');
  await page.getByRole('link', { name: /Lo que sobró/ }).click();
  await expect(page.getByRole('heading', { name: 'Lo que sobró' })).toBeVisible();
  await page.getByRole('button', { name: 'Guardar lo que sobró' }).click();
  await page.getByLabel('Nombre de la comida').fill('Pollo al horno');
  await page.getByRole('button', { name: 'Añadir porción', exact: true }).click();
  const when = await page.evaluate(() => {
    const d = new Date(Date.now() - 3600000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  await page.getByLabel('¿Cuándo la preparaste?').fill(when);
  await page.getByRole('checkbox', { name: /La enfrié/ }).check();
  await screenshot('guardar-real-mobile');
  await page.getByRole('button', { name: 'Guardar comida' }).click();
  await expect(page.getByRole('heading', { name: 'Pollo al horno' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pollo al horno' })).toBeVisible();
  const listed = (await (await page.request.get('/api/leftovers')).json()) as {
    items: { id: string; portions: number; revision: number }[];
  };
  const item = listed.items[0];
  expect(item.portions).toBe(2);
  const expired = {
    id: randomUUID(),
    name: 'Arroz cocido',
    portions: 1,
    preparedAt: new Date(Date.now() - 25 * 3600000).toISOString(),
    storage: 'fridge',
    coldChainConfirmed: true,
  };
  expect((await page.request.post('/api/leftovers', { data: expired })).status()).toBe(201);
  expect((await page.request.post('/api/leftovers', { data: expired })).status()).toBe(201);
  expect(
    (
      await page.request.post('/api/recipe-generate', {
        data: { leftoverId: expired.id, leftoverReviewed: true, peopleCount: 1, mode: 'free' },
      })
    ).status()
  ).toBe(409);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Arroz cocido' })).toBeVisible();
  await screenshot('lista-real-mobile');
  await page
    .getByRole('article')
    .filter({ hasText: 'Arroz cocido' })
    .getByRole('button', { name: 'Ver comida' })
    .click();
  await expect(page.getByRole('button', { name: 'Buscar una nueva receta' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Volver a mis comidas' }).click();
  await page
    .getByRole('article')
    .filter({ hasText: 'Pollo al horno' })
    .getByRole('button', { name: 'Aprovechar comida' })
    .click();
  await screenshot('aprovechar-real-mobile');
  await page.getByRole('button', { name: 'Buscar una nueva receta' }).click();
  await expect(page.getByText('Aprovechar comida guardada', { exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: /He revisado la composición/ }).check();
  await page.getByRole('button', { name: 'Generar receta' }).click();
  await expect(
    page.getByRole('heading', { name: 'Salteado de pollo aprovechado', exact: true })
  ).toBeVisible({ timeout: 25000 });
  await screenshot('receta-real-mobile');
  expect(
    (
      (await (await page.request.get('/api/leftovers')).json()) as {
        items: { id: string; portions: number }[];
      }
    ).items.find((i) => i.id === item.id)?.portions
  ).toBe(2);
  await page.goto('/recipes/inventory/leftovers');
  await page.getByRole('article').filter({ hasText: 'Pollo al horno' }).getByRole('button').click();
  await page.getByRole('button', { name: 'Ya la usé' }).click();
  await page.getByRole('button', { name: 'Quitar porción registrada' }).click();
  await screenshot('porciones-real-mobile');
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(page.getByRole('article').filter({ hasText: 'Pollo al horno' })).toContainText(
    '1 porción'
  );
  const change = {
    id: item.id,
    actionId: randomUUID(),
    revision: 1,
    reason: 'discarded',
    portions: 1,
  };
  const results = await Promise.all([
    page.request.patch('/api/leftovers', { data: change }),
    page.request.patch('/api/leftovers', { data: change }),
  ]);
  expect(results.map((r) => r.status())).toEqual([200, 200]);
  expect(
    (await page.request.patch('/api/leftovers', { data: { ...change, reason: 'used' } })).status()
  ).toBe(409);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pollo al horno' })).toHaveCount(0);
  expect(await (await page.request.get('/api/inventory')).json()).toEqual(before);
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const p = await other.newPage();
    expect((await p.request.get('/api/leftovers')).status()).toBe(401);
    await signupIsolatedE2EUser(p, 'leftovers-other');
    expect(await (await p.request.get('/api/leftovers')).json()).toMatchObject({ items: [] });
    expect(
      (
        await p.request.patch('/api/leftovers', {
          data: { ...change, id: expired.id, revision: 0 },
        })
      ).status()
    ).toBe(404);
    expect(
      (
        await p.request.post('/api/recipe-generate', {
          data: { leftoverId: expired.id, leftoverReviewed: true, mode: 'free' },
        })
      ).status()
    ).toBe(404);
  } finally {
    await other.close();
  }
});
