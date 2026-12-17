import { expect, test } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';

test('household budget survives reload and is isolated from another family', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'budget');
  const profile = await page.request.put('/api/profile', {
    data: { level: 'Intermedio', availableTimeMinutes: 30, onboardingCompleted: true },
  });
  expect(profile.ok()).toBe(true);
  const before = await page.request.get('/api/shopping-list/budget');
  expect(before.ok()).toBe(true);
  expect(await before.json()).toEqual({ settings: null, canManage: true });
  await page.goto('/shopping-list');
  await page.getByRole('button', { name: 'Economía familiar' }).click();
  await page.getByRole('button', { name: /^Presupuesto familiar/ }).click();
  await page.getByLabel('Moneda del presupuesto').selectOption('ARS');
  await page.getByLabel('Presupuesto semanal — límite').fill('75000');
  await page.getByLabel('Presupuesto mensual — límite').fill('300000');
  await page.getByLabel('Presupuesto de 14 días — límite').fill('120000');
  await page.getByLabel('Fecha de inicio del primer período').fill('2020-01-01');
  await page.getByRole('button', { name: 'Guardar presupuesto' }).click();
  await expect(page.getByText('Presupuesto guardado para toda la familia.')).toBeVisible();
  await expect(
    page.getByText('Saldo según compras registradas: ARS 75000.00', { exact: true })
  ).toBeVisible();
  const saved = await page.request.get('/api/shopping-list/budget');
  expect(saved.ok()).toBe(true);
  expect(await saved.json()).toMatchObject({
    settings: { weekly: '75000.00', monthly: '300000.00', fortnight: '120000.00', fortnightStart: '2020-01-01', currency: 'ARS' },
    canManage: true,
  });
  const current = ((await saved.json()) as { settings: { weekly: string; monthly: string; currency: string; timeZone: string } }).settings;
  const legacyUpdate = await page.request.put('/api/shopping-list/budget', { data: {
    weekly: current.weekly, monthly: current.monthly, currency: current.currency, timeZone: current.timeZone,
  } });
  expect(legacyUpdate.ok()).toBe(true);
  expect(await legacyUpdate.json()).toMatchObject({ settings: { fortnight: '120000.00', fortnightStart: '2020-01-01' } });
  const spend = await page.request.get(`/api/shopping-list/budget-spend?timeZone=${encodeURIComponent(current.timeZone)}`);
  expect(((await spend.json()) as { fortnightSpend: unknown }).fortnightSpend).not.toBeNull();
  await page.reload();
  await page.getByRole('button', { name: 'Economía familiar' }).click();
  await page.getByRole('button', { name: /^Presupuesto familiar/ }).click();
  await expect(page.getByLabel('Presupuesto semanal — límite')).toHaveValue('75000.00');
  await expect(page.getByLabel('Presupuesto mensual — límite')).toHaveValue('300000.00');
  await expect(page.getByLabel('Presupuesto de 14 días — límite')).toHaveValue('120000.00');
  await expect(page.getByLabel('Fecha de inicio del primer período')).toHaveValue('2020-01-01');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  );

  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const otherPage = await other.newPage();
    await signupIsolatedE2EUser(otherPage, 'budget-other');
    const result = await otherPage.request.get('/api/shopping-list/budget');
    expect(result.ok()).toBe(true);
    expect(await result.json()).toEqual({ settings: null, canManage: true });
  } finally {
    await other.close();
  }
});
