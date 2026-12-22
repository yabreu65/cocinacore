import { test, expect } from '@playwright/test';
import { injectAuth } from '../fixtures/auth';

test.describe('UX mobile: Inicio y navegación del hogar', () => {
  test('prioritizes mobile home tasks and opens the full menu without horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await injectAuth(page);
    await page.goto('/app');

    const quick = page.getByRole('navigation', { name: 'Navegación rápida' });
    await expect(quick).toBeVisible();
    await expect(quick.getByRole('link', { name: 'Inicio' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    for (const label of ['Recetas', 'Biblioteca', 'Planificar', 'Compras']) {
      await expect(quick.getByRole('link', { name: label })).toBeVisible();
    }
    await expect(page.getByRole('link', { name: 'Cocinar ahora', exact: true })).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Recetas de libros Consultar mi biblioteca/ })
    ).toHaveAttribute('href', '/recipes/search?source=books');
    await expect(page.getByRole('link', { name: /Mi despensa Ver lo que tengo/ })).toHaveAttribute(
      'href',
      '/recipes/inventory'
    );
    await expect(page.getByRole('link', { name: /Compras Ver lista pendiente/ })).toHaveAttribute(
      'href',
      '/shopping-list'
    );

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);

    const header = page.getByRole('banner', { name: 'Encabezado de CocinaCore' });
    const more = header.getByRole('button', { name: 'Abrir menú de navegación' });
    const green = await header.evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(green).not.toBe('rgba(0, 0, 0, 0)');
    await expect(quick).toHaveCSS('background-color', green);
    const selectedColor = await quick
      .getByRole('link', { name: 'Inicio' })
      .evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(selectedColor).not.toBe(green);
    expect(selectedColor).not.toBe('rgba(0, 0, 0, 0)');

    await expect(quick.getByRole('link')).toHaveCount(5);
    await expect(more).toBeVisible();
    expect((await more.boundingBox())!.y).toBeLessThan(60);
    await more.click();
    const dialog = page.getByRole('dialog', { name: 'Menú de navegación' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('link', { name: 'Perfil' })).toBeVisible();
    await expect(dialog.getByRole('link', { name: 'Inicio', exact: true })).toHaveCSS(
      'background-color',
      selectedColor
    );

    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    await expect(page.locator('header[aria-label="Encabezado de CocinaCore"]')).toHaveAttribute(
      'inert',
      ''
    );
    await dialog.getByRole('button', { name: 'Cerrar menú de navegación' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(more).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
    await more.click();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(more).toBeFocused();
    await quick.getByRole('link', { name: 'Biblioteca' }).click();
    await expect(page).toHaveURL(/\/library$/);
    await expect(quick.getByRole('link', { name: 'Biblioteca' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: width === 320 ? 667 : 844 });
      await expect(more).toBeVisible();
      await expect(quick.getByRole('link', { name: 'Biblioteca' })).toBeVisible();
      await expect(quick).toHaveCSS('background-color', green);
      await expect(quick.getByRole('link', { name: 'Biblioteca' })).toHaveCSS(
        'background-color',
        selectedColor
      );

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      ).toBeLessThanOrEqual(1);
      for (const link of await quick.getByRole('link').all()) {
        const box = await link.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(box?.width).toBeGreaterThanOrEqual(44);
      }
    }
    await more.click();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
  });

  test('preserves the desktop sidebar and hides the mobile quick navigation', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await injectAuth(page);
    await page.goto('/app');
    await expect(page.getByRole('navigation', { name: 'Navegación rápida' })).toBeHidden();
    await expect(page.locator('aside').getByRole('link', { name: 'CocinaCore' })).toBeVisible();
  });
});
