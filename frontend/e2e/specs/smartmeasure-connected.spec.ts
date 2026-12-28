import { expect, test } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';

test('SmartMeasure estimates a single shopping item without changing or exposing household data', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'smartmeasure-owner');
  const profile = await page.request.put('/api/profile', {
    data: { level: 'Intermedio', availableTimeMinutes: 30, onboardingCompleted: true },
  });
  expect(profile.ok()).toBe(true);
  const name = 'Harina de prueba SmartMeasure';
  const created = await page.request.post('/api/shopping-list', {
    data: { ingredientName: name, quantity: '1.5 taza', source: 'manual' },
  });
  expect(created.status()).toBe(201);
  const item = ((await created.json()) as { item: { id: string; quantity: string } }).item;
  const recipeResponse = await page.request.post('/api/recipes', {
    data: {
      title: 'Receta de prueba SmartMeasure',
      instructions: 'Mezclar los ingredientes.',
      servings: 2,
      ingredients: [{ name, quantity: '1.5', unit: 'taza' }, { name: 'Miel', quantity: '339', unit: 'g' }, { name: 'Vinagre', quantity: '30', unit: 'ml' }],
    },
  });
  expect(recipeResponse.status()).toBe(201);
  const recipe = ((await recipeResponse.json()) as { recipe: { id: string } }).recipe;
  const other = await context.browser()!.newContext({
    baseURL: new URL(page.url() === 'about:blank' ? test.info().project.use.baseURL! : page.url())
      .origin,
  });
  try {
    const stranger = await other.newPage();
    await signupIsolatedE2EUser(stranger, 'smartmeasure-other');
    const otherList = await stranger.request.get('/api/shopping-list');
    expect(otherList.ok()).toBe(true);
    const otherItems = ((await otherList.json()) as { items: { id: string }[] }).items;
    expect(otherItems.some((row) => row.id === item.id)).toBe(false);
    const forbiddenUpdate = await stranger.request.patch('/api/shopping-list/' + item.id, {
      data: { status: 'purchased' },
    });
    expect(forbiddenUpdate.status()).toBe(404);

    await page.goto('/shopping-list');
    await page.getByRole('button', { name: 'Historial y gestión de compras' }).click();
    const help = page.getByRole('button', { name: 'Estimar gramos de ' + name });
    await expect(help).toBeVisible();
    const writes: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method()))
        writes.push(request.method() + ' ' + new URL(request.url()).pathname);
    });
    await help.click();
    const panel = page.getByRole('region', { name: 'Estimación de ' + name });
    await panel.getByLabel('Buscar referencia de alimento').fill('harina de trigo');
    await panel.getByLabel('Alimento de referencia').selectOption('168936');
    await panel.getByLabel('Porción USDA').selectOption({ index: 1 });
    await expect(panel.getByText(/≈ .* g/)).toBeVisible();
    await panel.screenshot({ path: test.info().outputPath('smartmeasure-compras.png') });
    await expect(panel.getByText(/alimento FDC 168936/)).toBeVisible();
    const after = await page.request.get('/api/shopping-list');
    const items = (
      (await after.json()) as { items: { id: string; quantity: string; status: string }[] }
    ).items;
    expect(items.find((row) => row.id === item.id)).toMatchObject({
      quantity: item.quantity,
      status: 'pending',
    });
    await page.goto('/recipes/' + recipe.id);
    const vinegar = page.getByRole('listitem').filter({ hasText: 'Vinagre' });
    await expect(vinegar).toContainText('Equivale a 2 cucharadas · 6 cucharaditas · ⅛ de taza');
    await vinegar.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('vinagre-equivalencias.png') });
    await page.getByText('Tamaño de tazas y cucharas', { exact: true }).click();
    await page.getByLabel('Sistema de medidas').selectOption('australian-kitchen');
    await expect(vinegar).toContainText('1½ cucharadas');
    await page.getByLabel('Sistema de medidas').selectOption('us-kitchen');
    await page.getByLabel('Porciones deseadas').fill('4');
    await expect(vinegar).toContainText('4 cucharadas · 12 cucharaditas · ¼ de taza');
    await page.getByLabel('Porciones deseadas').fill('2');
    await page.getByRole('button', { name: 'Estimar gramos de ' + name }).click();
    const recipePanel = page.getByRole('region', { name: 'Estimación de ' + name });
    await recipePanel.getByLabel('Buscar referencia de alimento').fill('harina de trigo');
    await recipePanel.getByLabel('Alimento de referencia').selectOption('168936');
    await expect(recipePanel.getByText(/≈ .* g/)).toBeVisible();
    await recipePanel.screenshot({ path: test.info().outputPath('smartmeasure-receta.png') });
    await page.getByRole('button', { name: 'Cómo medir sin balanza de Miel' }).click();
    const massPanel = page.getByRole('region', { name: 'Medidas para Miel' });
    await expect(massPanel.getByText('≈ 1 taza', { exact: true })).toBeVisible();
    await expect(massPanel.getByText('También ≈ 16 cucharadas')).toBeVisible();
    await massPanel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('medidas-inteligentes-miel.png') });
    const savedRecipe = await page.request.get('/api/recipes/' + recipe.id);
    expect(savedRecipe.ok()).toBe(true);
    expect(await savedRecipe.json()).toMatchObject({
      recipe: { current_version: { ingredients: [{ name, quantity: '1.5', unit: 'taza' }, { name: 'Miel', quantity: '339', unit: 'g' }, { name: 'Vinagre', quantity: '30', unit: 'ml' }] } },
    });
    expect(writes).toEqual([]);
  } finally {
    await other.close();
  }
});
