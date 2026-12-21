import { expect, test } from '@playwright/test';
import { injectAuth, injectOwnerAuth } from '../fixtures/auth';

test('family login stays in the household and cannot open the platform dashboard or API', async ({ page }) => {
  await injectAuth(page);
  await page.goto('/login?next=/owner');
  await expect(page).toHaveURL(/\/app$/);
  await page.goto('/owner');
  await expect(page).toHaveURL(/\/app$/);
  expect((await page.request.get('/api/owner/openai-usage')).status()).toBe(403);
  expect((await page.request.get('/api/profile')).status()).toBe(200);
});

test('platform login stays in the platform and displays its OpenAI reporting status on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await injectOwnerAuth(page);
  await page.goto('/login?next=/app');
  await expect(page).toHaveURL(/\/owner$/);
  await page.goto('/recipes');
  await expect(page).toHaveURL(/\/owner$/);
  expect((await page.request.get('/api/profile')).status()).toBe(403);
  const report = await page.request.get('/api/owner/openai-usage');
  expect(report.status()).toBe(200);
  expect(((await report.json()) as { status?: unknown }).status).toBe('not_configured');
  const indicators = page.getByRole('region', { name: 'Indicadores de plataforma' });
  await expect(indicators).toBeVisible();
  await expect(page.getByText('Métricas temporalmente no disponibles')).toHaveCount(0);
  const cards = indicators.getByRole('article');
  await expect(cards).toHaveCount(7);
  for (const card of await cards.all()) {
    await expect(card.locator('p').last()).toHaveText(/^\d+$/);
  }
  await expect(cards.filter({ hasText: 'Administradores de plataforma' }).locator('p').last()).toHaveText('1');
  await expect(page.getByRole('heading', { name: 'Consumo OpenAI' })).toBeVisible();
  await expect(page.getByText('Consulta oficial pendiente de configuración en el servidor.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});
