import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { signupIsolatedE2EUser } from '../fixtures/auth';
test('C04 quick mobile meal, real household inventory comparison, history, cache and time rejection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'quick-meals');
  expect(
    (
      await page.request.put('/api/profile', {
        data: { level: 'Intermedio', onboardingCompleted: true },
      })
    ).ok()
  ).toBe(true);
  for (const data of [
    { ingredientName: 'pan', quantity: '6', unit: 'unidad' },
    { ingredientName: 'tomate', quantity: '1', unit: 'kg' },
  ]) {
    expect((await page.request.post('/api/inventory', { data })).status()).toBe(201);
  }
  const before: unknown = await (await page.request.get('/api/inventory')).json();
  const capture = process.env.CC_QUICK_CAPTURE_DIR;
  async function screenshot(name: string) {
    if (capture) {
      await mkdir(capture, { recursive: true });
      await page.screenshot({ path: join(capture, name + '.png'), fullPage: true });
    }
  }
  await page.goto('/app');
  await page.getByRole('link', { name: /Poco tiempo para cocinar/ }).click();
  await expect(page.getByRole('heading', { name: 'Comida rápida' })).toBeVisible();
  await page.getByRole('button', { name: '15 min' }).click();
  await page.getByLabel('Comensales').fill('2');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  );
  await screenshot('01-rapido');
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/recipe-generate') && r.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Encontrar comida rápida' }).click();
  const generated = await response;
  expect(generated.status()).toBe(200);
  expect(await generated.json()).toMatchObject({
    estimatedTotalMinutes: 12,
    servings: 2,
    ingredientsToCheck: ['huevo'],
    recipeHistoryId: expect.any(String),
  });
  await expect(page.getByRole('heading', { name: 'Tostadas con tomate y huevo' })).toBeVisible();
  await expect(page.getByText(/12 min estimados/)).toBeVisible();
  await expect(page.getByText('Comprueba estos ingredientes')).toBeVisible();
  await screenshot('02-propuesta');
  const cached = await page.request.post('/api/recipe-generate', {
    data: {
      mode: 'free',
      quickMinutes: 15,
      peopleCount: 2,
      culinaryProfile: { level: 'Intermedio', identity: [], preferred: [], avoid: [], goals: [] },
    },
  });
  expect(cached.status()).toBe(200);
  expect(await cached.json()).toMatchObject({
    cached: true,
    estimatedTotalMinutes: 12,
    ingredientsToCheck: ['huevo'],
  });
  await page.getByRole('button', { name: 'Importar al recetario' }).click();
  await expect(page.getByRole('button', { name: 'Confirmar y guardar' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar y guardar' }).click();
  await expect(page.getByText('Receta importada.')).toBeVisible();
  expect(await (await page.request.get('/api/inventory')).json()).toEqual(before);
  const rejected = await page.request.post('/api/recipe-generate', {
    data: { mode: 'free', quickMinutes: 10, peopleCount: 2 },
  });
  expect(rejected.status()).toBe(422);
  expect(await rejected.json()).toMatchObject({ code: 'QUICK_RECIPE_UNAVAILABLE' });
});
