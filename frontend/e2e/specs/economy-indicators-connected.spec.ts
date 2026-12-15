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

test('mobile spending trends and replenishment use real isolated data and explicit confirmation', async ({
  page,
  browser,
}) => {
  await assertE2EDisposableIsolation(database);
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'economy-indicators');
  const identity = await resolveAuthenticatedE2EIdentity(page);
  expect(
    (
      await page.request.put('/api/shopping-list/budget', {
        data: { weekly: '10000', monthly: '40000', currency: 'ARS', timeZone: 'UTC' },
      })
    ).ok()
  ).toBe(true);
  const name = 'Arroz reposicion prueba';
  const stock = await database.query<{ id: string }>(
    `insert into public.recipe_inventory_items (tenant_id,user_id,ingredient_name,normalized_name,quantity,unit,low_stock_threshold)
      values ($1,$2,$3,$4,'0.5','kg',2) returning id`,
    [identity.tenantId, identity.userId, name, name.toLowerCase()]
  );
  const id = stock.rows[0].id;
  await database.query(
    `insert into public.inventory_movements (tenant_id,user_id,inventory_item_id,movement_type,quantity,unit,normalized_name,source,notes,created_at)
      values ($1,$2,$3,'purchase',1,'kg',$4,'shopping_list',$5,date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' - interval '1 month' + interval '1 day'),
             ($1,$2,$3,'purchase',1,'kg',$4,'shopping_list',$6,date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' - interval '2 months' + interval '1 day')`,
    [
      identity.tenantId,
      identity.userId,
      id,
      name.toLowerCase(),
      'shopping_purchase_v1:{"amount":"800.00","currency":"ARS"}',
      'shopping_purchase_v1:{"amount":"1000.00","currency":"ARS"}',
    ]
  );
  await page.goto('/shopping-list');
  await page.getByRole('button', { name: 'Ver lista detallada e historial' }).click();
  await page.getByText('Indicadores de ahorro familiar', { exact: true }).click();
  await page.getByRole('button', { name: 'Comparar gastos mensuales' }).click();
  await expect(
    page.getByText('Menor gasto registrado: ARS 200.00 (-20.0 %)', { exact: true })
  ).toBeVisible();
  await page.getByText('Sugerencias de reposición', { exact: true }).click();
  await page.getByRole('button', { name: 'Revisar qué falta reponer' }).click();
  const endpoint = '/api/shopping-list/replenishment?timeZone=UTC';
  const selection = { key: name.toLowerCase(), quantity: '1.5', unit: 'kg' };
  await expect(page.getByText('1.5 kg', { exact: true })).toBeVisible();
  expect(
    (await page.request.post(endpoint, { data: { ...selection, quantity: '1' } })).status()
  ).toBe(409);
  expect(
    (
      await database.query('select id from public.shopping_list_items where tenant_id=$1', [
        identity.tenantId,
      ])
    ).rows
  ).toHaveLength(0);
  await page.getByRole('button', { name: 'Agregar ' + name + ' a compras' }).click();
  await expect(page.getByText(name + ' agregado a la lista.', { exact: true })).toBeVisible();
  expect((await page.request.post(endpoint, { data: selection })).status()).toBe(409);
  expect(
    (
      await database.query(
        'select source,quantity,status from public.shopping_list_items where tenant_id=$1',
        [identity.tenantId]
      )
    ).rows
  ).toEqual([{ source: 'replenishment', quantity: '1.5 kg', status: 'pending' }]);
  expect(
    (await database.query('select quantity from public.recipe_inventory_items where id=$1', [id]))
      .rows
  ).toEqual([{ quantity: '0.5' }]);
  expect(
    (
      await database.query('select id from public.inventory_movements where tenant_id=$1', [
        identity.tenantId,
      ])
    ).rows
  ).toHaveLength(2);
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const otherPage = await other.newPage();
    await signupIsolatedE2EUser(otherPage, 'economy-other');
    expect(await (await otherPage.request.get(endpoint)).json()).toEqual({ items: [] });
    expect((await otherPage.request.post(endpoint, { data: selection })).status()).toBe(409);
    expect(
      await (await otherPage.request.get('/api/shopping-list/savings?timeZone=UTC')).json()
    ).toMatchObject({ comparisons: [] });
  } finally {
    await other.close();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  );
});
