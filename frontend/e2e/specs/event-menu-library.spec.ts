import { test, expect } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';

test('mobile event menu offers a book and identifies consulted fragments', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signupIsolatedE2EUser(page, 'event-library');
  expect((await page.request.put('/api/profile', { data: { level: 'Intermedio', onboardingCompleted: true } })).ok()).toBe(true);
  await page.route('**/api/library/searchable-books', async (route) => route.fulfill({
    json: { books: [{ id: '00000000-0000-4000-8000-000000000001', title: 'Cocina familiar', library: 'private' }] },
  }));
  await page.route('**/api/event-menu', async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ libraryScope: {
      kind: 'book', library: 'private', bookId: '00000000-0000-4000-8000-000000000001',
    } });
    await route.fulfill({ json: {
      sources: [{ title: 'Cocina familiar', pageNumber: 12 }],
      menu: { occasion: 'meal', guests: 8, dishes: [{ course: 'Entrada', title: 'Ensalada', servings: 8, preparation: 'Preparar.', ingredients: [] }], shopping: [] },
    } });
  });
  await page.goto('/recipes/events');
  await page.getByLabel('¿De dónde tomamos ideas?').selectOption('book');
  await page.getByRole('combobox', { name: 'Libro', exact: true }).selectOption('private:00000000-0000-4000-8000-000000000001');
  await page.getByRole('button', { name: 'Preparar mi menú' }).click();
  await expect(page.getByText('Fragmentos consultados')).toBeVisible();
  await expect(page.getByText('Cocina familiar · pág. 12')).toBeVisible();
  await expect(page.getByText('Estas fuentes orientaron la propuesta; los platos pueden ser adaptaciones.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
