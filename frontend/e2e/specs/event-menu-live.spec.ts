import { expect, test } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import { containsRestrictedIngredientName } from '@/lib/recipes/structured-ingredients';
import { ingredientIdentity } from '@/lib/inventory/normalize-inventory';
import type { EventMenu } from '@/lib/recipes/event-menu';

test('opt-in C05 real OpenAI event menu and consolidated household shopping', async ({
  page,
  context,
}) => {
  test.skip(process.env.CC_EVENT_LIVE_TEST !== '1', 'Paid provider, explicit opt-in only');
  test.setTimeout(150000);
  expect(process.env.AI_PROVIDER).toBe('openai');
  expect(process.env.OPENAI_MODEL).toBeTruthy();
  await signupIsolatedE2EUser(page, 'event-openai');
  expect(
    (
      await page.request.put('/api/profile', {
        data: { level: 'Intermedio', allergies: ['Maní'], onboardingCompleted: true },
      })
    ).ok()
  ).toBe(true);
  for (const data of [
    { ingredientName: 'tomate', quantity: '2', unit: 'kg' },
    { ingredientName: 'pan', quantity: '500', unit: 'g' },
    { ingredientName: 'pollo', quantity: '1', unit: 'kg' },
    { ingredientName: 'papa', quantity: '3', unit: 'kg' },
    { ingredientName: 'cebolla', quantity: '1', unit: 'kg' },
    { ingredientName: 'manzana', quantity: '2', unit: 'kg' },
    { ingredientName: 'aceite de oliva', quantity: '500', unit: 'ml' },
    { ingredientName: 'sal', quantity: '200', unit: 'g' },
  ]) {
    expect((await page.request.post('/api/inventory', { data })).status()).toBe(201);
  }
  const before: unknown = await (await page.request.get('/api/inventory')).json();
  const shoppingBefore: unknown = await (await page.request.get('/api/shopping-list')).json();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/recipes/events');
  await expect(page.getByRole('heading', { name: 'Menú para reuniones' })).toBeVisible();
  await page.getByRole('radio', { name: /Almuerzo/ }).check();
  await page.getByRole('spinbutton', { name: 'Invitados' }).fill('8');
  await page.getByLabel(/Restricciones de invitados/).fill('sin leche');
  const resultPromise = page.waitForResponse(
    (r) => r.url().endsWith('/api/event-menu') && r.request().method() === 'POST',
    { timeout: 100000 }
  );
  const started = Date.now();
  await page.getByRole('button', { name: 'Preparar mi menú' }).click();
  const response = await resultPromise;
  const result = (await response.json()) as { menu?: EventMenu; error?: string };
  console.log(
    JSON.stringify({
      live: 'C05',
      status: response.status(),
      model: process.env.OPENAI_MODEL,
      durationMs: Date.now() - started,
      error: result.error,
    })
  );
  expect(response.status()).toBe(200);
  expect(result.menu).toBeDefined();
  const menu = result.menu!;
  expect(menu.guests).toBe(8);
  expect(menu.occasion).toBe('meal');
  expect(menu.dishes.map((d) => d.course)).toEqual(['Entrada', 'Plato principal', 'Postre']);
  expect(
    menu.dishes.every(
      (d) => d.servings === 8 && d.ingredients.length > 0 && d.preparation.length > 0
    )
  ).toBe(true);
  expect(
    containsRestrictedIngredientName(
      menu.dishes.flatMap((d) => [d.title, d.preparation, ...d.ingredients.map((i) => i.name)]),
      ['Maní', 'leche']
    )
  ).toBe(false);
  expect(menu.shopping.length).toBeGreaterThan(0);
  const identities = menu.shopping.map((i) => ingredientIdentity(i.name));
  expect(new Set(identities).size).toBe(identities.length);
  expect(menu.shopping.some((i) => i.status === 'covered' || i.status === 'short')).toBe(true);
  await expect(page.getByRole('heading', { name: 'Tu menú para 8 personas' })).toBeVisible();
  for (const dish of menu.dishes)
    await expect(page.getByText(dish.title, { exact: true })).toBeVisible();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copiar menú y lista' }).click();
  await expect(page.getByText('Menú y lista copiados.')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  for (const dish of menu.dishes) expect(copied).toContain(dish.title);
  expect(await (await page.request.get('/api/inventory')).json()).toEqual(before);
  expect(await (await page.request.get('/api/shopping-list')).json()).toEqual(shoppingBefore);
  console.log(
    JSON.stringify({
      live: 'C05-acceptance',
      result: 'PASS',
      guests: menu.guests,
      dishes: menu.dishes.map((d) => ({ course: d.course, title: d.title })),
      shopping: menu.shopping,
      inventoryUnchanged: true,
      shoppingUnchanged: true,
    })
  );
});
