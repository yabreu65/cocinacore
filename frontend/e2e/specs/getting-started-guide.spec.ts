import { expect, test } from '@playwright/test';
import { Pool } from 'pg';
import { validateE2ETargets } from '../database-target';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import {
  assertE2EDisposableIsolation,
  closeE2EDatabase,
  resolveAuthenticatedE2EIdentity,
} from '../fixtures/database';

test('getting started guide explains prerequisites on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'guide');
  await page.goto('/app');
  await page.getByRole('link', { name: 'Preparar mi cocina' }).click();
  await expect(page.getByRole('heading', { name: 'Empezá con CocinaCore' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Registrá precios para conocer costos' })).toBeVisible();
  await expect(page.getByText(/Sin esos datos, el costo puede estar incompleto/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Revisar precios de la despensa' })).toHaveAttribute('href', '/recipes/inventory');
  await expect(page.getByRole('link', { name: 'Ir a Compras' })).toHaveAttribute('href', '/shopping-list');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const profile = await page.request.put('/api/profile', {
    data: { level: 'Intermedio', onboardingCompleted: true },
  });
  expect(profile.ok()).toBe(true);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Guía para empezar' }).click();
  await expect(page.getByRole('heading', { name: 'Empezá con CocinaCore' })).toBeVisible();
});

test('professional welcome can be dismissed and guide remains available', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'guide-welcome');
  const { tenantId } = await resolveAuthenticatedE2EIdentity(page);
  const database = new Pool({ connectionString: validateE2ETargets(process.env).databaseUrl });
  try {
    await assertE2EDisposableIsolation(database);
    const result = await database.query(
      "update public.tenants set tenant_type = 'professional' where id = $1 and tenant_type = 'home'",
      [tenantId],
    );
    expect(result.rowCount).toBe(1);
  } finally {
    await database.end();
    await closeE2EDatabase();
  }
  await page.goto('/app');
  const welcome = page.getByRole('region', { name: 'Prepará tu cocina' });
  await expect(welcome).toBeVisible();
  if (process.env.GUIDE_REVIEW_DIR) await page.screenshot({ path: process.env.GUIDE_REVIEW_DIR + '/revision-bienvenida-v3.png', fullPage: true });
  await welcome.getByRole('link', { name: 'Continuar preparando mi cocina' }).click();
  await expect(page.getByRole('progressbar', { name: 'Pasos confirmados' })).toBeVisible();
  if (process.env.GUIDE_REVIEW_DIR) await page.screenshot({ path: process.env.GUIDE_REVIEW_DIR + '/revision-guia-v3.png', fullPage: true });
  await page.getByRole('link', { name: 'Explorar CocinaCore por mi cuenta' }).click();
  await welcome.getByRole('button', { name: 'Ahora no, quiero explorar' }).click();
  await page.reload();
  await expect(welcome).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Guía para empezar' })).toBeVisible();
});
