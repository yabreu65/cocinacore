import { test, expect } from '@playwright/test';
import { hasExplicitOwnerCredentials, injectOwnerAuth } from '../fixtures/auth';

test.describe('Owner mobile navigation', () => {
  test.skip(!hasExplicitOwnerCredentials(), 'Requires disposable platform-owner credentials.');

  test('keeps the upper menu accessible on small screens and closes it on navigation', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 667 });
    await injectOwnerAuth(page);
    await page.goto('/owner/global-books');
    const menu = page.locator('header summary').filter({ hasText: 'Menú' });
    const nav = page.getByRole('navigation', { name: 'Administración móvil' });
    const shellHeader = page
      .locator('header')
      .filter({ has: page.locator('summary').filter({ hasText: 'Menú' }) });
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: width === 320 ? 667 : 844 });
      await expect(menu).toBeVisible();
      await expect(nav).toBeHidden();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      ).toBeLessThanOrEqual(1);
      await menu.click();
      await expect(nav).toBeVisible();
      await expect(nav.getByRole('link', { name: 'Biblioteca global' })).toHaveAttribute(
        'aria-current',
        'page'
      );
      await expect(shellHeader.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(nav).toBeHidden();
      await expect(menu).toBeFocused();
    }
    await menu.click();
    await nav.getByRole('link', { name: 'Resumen' }).click();
    await expect(page).toHaveURL(/\/owner$/);
    await expect(nav).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(
      page.getByRole('navigation', { name: 'Administración', exact: true })
    ).toBeVisible();
    await expect(menu).toBeHidden();
  });
});
