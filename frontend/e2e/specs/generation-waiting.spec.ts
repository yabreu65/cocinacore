import { expect, test, type Page } from '@playwright/test';
import { injectAuth } from '../fixtures/auth';
import { STUB_MEAL_PLAN_RESPONSE, STUB_RECIPE_RESPONSE } from '../fixtures/stubs';

async function centered(page: Page, selector: string) {
  await expect.poll(async () => {
    return page.locator(selector).evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return Math.abs((rect.top + rect.height / 2) - window.innerHeight / 2);
    });
  }).toBeLessThan(60);
}

test('mobile menu loading and result are brought into view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await injectAuth(page);
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('/api/meal-plan', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await gate;
    await route.fulfill({ json: STUB_MEAL_PLAN_RESPONSE });
  });
  await page.goto('/meal-planner');
  await page.getByRole('button', { name: 'Generar menú' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Preparando tu menú' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preparando propuesta…' })).toBeDisabled();
  await centered(page, 'section[role="status"]:has-text("Preparando tu menú")');
  release?.();
  const heading = page.getByRole('heading', { name: 'Menú generado' });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  await centered(page, '#planner-review h2');
});

test('mobile recipe loading and result are brought into view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await injectAuth(page);
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('/api/recipe-generate', async (route) => {
    await gate;
    await route.fulfill({ json: STUB_RECIPE_RESPONSE });
  });
  await page.goto('/recipes/search');
  await page.getByPlaceholder('pollo\narroz\nzanahoria').fill('pollo');
  await page.getByRole('button', { name: 'Generar receta' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Buscando una receta' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Generando...' })).toBeDisabled();
  await centered(page, 'section[role="status"]:has-text("Buscando una receta")');
  release?.();
  const heading = page.getByRole('heading', { name: 'Pollo al horno' });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
});
