import { expect, test } from '@playwright/test';
import { Pool } from 'pg';
import { validateE2ETargets } from '../database-target';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import {
  assertE2EDisposableIsolation,
  closeE2EDatabase,
  resolveAuthenticatedE2EIdentity,
} from '../fixtures/database';
const db = new Pool({ connectionString: validateE2ETargets(process.env).databaseUrl });
test.afterAll(async () => {
  await db.end();
  await closeE2EDatabase();
});
test('C03 two dishes from a confirmed plan, quantities, progress, edit, reset and no writes', async ({
  page,
}) => {
  await assertE2EDisposableIsolation(db);
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'batch-regression');
  const { tenantId, userId } = await resolveAuthenticatedE2EIdentity(page);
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
    days: Array.from({ length: 7 }, (_, i) => ({
      dayIndex: i + 1,
      label: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][i],
      meals: (['breakfast', 'lunch', 'dinner'] as const).map((mealType) => ({
        mealType,
        title: 'Arroz ' + (i + 1) + ' ' + mealType,
        description: null,
        prepMinutes: i === 0 ? 30 : 45,
        ingredients: [{ name: 'Arroz', quantity: i === 0 ? 150 : 200, unit: 'g' }],
      })),
    })),
  };
  const { rows } = await db.query<{ id: string }>(
    `insert into public.user_meal_plans
  (tenant_id,user_id,people_count,period,mode,base_cuisine,fusion_cuisines,fusion_intensity,restrictions,inventory_snapshot,calendar_payload,ai_content)
  values ($1,$2,2,'week','balanced_ai','E2E','{}','media','{}','{"inventoryLines":[]}'::jsonb,$3::jsonb,'E2E batch') returning id`,
    [tenantId, userId, JSON.stringify(plan)]
  );
  const state = async () =>
    (
      await db.query<{ calendar_payload: unknown; stock: string; shopping: string; movements: string }>(
        `select calendar_payload,
    (select count(*) from public.recipe_inventory_items where tenant_id=$2) as stock,
    (select count(*) from public.shopping_list_items where tenant_id=$2) as shopping,
    (select count(*) from public.inventory_movements where tenant_id=$2) as movements
    from public.user_meal_plans where id=$1 and tenant_id=$2`,
        [rows[0].id, tenantId]
      )
    ).rows;
  const before = await state();
  await page.goto('/meal-planner');
  const group = page
    .locator('details')
    .filter({ has: page.locator('summary').filter({ hasText: 'Cocinar por lotes' }) })
    .last();
  await group.locator('summary').filter({ hasText: 'Cocinar por lotes' }).click();
  const organize = group.getByRole('button', { name: /Organizar mi cocina/ });
  await expect(organize).toBeDisabled();
  await group.getByRole('checkbox', { name: /Arroz 1 lunch/ }).check();
  await group.getByRole('checkbox', { name: /Arroz 2 lunch/ }).check();
  await organize.click();
  await expect(group.getByText('350 g', { exact: true })).toBeVisible();
  await expect(group.getByText(/75 min si cocinas/)).toBeVisible();
  await expect(group.getByRole('checkbox').first()).toHaveAccessibleName(/Arroz 2 lunch/);
  const bar = group.getByRole('progressbar', { name: 'Platos preparados' });
  await expect(bar).toHaveAttribute('aria-valuenow', '0');
  await group.getByRole('checkbox').first().check();
  await expect(group.getByText('50%', { exact: true })).toBeVisible();
  await group.getByRole('checkbox').last().check();
  await expect(group.getByText('¡Tanda lista!')).toBeVisible();
  await expect(bar).toHaveAttribute('aria-valuenow', '2');
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  }
  await group.getByRole('button', { name: 'Cambiar platos' }).click();
  await group.getByRole('checkbox', { name: /Arroz 2 lunch/ }).uncheck();
  await organize.click();
  await expect(group.getByText('150 g', { exact: true })).toBeVisible();
  await group.getByRole('button', { name: 'Organizar otra tanda' }).click();
  await expect(organize).toBeDisabled();
  expect(await state()).toEqual(before);
});
