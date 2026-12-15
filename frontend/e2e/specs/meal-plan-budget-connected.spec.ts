import { expect, test } from '@playwright/test';
import { Pool } from 'pg';
import { validateE2ETargets } from '../database-target';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import {
  assertE2EDisposableIsolation,
  closeE2EDatabase,
  resolveAuthenticatedE2EIdentity,
} from '../fixtures/database';

const database = new Pool({ connectionString: validateE2ETargets(process.env).databaseUrl });

test.afterAll(async () => {
  await database.end();
  await closeE2EDatabase();
});

test('mobile budget check uses actual shortages, saved limits and isolated plan scope', async ({
  page,
  browser,
}) => {
  await assertE2EDisposableIsolation(database);
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'budget-menu');
  const identity = await resolveAuthenticatedE2EIdentity(page);
  const budget = { weekly: '100', monthly: '50', currency: 'ARS', timeZone: 'UTC' };
  expect((await page.request.put('/api/shopping-list/budget', { data: budget })).ok()).toBe(true);
  const now = new Date().toISOString();
  const plan = {
    period: 'week',
    dayCount: 7,
    schedule: {
      startDate: now.slice(0, 10),
      timeZone: 'UTC',
      confirmedAt: now,
      portionConfirmation: { peopleCount: 2, confirmedAt: now },
    },
    days: Array.from({ length: 7 }, (_, index) => ({
      dayIndex: index + 1,
      label: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][index],
      meals: (['breakfast', 'lunch', 'dinner'] as const).map((mealType) => ({
        mealType,
        title: 'Arroz de prueba',
        description: null,
        ingredients: [{ name: 'Arroz de prueba', quantity: 1, unit: 'kg' }],
      })),
    })),
  };
  await database.query(
    `insert into public.recipe_inventory_items
      (tenant_id,user_id,ingredient_name,normalized_name,quantity,unit,expiration_date,estimated_unit_price,price_currency,price_reference_quantity,price_reference_unit)
      values ($1,$2,'Arroz de prueba','arroz de prueba','20.5','kg','2999-12-31',80,'ARS',1,'kg')`,
    [identity.tenantId, identity.userId]
  );
  const result = await database.query<{ id: string }>(
    `insert into public.user_meal_plans
       (tenant_id,user_id,people_count,period,mode,base_cuisine,fusion_cuisines,fusion_intensity,restrictions,inventory_snapshot,calendar_payload,ai_content)
       values ($1,$2,2,'week','balanced_ai','E2E','{}','media','{}','{"inventoryLines":[]}'::jsonb,$3::jsonb,'E2E budget plan') returning id`,
    [identity.tenantId, identity.userId, JSON.stringify(plan)]
  );
  const id = result.rows[0].id;
  const url = `/api/meal-plan/budget-check?mealPlanId=${id}&horizon=7`;
  await page.goto('/meal-planner');
  await expect(page.getByRole('heading', { name: 'Compras anticipadas' })).toBeVisible();
  await page.getByRole('button', { name: 'Evaluar presupuesto del menú' }).click();
  await expect(
    page.getByText('Dentro del saldo registrado según los precios disponibles.')
  ).toBeVisible();
  await expect(page.getByText('ARS 40.00', { exact: true })).toBeVisible();
  expect(
    (
      await page.request.put('/api/shopping-list/budget', { data: { ...budget, monthly: '30' } })
    ).ok()
  ).toBe(true);
  await page.getByRole('button', { name: 'Actualizar evaluación económica' }).click();
  await expect(page.getByText('Los precios conocidos superan el saldo registrado.')).toBeVisible();
  expect(await (await page.request.get(url)).json()).toMatchObject({
    status: 'over',
    target: { amount: '30.00' },
    cost: { amount: '40.00' },
  });
  expect(
    (
      await database.query('select * from public.shopping_list_items where tenant_id=$1', [
        identity.tenantId,
      ])
    ).rows
  ).toHaveLength(0);
  expect(
    (
      await database.query(
        'select quantity from public.recipe_inventory_items where tenant_id=$1',
        [identity.tenantId]
      )
    ).rows
  ).toEqual([{ quantity: '20.5' }]);
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const otherPage = await other.newPage();
    await signupIsolatedE2EUser(otherPage, 'budget-menu-other');
    expect((await otherPage.request.get(url)).status()).toBe(404);
  } finally {
    await other.close();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  );
});
