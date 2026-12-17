import { test, expect } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

test('A07 seasonal shopping respects profile, pantry, active shopping and explicit confirmation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'seasonal');
  expect(
    (
      await page.request.put('/api/profile', {
        data: { level: 'Intermedio', onboardingCompleted: true, dislikedIngredients: ['Uva'] },
      })
    ).ok()
  ).toBe(true);
  expect(
    (
      await page.request.post('/api/inventory', {
        data: { ingredientName: 'Tomates', quantity: '0.5', unit: 'kg' },
      })
    ).status()
  ).toBe(201);
  const inventory = async (): Promise<unknown> => (await page.request.get('/api/inventory')).json();
  const shopping = async (): Promise<unknown> =>
    (await page.request.get('/api/shopping-list')).json();
  const before: unknown = await inventory();
  const original: unknown = await shopping();
  const open = async () => {
    await page.getByRole('button', { name: 'Economía familiar', exact: true }).click();
    await page.getByRole('button', { name: /^Alimentos de temporada/ }).click();
  };
  await page.goto('/shopping-list');
  await page.locator('#shopping-ingredient-name').fill('Arroz');
  await page.route(
    '**/api/shopping-list/seasonal',
    (route) => route.fulfill({ status: 503, json: { error: 'Unavailable' } }),
    { times: 1 }
  );
  await open();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  const select = page.getByRole('combobox', { name: 'Estación' });
  await expect(select.locator('option:checked')).toHaveText(/Actual/);
  await expect(page.getByRole('heading', { name: 'Alimentos de temporada' })).toBeInViewport();
  await select.selectOption('2');
  await expect(page.getByRole('button', { name: 'Elegir Mandarina' })).toBeVisible();
  await select.selectOption('0');
  await expect(page.getByRole('button', { name: 'Elegir Tomate' })).toContainText('En tu despensa');
  await expect(page.getByRole('button', { name: 'Elegir Tomate' })).toHaveAccessibleDescription(
    /En tu despensa/
  );
  await expect(page.getByText('Uva', { exact: true })).toHaveCount(0);
  const guide = page.getByRole('region', { name: 'Alimentos de temporada', exact: true });
  const capture = process.env.CC_SEASONAL_CAPTURE_DIR;
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1024 : 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    if (capture && width !== 320) {
      await mkdir(capture, { recursive: true });
      await page.mouse.move(0, 0);
      await guide.screenshot({
        path: join(capture, 'a07-' + width + '.png'),
        style:
          'header.sticky, nav[aria-label="Navegación rápida"] { visibility: hidden !important; }',
      });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const choose = page.getByRole('button', { name: 'Elegir Choclo' });
  page.once('dialog', (d) => d.dismiss());
  await choose.click();
  await expect(choose).toBeVisible();
  await page.getByRole('button', { name: 'Comprar ahora', exact: true }).click();
  await expect(page.locator('#shopping-ingredient-name')).toHaveValue('Arroz');
  await open();
  await select.selectOption('0');
  page.once('dialog', (d) => d.accept());
  await choose.click();
  await expect(page.locator('#shopping-ingredient-name')).toHaveValue('Choclo');
  const quantity = page.locator('#shopping-quantity');
  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveValue('');
  expect(await shopping()).toEqual(original);
  await quantity.fill('2 unidades');
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect(page.getByRole('button', { name: '+ Agregar producto', exact: true })).toBeVisible();
  await page.reload();
  await open();
  await select.selectOption('0');
  await expect(page.getByRole('button', { name: /Choclo.*Ya en la lista/ })).toBeDisabled();
  if (capture) {
    await page.mouse.move(0, 0);
    await guide.screenshot({
      path: join(capture, 'a07-lista.png'),
      style:
        'header.sticky, nav[aria-label="Navegación rápida"] { visibility: hidden !important; }',
    });
  }
  expect(await shopping()).toMatchObject({
    items: [{ ingredient_name: 'Choclo', quantity: '2 unidades', status: 'pending' }],
  });
  expect(await inventory()).toEqual(before);
});
