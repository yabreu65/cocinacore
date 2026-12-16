import { expect, test } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import { containsRestrictedIngredientName } from '@/lib/recipes/structured-ingredients';
import type { StructuredRecipeIngredient } from '@/lib/recipes/structured-ingredients';

test('opt-in C04 real OpenAI meal within the requested time and household context', async ({
  page,
}) => {
  test.skip(process.env.CC_QUICK_LIVE_TEST !== '1', 'Paid provider, explicit opt-in only');
  test.setTimeout(150000);
  expect(process.env.AI_PROVIDER).toBe('openai');
  await signupIsolatedE2EUser(page, 'quick-openai');
  expect(
    (
      await page.request.put('/api/profile', {
        data: {
          level: 'Intermedio',
          allergies: ['Maní'],
          onboardingCompleted: true,
        },
      })
    ).ok()
  ).toBe(true);
  for (const data of [
    { ingredientName: 'pan', quantity: '12', unit: 'unidad' },
    { ingredientName: 'huevo', quantity: '12', unit: 'unidad' },
    { ingredientName: 'tomate', quantity: '800', unit: 'g' },
    { ingredientName: 'cebolla', quantity: '500', unit: 'g' },
    { ingredientName: 'aceite de oliva', quantity: '250', unit: 'ml' },
    { ingredientName: 'sal', quantity: '100', unit: 'g' },
  ]) {
    expect((await page.request.post('/api/inventory', { data })).status()).toBe(201);
  }
  const before: unknown = await (await page.request.get('/api/inventory')).json();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/recipes/quick');
  await expect(page.getByRole('heading', { name: 'Comida rápida' })).toBeVisible();
  await page.getByRole('button', { name: '20 min' }).click();
  await page.getByLabel('Comensales').fill('2');
  const resultPromise = page.waitForResponse(
    (r) => r.url().endsWith('/api/recipe-generate') && r.request().method() === 'POST',
    { timeout: 90000 }
  );
  const started = Date.now();
  await page.getByRole('button', { name: 'Encontrar comida rápida' }).click();
  const response = await resultPromise;
  const result = (await response.json()) as {
    title: string;
    estimatedTotalMinutes: number;
    servings: number;
    provider: string;
    model: string;
    recipe: string;
    preparation: string;
    structuredIngredients: StructuredRecipeIngredient[];
    ingredientsToCheck: string[];
    recipeHistoryId: string;
    code?: string;
    error?: string;
  };
  console.log(
    JSON.stringify({
      live: 'C04',
      status: response.status(),
      provider: result.provider,
      model: result.model,
      durationMs: Date.now() - started,
      code: result.code,
    })
  );
  expect(response.status()).toBe(200);
  expect(result.provider).toBe('openai');
  expect(result.model).toBe(process.env.OPENAI_MODEL);
  expect(result.estimatedTotalMinutes).toBeGreaterThan(0);
  expect(result.estimatedTotalMinutes).toBeLessThanOrEqual(20);
  expect(result.servings).toBe(2);
  expect(result.structuredIngredients.length).toBeGreaterThan(0);
  expect(result.ingredientsToCheck.length).toBeLessThan(result.structuredIngredients.length);
  expect(
    containsRestrictedIngredientName(
      [
        result.title,
        result.recipe,
        result.preparation,
        ...result.structuredIngredients.map((i) => i.name),
      ],
      ['Maní']
    )
  ).toBe(false);
  expect(result.recipeHistoryId).toBeTruthy();
  await expect(page.getByRole('heading', { name: result.title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Importar al recetario' }).click();
  await expect(page.getByRole('button', { name: 'Confirmar y guardar' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar y guardar' }).click();
  await expect(page.getByText('Receta importada.')).toBeVisible();
  expect(await (await page.request.get('/api/inventory')).json()).toEqual(before);
  console.log(
    JSON.stringify({
      live: 'C04-acceptance',
      result: 'PASS',
      title: result.title,
      minutes: result.estimatedTotalMinutes,
      servings: result.servings,
      ingredients: result.structuredIngredients.map((i) => i.name),
      ingredientsToCheck: result.ingredientsToCheck,
      inventoryUnchanged: true,
      recipeImported: true,
    })
  );
});
