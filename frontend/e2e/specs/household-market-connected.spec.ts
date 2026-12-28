import { expect, test } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';

test('household products are chosen, bought offline and kept out of food inventory', async ({ page, context }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'household-market');
  expect((await page.request.put('/api/profile', { data: { level: 'Intermedio', onboardingCompleted: true } })).ok()).toBe(true);
  expect((await page.request.post('/api/shopping-list', { data: { ingredientName: 'Arroz', quantity: '1 kg', source: 'manual' } })).status()).toBe(201);
  const budgetResponse = await page.request.get('/api/shopping-list/budget-spend?timeZone=UTC');
  expect(budgetResponse.ok()).toBe(true);
  const beforeBudget = await budgetResponse.json() as { weeklySpend: unknown; monthlySpend: unknown };
  await page.goto('/shopping-list');
  await page.getByRole('button', { name: 'Artículos para el hogar' }).click();
  if (process.env.CC_HOUSEHOLD_CAPTURE_DIR) await page.screenshot({ path: process.env.CC_HOUSEHOLD_CAPTURE_DIR + '/revision-mercado-07.png', fullPage: true });
  await page.getByRole('checkbox', { name: 'Pasta dental' }).check();
  await page.getByRole('checkbox', { name: 'Lavandina (cloro)' }).check();
  await page.getByLabel('Cantidad de Pasta dental').fill('2');
  await page.getByRole('button', { name: 'Agregar elegidos a mi lista' }).click();
  await expect(page.getByText('2 artículos agregados.')).toBeVisible();
  await expect(page.getByText('Ya está en tu lista')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('link', { name: /Compras sin conexión/ }).click();
  page.once('dialog', async (dialog) => {
    expect(dialog.type()).toBe('confirm');
    await dialog.accept();
  });
  await page.getByRole('button', { name: 'Preparar lista en este dispositivo' }).click();
  await expect(page.getByText('Lista y medidas inteligentes preparadas. Puedes abrirlas sin Internet.')).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByText('Hogar e higiene', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByText('Sin conexión · modo supermercado')).toBeVisible();
    await page.getByRole('checkbox', { name: 'Lavandina (cloro)', exact: true }).check();
    await page.getByLabel('Precio total (opcional)').fill('1234');
    await page.getByLabel('Moneda').selectOption('ARS');
    await page.getByRole('checkbox', { name: /He revisado/ }).check();
    await page.getByRole('button', { name: 'Guardar compras para sincronizar' }).click();
    await expect(page.getByText('1 por sincronizar · 0 registradas')).toBeVisible();
  } finally { await context.setOffline(false); }
  await expect(page.getByText('0 por sincronizar · 1 registradas')).toBeVisible({ timeout: 30000 });
  const updatedBudgetResponse = await page.request.get('/api/shopping-list/budget-spend?timeZone=UTC');
  expect(updatedBudgetResponse.ok()).toBe(true);
  const afterBudget = await updatedBudgetResponse.json() as { weeklySpend: unknown; monthlySpend: unknown };
  expect(afterBudget.weeklySpend).toEqual(beforeBudget.weeklySpend);
  expect(afterBudget.monthlySpend).toEqual(beforeBudget.monthlySpend);
  const household = (await (await page.request.get('/api/household-market')).json()) as { items: { name: string; quantity: string; unit: string }[] };
  expect(household.items).toContainEqual(expect.objectContaining({ name: 'Lavandina (cloro)', quantity: '1', unit: 'unidad' }));
  const food = (await (await page.request.get('/api/inventory')).json()) as { items: { ingredient_name: string }[] };
  expect(food.items.some((item) => item.ingredient_name === 'Lavandina (cloro)')).toBe(false);
  await page.goto('/recipes/inventory');
  await page.getByRole('button', { name: 'Despensa del hogar' }).click();
  if (process.env.CC_HOUSEHOLD_CAPTURE_DIR) await page.screenshot({ path: process.env.CC_HOUSEHOLD_CAPTURE_DIR + '/revision-despensa-07.png', fullPage: true });
  await expect(page.getByText('Lavandina (cloro)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Actualizar cantidad' }).click();
  await page.getByLabel('Cantidad actual').fill('0');
  await page.getByRole('button', { name: 'Guardar cantidad' }).click();
  await expect(page.getByText('Cantidad actualizada.')).toBeVisible();
});
