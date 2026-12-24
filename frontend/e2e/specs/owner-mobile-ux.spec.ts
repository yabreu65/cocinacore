import { test, expect } from '@playwright/test';
import { hasExplicitOwnerCredentials, injectOwnerAuth } from '../fixtures/auth';

test.describe('Owner mobile navigation', () => {
  test.skip(!hasExplicitOwnerCredentials(), 'Requires disposable platform-owner credentials.');

  test('matches the green admin theme and keeps mobile navigation accessible', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 667 });
    await injectOwnerAuth(page);
    await page.goto('/owner/global-books');
    const menu = page.getByRole('button', { name: 'Abrir menú de administración' });
    const header = page.locator('header').filter({ has: menu });
    const dialog = page.getByRole('dialog', { name: 'Menú de administración' });
    const nav = dialog.getByRole('navigation', { name: 'Administración móvil' });
    const quick = page.getByRole('navigation', { name: 'Navegación rápida de administración' });
    const drawer = page.locator('#mobile-owner-menu');
    const green = await header.evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(green).not.toBe('rgba(0, 0, 0, 0)');
    for (const width of [320, 390, 430]) {
      const height = width === 320 ? 667 : 844;
      await page.setViewportSize({ width, height });
      await expect(menu).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await expect(quick).toBeVisible();
      await expect(quick).toHaveCSS('background-color', green);
      await expect(quick.getByRole('link')).toHaveCount(5);
      await expect(quick.getByRole('link', { name: 'Biblioteca' })).toHaveAttribute(
        'aria-current',
        'page'
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      ).toBeLessThanOrEqual(1);
      for (const link of await quick.getByRole('link').all()) {
        const box = await link.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(box?.width).toBeGreaterThanOrEqual(44);
      }
      const footerBox = (await quick.boundingBox())!;
      expect(footerBox.y + footerBox.height).toBeCloseTo(height, 0);
      await menu.click();
      await expect(dialog).toBeVisible();
      await expect(drawer).toHaveCSS('background-color', green);
      await expect(nav.getByRole('link', { name: 'Biblioteca global' })).toHaveAttribute(
        'aria-current',
        'page'
      );
      await expect(dialog.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
      await expect(
        dialog.getByRole('button', { name: 'Cerrar menú de administración' })
      ).toBeFocused();
      await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
      await expect(
        page.locator('nav[aria-label="Navegación rápida de administración"]').filter({ visible: true })
      ).toHaveAttribute('inert', '');
      await page.keyboard.press('Shift+Tab');
      await expect(dialog.getByRole('button', { name: 'Cerrar sesión' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(menu).toBeFocused();
      await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const content = page.getByRole('main').locator(':scope > div').filter({ visible: true });
      const contentBottom = await content.evaluate(
        (node) =>
          node.getBoundingClientRect().bottom - parseFloat(getComputedStyle(node).paddingBottom)
      );
      expect(contentBottom).toBeLessThanOrEqual(footerBox.y + 1);
    }
    await menu.click();
    await nav.getByRole('link', { name: 'Resumen' }).click();
    await expect(page).toHaveURL(/\/owner$/);
    await expect(dialog).toHaveCount(0);
    await expect(quick.getByRole('link', { name: 'Resumen' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    for (const [label, path] of [
      ['Biblioteca', '/owner/global-books'],
      ['PDF', '/owner/global-pdfs'],
      ['Cargar', '/owner/global-pdfs/upload'],
      ['Estado', '/owner/system-health'],
    ]) {
      await quick.getByRole('link', { name: label, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(path + '$'));
      await expect(quick.getByRole('link', { name: label, exact: true })).toHaveAttribute(
        'aria-current',
        'page'
      );
      await expect(quick.locator('[aria-current="page"]')).toHaveCount(1);
    }
    await menu.click();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
    await expect(
      page.getByRole('navigation', { name: 'Administración', exact: true })
    ).toBeVisible();
    await expect(menu).toBeHidden();
    await expect(quick).toBeHidden();
  });
});
