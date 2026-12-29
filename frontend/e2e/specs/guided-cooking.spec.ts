import { expect, test } from '@playwright/test';
import { injectAuth } from '../fixtures/auth';
import type { CookingIntentPreview } from '../../src/lib/cooking-intent-preview';

const preview: CookingIntentPreview = {
  status: 'ready', source: 'saved_recipe', title: 'Tortilla de prueba',
  recipeVersion: { recipeId: 'recipe-demo', versionId: 'version-demo' },
  portions: { original: 2, requested: 2, source: 'recipe' },
  restrictions: { status: 'clear', reasons: [] },
  steps: [
    { index: 1, title: 'Preparar', instruction: 'Cortar las papas.' },
    { index: 2, title: 'Mezclar', instruction: 'Batir los huevos.' },
  ],
  ingredients: [{ name: 'Papas', requiredQuantity: 500, requiredUnit: 'g', availableQuantity: 500, availableUnit: 'g', missingQuantity: 0, remainingQuantity: 0, availability: 'sufficient', expiry: 'fresh', expiryDate: null, lotIds: [], evidence: 'verified' }],
  limitations: [],
};

test('cook without a meal plan, keep an ingredient checklist and use a local timer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await injectAuth(page);
  const writes: string[] = [];
  await page.route('**/api/**', (route) => {
    if (route.request().method() !== 'GET') writes.push(new URL(route.request().url()).pathname);
    return route.continue();
  });
  await page.route('**/api/cooking-intent-preview?*', (route) => route.fulfill({ json: { preview } }));
  const questions: unknown[] = [];
  await page.route('**/api/recipes/recipe-demo/teacher', async route => {
    questions.push(route.request().postDataJSON());
    await route.fulfill({json:{response:{kind:'explanation',answer:'Observa un corte uniforme.',evidence:'unknown',citations:[],limitations:[],sessionMutation:'none'}}});
  });
  await page.goto('/app/cooking-intent?source=recipe&recipeId=recipe-demo');
  await page.getByRole('button', { name: 'Iniciar modo cocina' }).click();
  const cooking = page.getByRole('region', { name: 'Modo cocina' });
  await cooking.getByText('Ingredientes preparados (0/1)', { exact: true }).click();
  await cooking.getByRole('checkbox', { name: /Papas/ }).check();
  await expect(cooking.getByText('Ingredientes preparados (1/1)')).toBeVisible();
  await expect(cooking.getByText('Paso 1 de 2')).toBeVisible();
  await cooking.getByRole('button',{name:'Explicame la técnica de este paso.'}).click();
  await expect(cooking.getByText('Observa un corte uniforme.')).toBeVisible();
  expect(questions).toEqual([{question:'Explicame la técnica de este paso.',versionId:'version-demo',stepIndex:1}]);

  await expect(cooking.getByRole('button', { name: 'Paso anterior' })).toBeDisabled();
  await cooking.getByText('Temporizador y pantalla activa', { exact: true }).click();
  await cooking.getByLabel('Minutos', { exact: true }).fill('1');
  await cooking.getByRole('button', { name: 'Iniciar temporizador' }).click();
  await cooking.getByRole('button', { name: 'Pausar temporizador' }).click();
  const paused = await cooking.getByLabel('Tiempo restante').innerText();
  await cooking.getByRole('button', { name: 'Siguiente paso' }).click();
  await expect(cooking.getByText('Paso 2 de 2')).toBeVisible();
  await expect(cooking.getByText('Observa un corte uniforme.')).toHaveCount(0);
  await cooking.getByRole('button',{name:'Explicame la técnica de este paso.'}).click();
  await expect(cooking.getByText('Observa un corte uniforme.')).toBeVisible();
  expect(questions.at(-1)).toEqual({question:'Explicame la técnica de este paso.',versionId:'version-demo',stepIndex:2});

  await expect(cooking.getByLabel('Tiempo restante')).toHaveText(paused);
  await cooking.getByRole('button', { name: 'Reanudar temporizador' }).click();
  await cooking.getByRole('button', { name: 'Reiniciar temporizador' }).click();
  await expect(cooking.getByLabel('Tiempo restante')).toHaveText('00:00');
  await cooking.getByRole('button', { name: 'Paso anterior' }).click();
  await expect(cooking.getByText('Paso 1 de 2')).toBeVisible();
  await cooking.getByRole('button', { name: 'Siguiente paso' }).click();
  await cooking.getByRole('button', { name: 'Terminar recorrido' }).click();
  await expect(cooking.getByRole('heading', { name: 'Preparación terminada' })).toBeVisible();
  await expect(cooking.getByText(/El inventario no se modificó/)).toBeVisible();
  expect(writes.filter(path=>!path.endsWith('/teacher'))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  page.once('dialog', (dialog) => dialog.accept());
  await cooking.getByRole('button', { name: 'Salir del modo cocina' }).click();
  await expect(cooking.getByRole('button', { name: 'Iniciar modo cocina' })).toBeVisible();
});

for (const status of ['blocked', 'unknown'] as const) {
  test('guided mode does not start with ' + status + ' restrictions', async ({ page }) => {
    await injectAuth(page);
    await page.route('**/api/cooking-intent-preview?*', (route) => route.fulfill({ json: { preview: { ...preview, status, restrictions: { status, reasons: ['fixture'] } } } }));
    await page.goto('/app/cooking-intent?source=recipe&recipeId=recipe-demo');
    await expect(page.getByText('El modo cocina no está disponible', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Iniciar modo cocina' })).toHaveCount(0);
  });
}
