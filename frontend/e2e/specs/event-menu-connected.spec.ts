import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { signupIsolatedE2EUser } from '../fixtures/auth';

test('C05 mobile event: real household inventory, consolidated purchases, no mutation', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signupIsolatedE2EUser(page, 'event-menu');
  expect(
    (
      await page.request.put('/api/profile', {
        data: { level: 'Intermedio', onboardingCompleted: true },
      })
    ).ok()
  ).toBe(true);
  for (const data of [
    { ingredientName: 'tomate', quantity: '0.5', unit: 'kg' },
    { ingredientName: 'pan', quantity: '8', unit: 'unidad' },
  ]) {
    expect((await page.request.post('/api/inventory', { data })).status()).toBe(201);
  }
  const before: unknown = await (await page.request.get('/api/inventory')).json();
  const shoppingBefore: unknown = await (await page.request.get('/api/shopping-list')).json();
  const capture = process.env.CC_EVENT_CAPTURE_DIR;
  async function shot(name: string, result = false) {
    if (capture) {
      await mkdir(capture, { recursive: true });
      if (result)
        await page
          .getByRole('region', { name: 'Menú generado' })
          .screenshot({
            path: join(capture, name + '.png'),
            style: 'nav[aria-label="Navegación rápida"] { visibility: hidden !important; }',
          });
      else {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: join(capture, name + '.png'),
          fullPage: true,
          style: 'nav[aria-label="Navegación rápida"] { visibility: hidden !important; }',
        });
      }
    }
  }
  await page.goto('/app');
  await page.getByRole('link', { name: /Tenés una reunión/ }).click();
  await expect(page.getByRole('heading', { name: 'Menú para reuniones' })).toBeVisible();
  await page.getByRole('radio', { name: /Buffet/ }).check();
  await page.getByRole('radio', { name: /Almuerzo/ }).check();
  await page.getByRole('button', { name: 'Más invitados' }).click();
  await expect(page.getByRole('spinbutton', { name: 'Invitados' })).toHaveValue('9');
  await page.getByRole('spinbutton', { name: 'Invitados' }).fill('8');
  await page.getByLabel(/Restricciones de invitados/).fill('maní');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  );
  await shot('01-reunion');
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/event-menu', async (route) => {
    await gate;
    await route.continue();
  });
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/event-menu') && r.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Preparar mi menú' }).click();
  const waiting = page.getByRole('status').filter({ hasText: 'Preparando tu menú' });
  await expect(waiting).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preparando tu menú…' })).toBeDisabled();
  await expect.poll(async () => waiting.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return Math.abs(rect.top + rect.height / 2 - innerHeight / 2);
  })).toBeLessThan(60);
  release?.();
  const generated = await response;
  expect(generated.status()).toBe(200);
  expect(await generated.json()).toMatchObject({
    menu: {
      guests: 8,
      shopping: expect.arrayContaining([
        { name: 'tomate', required: '1 kg', status: 'short', missing: '500 g' },
        { name: 'pan', required: '8 unidad', status: 'covered' },
      ]),
    },
  });
  await expect(page.getByRole('heading', { name: 'Tu menú para 8 personas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tu menú para 8 personas' })).toBeFocused();
  await expect(page.getByText('Tostadas de tomate', { exact: true })).toBeVisible();
  await expect(page.getByText('Pollo con tomate al horno', { exact: true })).toBeVisible();
  await expect(page.getByText('Compota de manzana', { exact: true })).toBeVisible();
  await expect(page.getByText('500 g', { exact: true })).toBeVisible();
  await shot('02-menu', true);
  await page.getByText('Tostadas de tomate', { exact: true }).click();
  await expect(
    page.locator('details[open]').getByRole('heading', { name: 'Ingredientes para 8' })
  ).toBeVisible();
  await page.getByText('En despensa (1)', { exact: false }).click();
  await expect(page.getByText('8 unidad', { exact: true }).last()).toBeVisible();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copiar menú y lista' }).click();
  await expect(page.getByText('Menú y lista copiados.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('tomate · 500 g');
  expect(await (await page.request.get('/api/inventory')).json()).toEqual(before);
  expect(await (await page.request.get('/api/shopping-list')).json()).toEqual(shoppingBefore);
  await page.getByRole('button', { name: 'Más invitados' }).click();
  await expect(page.getByRole('region', { name: 'Menú generado' })).toHaveCount(0);
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
  }
});
