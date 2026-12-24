import { expect, test } from '@playwright/test';
import { Pool } from 'pg';
import { validateE2ETargets } from '../database-target';
import { hasExplicitOwnerCredentials, injectOwnerAuth, signupIsolatedE2EUser } from '../fixtures/auth';
import { assertE2EDisposableIsolation, resolveAuthenticatedE2EIdentity, closeE2EDatabase } from '../fixtures/database';

test.afterAll(async () => closeE2EDatabase());

test('ADM02 owner-only customer households, genuine trial state, search and mobile layout', async ({ page }) => {
  test.skip(!hasExplicitOwnerCredentials(), 'Requires disposable owner credentials.');
  const db = new Pool({ connectionString: validateE2ETargets(process.env).databaseUrl });
  try {
    await assertE2EDisposableIsolation(db);
    const customer = await signupIsolatedE2EUser(page, 'adm02-households');
    const identity = await resolveAuthenticatedE2EIdentity(page);
    await db.query("update public.tenants set name='ADM02 Familia de prueba', trial_started_at=now()-interval '20 days', trial_ends_at=now()-interval '1 day', trial_soft_blocked_at=null where id=$1", [identity.tenantId]);
    await page.goto('/owner/tenants');
    await expect(page).toHaveURL(/\/app/);
    await page.context().clearCookies();
    await injectOwnerAuth(page);
    await page.goto('/owner/tenants');
    const row = page.getByRole('listitem').filter({ hasText: 'ADM02 Familia de prueba' });
    await expect(row).toContainText('Prueba vencida');
    await expect(row).toContainText('Usuarios de clientes');
    await expect(row.getByText('1', { exact: true })).toBeVisible();
    expect(await page.content()).not.toContain(customer.email);
    for (const width of [320, 390, 430, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Abrir menú de administración' }).click();
    await expect(page.getByRole('navigation', { name: 'Administración móvil' }).getByRole('link', { name: 'Hogares', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Escape');
    await page.getByRole('combobox', { name: 'Estado de prueba' }).selectOption('En prueba');
    await page.getByRole('searchbox', { name: 'Buscar hogar' }).fill('ADM02 Familia de prueba');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.getByText('No hay hogares que coincidan con los filtros.')).toBeVisible();
    await page.getByRole('link', { name: 'Limpiar' }).click();
    await expect(row).toBeVisible();
  } finally {
    await db.end();
  }
});
