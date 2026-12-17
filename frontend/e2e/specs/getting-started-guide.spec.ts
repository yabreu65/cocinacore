import { expect, test } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';

test('getting started guide explains prerequisites on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'guide');
  await page.goto('/app');
  await page.getByRole('link', { name: 'Guía para empezar' }).click();
  await expect(page.getByRole('heading', { name: 'Empezá con CocinaCore' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Registrá precios para conocer costos' })).toBeVisible();
  await expect(page.getByText(/Sin esos datos, el costo puede estar incompleto/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Revisar precios de la despensa' })).toHaveAttribute('href', '/recipes/inventory');
  await expect(page.getByRole('link', { name: 'Ir a Compras' })).toHaveAttribute('href', '/shopping-list');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
