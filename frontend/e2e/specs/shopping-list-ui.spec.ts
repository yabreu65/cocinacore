import { expect, test } from '@playwright/test';
import { injectAuth } from '../fixtures/auth';

type ShoppingItem = {
  id: string;
  source: string;
  ingredient_name: string;
  quantity: string | null;
  status: 'pending' | 'purchased';
  created_at: string;
  updated_at: string;
  purchased_quantity?: string | null;
  purchased_unit?: string | null;
  purchase_price?: {amount:string;currency:string};
  transfer_inventory_item_id?: string | null;
  transferred_at?: string | null;
};

const plannerId = '7f3c2af1-9d68-4b1f-a49a-a8e6c415a0d2';
const manualItem: ShoppingItem = {
  id: 'manual-row-1',
  source: 'manual',
  ingredient_name: 'Tomates',
  quantity: '2 kg',
  status: 'pending',
  created_at: '2025-01-01T10:00:00.000Z',
  updated_at: '2025-01-01T10:00:00.000Z',
};
const plannerItem: ShoppingItem = {
  id: 'planner-row-1',
  source: `meal-plan:${plannerId}`,
  ingredient_name: 'Arroz',
  quantity: null,
  status: 'purchased',
  created_at: '2025-01-02T10:00:00.000Z',
  updated_at: '2025-01-02T10:00:00.000Z',
};

async function setupShoppingApi(
  page: Parameters<typeof injectAuth>[0],
  initialItems: ShoppingItem[] = []
) {
  let items = [...initialItems];
  let failNext: 'POST' | 'PATCH' | 'DELETE' | null = null;
  let failGroup: string | null = null;
  const requests: Array<{ method: string; body?: unknown; pathname: string }> = [];

  await page.route('**/api/shopping-list**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const body: unknown =
      method === 'POST' || method === 'PATCH' ? (request.postDataJSON() as unknown) : undefined;
    requests.push({ method, body, pathname: url.pathname });

    if (method === 'GET' && url.pathname === '/api/shopping-list') {
      await route.fulfill({ json: { items } });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/shopping-list/purchase-group') {
      const purchase = body as {
        groupKey: string;
        actualQuantity: string;
        purchasePrice?: {amount:string;currency:string};
        rows: Array<{ id: string; ingredientName: string; quantity: string | null }>;
      };
      if (purchase.groupKey === failGroup) {
        failGroup = null;
        await route.fulfill({ status: 500, json: { error: 'No se pudo confirmar la compra.' } });
        return;
      }
      const current = items.filter((item) =>
        purchase.rows.some(
          (r) =>
            r.id === item.id &&
            r.ingredientName === item.ingredient_name &&
            r.quantity === item.quantity &&
            item.status === 'pending'
        )
      );
      if (current.length !== purchase.rows.length) {
        await route.fulfill({ status: 409, json: { error: 'La lista cambió.' } });
        return;
      }
      const [quantity, unit] = purchase.actualQuantity.split(' ');
      if (purchase.groupKey === 'pending:huevos' && (unit !== 'unidad' || Number(quantity) < 26)) {
        await route.fulfill({
          status: 409,
          json: { error: 'La cantidad comprada no cubre lo necesario.' },
        });
        return;
      }
      const updated = current.map((item) => ({
        ...item,
        status: 'purchased' as const,
        transfer_inventory_item_id: 'inventory-'+purchase.groupKey,
        transferred_at: '2026-11-21T12:00:00Z',
        purchased_quantity: quantity,
        purchased_unit: unit,
        ...(purchase.purchasePrice?{purchase_price:purchase.purchasePrice}:{}),
      }));
      const changed = new Map(updated.map((r) => [r.id, r]));
      items = items.map((r) => changed.get(r.id) ?? r);
      await route.fulfill({
        json: {
          items: updated,
          inventoryItem: { id: 'inventory-'+purchase.groupKey, quantity, unit },
        },
      });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/shopping-list') {
      if (failNext === 'POST') {
        failNext = null;
        await route.fulfill({ status: 500, json: { error: 'No se pudo guardar el artículo.' } });
        return;
      }
      const submitted = body as { ingredientName: string; quantity: string | null; source: string };
      const item: ShoppingItem = {
        id: `created-${items.length + 1}`,
        source: submitted.source,
        ingredient_name: submitted.ingredientName,
        quantity: submitted.quantity,
        status: 'pending',
        created_at: '2025-01-03T10:00:00.000Z',
        updated_at: '2025-01-03T10:00:00.000Z',
      };
      items = [...items, item];
      await route.fulfill({ status: 201, json: { item } });
      return;
    }

    const itemId = url.pathname.split('/').at(-1);
    if (method === 'PATCH' && itemId) {
      if (failNext === 'PATCH') {
        failNext = null;
        await route.fulfill({ status: 500, json: { error: 'No se pudo cambiar el estado.' } });
        return;
      }
      const status = (body as { status: ShoppingItem['status'] }).status;
      const item = items.find((candidate) => candidate.id === itemId);
      if (!item) {
        await route.fulfill({ status: 404, json: { error: 'No encontrado.' } });
        return;
      }
      const updated = { ...item, status };
      items = items.map((candidate) => (candidate.id === itemId ? updated : candidate));
      await route.fulfill({ json: { item: updated } });
      return;
    }

    if (method === 'DELETE' && itemId) {
      if (failNext === 'DELETE') {
        failNext = null;
        await route.fulfill({ status: 500, json: { error: 'No se pudo eliminar el artículo.' } });
        return;
      }
      items = items.filter((candidate) => candidate.id !== itemId);
      await route.fulfill({ json: { ok: true } });
      return;
    }

    await route.fulfill({ status: 404, json: { error: 'Ruta no encontrada.' } });
  });

  return {
    requests,
    failPurchaseGroup: (group: string) => { failGroup = group; },
    fail: (method: 'POST' | 'PATCH' | 'DELETE') => {
      failNext = method;
    },
  };
}

async function openShoppingList(
  page: Parameters<typeof injectAuth>[0],
  items: ShoppingItem[] = [],
  detailed = true
) {
  await injectAuth(page);
  const api = await setupShoppingApi(page, items);
  await page.goto('/shopping-list');
  if (detailed) await page.getByRole('button', { name: 'Historial y gestión de compras' }).click();
  return api;
}

test.describe('Shopping List UI', () => {
  test('loads sections, counts, quantities, status, and private provenance labels', async ({
    page,
  }) => {
    await openShoppingList(page, [manualItem, plannerItem]);

    await expect(page.getByRole('heading', { name: 'Lista de compras' })).toBeVisible();
    await expect(page.getByRole('link', { name: /volver/i })).toHaveAttribute('href', '/app');
    await expect(page.getByRole('heading', { name: /pendientes\s*\(1\)/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /comprados\s*\(1\)/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tomates' })).toBeVisible();
    await expect(page.getByText('2 kg')).toBeVisible();
    await expect(page.getByText('Agregado manualmente')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Arroz' })).toBeVisible();
    await expect(page.getByText('Desde el planificador')).toBeVisible();
    await expect(page.getByText('Estado: Comprado', { exact: true })).toBeVisible();
    await expect(page.getByText(plannerId)).toHaveCount(0);
  });

  test('shows consolidated eggs and suggested commercial packages without changing stored rows', async ({
    page,
  }) => {
    const source: ShoppingItem[] = [
      { ...manualItem, id: 'egg-a', ingredient_name: 'Huevo', quantity: '11 unidad' },
      { ...manualItem, id: 'egg-b', ingredient_name: 'Huevos', quantity: '15 unidad' },
      { ...manualItem, id: 'rice-a', ingredient_name: 'Arroz blanco', quantity: '700 g' },
      { ...manualItem, id: 'rice-b', ingredient_name: 'Arroz blanco cocido', quantity: '500 g' },
    ];
    const api = await openShoppingList(page, source);

    await expect(page.getByRole('heading', { name: 'Pendientes (3)' })).toBeVisible();
    const eggs = page.getByRole('region', { name: 'Huevos consolidado' });
    await expect(eggs).toContainText('Necesario: 26 unidades');
    await expect(eggs).toContainText('Comprar: 1 cartón de 30 huevos');
    await eggs.getByText('Gestionar 2 registros de origen').click();
    await expect(eggs.getByRole('button', { name: 'Eliminar Huevo', exact: true })).toBeVisible();
    await expect(eggs.getByRole('button', { name: 'Eliminar Huevos', exact: true })).toBeVisible();

    const rice = page.getByRole('article').filter({
      has: page.getByRole('heading', { name: 'Arroz blanco', exact: true }),
    });
    await expect(rice).toContainText('Comprar: 1 paquete de 1 kg');
    const cooked = page.getByRole('article').filter({
      has: page.getByRole('heading', { name: 'Arroz blanco cocido', exact: true }),
    });
    await expect(cooked).not.toContainText('paquete de 1 kg');
    expect(api.requests.every((request) => request.method === 'GET')).toBe(true);
  });

  test('confirms a real carton of 30 for 26 eggs, records once and displays the receipt after reload', async ({
    page,
  }) => {
    const api = await openShoppingList(page, [
      { ...manualItem, id: 'egg-a', ingredient_name: 'Huevo', quantity: '11 unidad' },
      { ...manualItem, id: 'egg-b', ingredient_name: 'Huevos', quantity: '15 unidad' },
    ]);
    const grouped = page.getByRole('region', { name: 'Huevos consolidado' });
    await expect(grouped).toContainText('Necesario: 26 unidades');
    await grouped.getByText('Registrar compra individual', { exact: true }).click();
    await expect(grouped.getByLabel('Cantidad realmente comprada de Huevos')).toHaveValue('');
    await expect(grouped.getByText('Cantidad sugerida:')).toContainText('30 unidad');
    await expect(
      grouped.getByRole('button', { name: 'Confirmar compra e inventario' })
    ).toBeDisabled();
    await expect(grouped.getByLabel('Unidad de compra de Huevos')).toHaveValue('unidad');
    await grouped.getByLabel('Cantidad realmente comprada de Huevos').fill('25');
    await grouped.getByRole('button', { name: 'Confirmar compra e inventario' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'no cubre lo necesario' })
    ).toContainText('no cubre lo necesario');
    await expect(page.getByRole('heading', { name: 'Pendientes (1)' })).toBeVisible();

    await grouped.getByRole('button', { name: 'Compré lo sugerido' }).click();
    await expect(grouped.getByLabel('Cantidad realmente comprada de Huevos')).toHaveValue('30');
    expect(api.requests.filter((r) => r.method === 'POST' && r.pathname.endsWith('/purchase-group'))).toHaveLength(0);
    page.once('dialog', (d) => d.accept());
    await grouped.getByRole('button', { name: 'Confirmar compra e inventario' }).click();
    await expect(page.getByRole('heading', { name: 'Comprados (1)' })).toBeVisible();
    await expect(page.getByText(/Huevos: 30 unidad registrados en el inventario/)).toBeVisible();
    const posts = api.requests.filter(
      (r) => r.method === 'POST' && r.pathname.endsWith('/purchase-group')
    );
    expect(posts).toHaveLength(1); // invalid partial purchase is rejected before network call
    expect(posts[0]?.body).toMatchObject({
      groupKey: 'pending:huevos',
      actualQuantity: '30 unidad',
      rows: [
        { id: 'egg-a', ingredientName: 'Huevo', quantity: '11 unidad' },
        { id: 'egg-b', ingredientName: 'Huevos', quantity: '15 unidad' },
      ],
    });
    await page.reload();
    await page.getByRole('button', { name: 'Historial y gestión de compras' }).click();
    const bought = page.getByRole('region', { name: 'Huevos consolidado' });
    await expect(bought).toContainText('Necesario: 26 unidades');
    await expect(bought).toContainText('Comprado e ingresado al inventario: 30 unidades');
    expect(
      api.requests.filter((r) => r.method === 'POST' && r.pathname.endsWith('/purchase-group'))
    ).toHaveLength(1);
  });

  test('keeps long ingredient names visible beside wrapped actions', async ({ page }) => {
    const longIngredient = `Ingrediente ${'extraordinariamente-largo-'.repeat(20)}`;
    await openShoppingList(page, [{ ...manualItem, ingredient_name: longIngredient }]);

    const heading = page.getByRole('heading', { name: longIngredient });
    const article = page.getByRole('article').filter({ has: heading });
    await expect(heading).toBeVisible();
    await expect(article).toBeVisible();
    await expect(article.getByRole('button', { name: `Eliminar ${longIngredient}` })).toBeVisible();
    const bounds = await heading.boundingBox();
    expect(bounds?.width).toBeGreaterThan(0);
  });

  test('guides the user when both sections are empty', async ({ page }) => {
    await openShoppingList(page);

    await expect(page.getByText(/tu lista está vacía/i)).toBeVisible();
    await expect(
      page.getByText(
        'Cuando agregues ingredientes o confirmes los faltantes de un menú, aparecerán aquí.'
      )
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Agregar ingrediente' })).toHaveAttribute(
      'href',
      '#shopping-ingredient-name'
    );
    await expect(page.getByRole('link', { name: 'Ver planificador' })).toHaveAttribute(
      'href',
      '/meal-planner'
    );
    await expect(page.getByText('No tenés compras pendientes.')).toBeVisible();
    await expect(page.getByText('No hay compras marcadas como realizadas.')).toBeVisible();
  });

  test('creates with the exact manual payload, toggles only status, and confirms exact-row deletion', async ({
    page,
  }) => {
    const api = await openShoppingList(page, [manualItem, plannerItem]);

    await page.getByLabel(/ingrediente/i).fill('Leche');
    await page.getByRole('textbox', { name: 'Cantidad (opcional)', exact: true }).fill('1 litro');
    const manualAddForm = page.locator('form').filter({ has: page.getByLabel(/ingrediente/i) });
    await manualAddForm.getByRole('button', { name: 'Agregar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Leche' })).toBeVisible();
    expect(api.requests.find((request) => request.method === 'POST')?.body).toEqual({
      ingredientName: 'Leche',
      quantity: '1 litro',
      source: 'manual',
    });

    const tomatoes = page.getByRole('article').filter({ hasText: 'Tomates' });
    await tomatoes.getByRole('button', { name: /marcar como comprado/i }).click();
    await expect(page.getByRole('heading', { name: /pendientes\s*\(1\)/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /comprados\s*\(2\)/i })).toBeVisible();
    expect(api.requests.find((request) => request.method === 'PATCH')?.body).toEqual({
      status: 'purchased',
    });

    const rice = page.getByRole('article').filter({ hasText: 'Arroz' });
    await rice.getByRole('button', { name: /marcar como pendiente/i }).click();
    await expect(page.getByRole('heading', { name: /pendientes\s*\(2\)/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /comprados\s*\(1\)/i })).toBeVisible();
    expect(
      api.requests.filter((request) => request.method === 'PATCH').map((request) => request.body)
    ).toEqual([{ status: 'purchased' }, { status: 'pending' }]);

    page.once('dialog', (dialog) => dialog.accept());
    await tomatoes.getByRole('button', { name: /eliminar/i }).click();
    await expect(tomatoes).toHaveCount(0);
    expect(api.requests.find((request) => request.method === 'DELETE')?.pathname).toBe(
      '/api/shopping-list/manual-row-1'
    );
    for (const request of api.requests) {
      expect(JSON.stringify(request.body ?? {})).not.toMatch(/tenant|userId|user_id/i);
    }
  });

  test('retains state and announces controlled errors when create, status update, and delete fail', async ({
    page,
  }) => {
    const api = await openShoppingList(page, [manualItem]);

    api.fail('POST');
    await page.getByLabel(/ingrediente/i).fill('Queso');
    const manualAddForm = page.locator('form').filter({ has: page.getByLabel(/ingrediente/i) });
    await manualAddForm.getByRole('button', { name: 'Agregar', exact: true }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'No se pudo guardar el artículo.' })
    ).toBeVisible();
    await expect(page.getByText('Queso')).toHaveCount(0);

    api.fail('PATCH');
    const tomatoes = page.getByRole('article').filter({ hasText: 'Tomates' });
    await tomatoes.getByRole('button', { name: /marcar como comprado/i }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'No se pudo cambiar el estado.' })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /pendientes\s*\(1\)/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tomates' })).toBeVisible();

    api.fail('DELETE');
    page.once('dialog', (dialog) => dialog.accept());
    await tomatoes.getByRole('button', { name: /eliminar/i }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'No se pudo eliminar el artículo.' })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tomates' })).toBeVisible();
  });
  test('supermarket groups purchases, previews quantities and records only explicitly confirmed selections', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/api/inventory', (route) => route.fulfill({ json: { items: [{
      ingredient_name: 'Huevos', estimated_unit_price: '2', price_currency: 'ARS',
      price_reference_quantity: '1', price_reference_unit: 'unidad',
    }] } }));
    const api = await openShoppingList(page, [
      { ...manualItem, id: 'eggs', ingredient_name: 'Huevos', quantity: '26 unidad' },
      { ...manualItem, id: 'rice', ingredient_name: 'Arroz blanco', quantity: '700 g' },
      { ...manualItem, id: 'unknown', ingredient_name: 'Ingrediente por revisar', quantity: null },
    ], false);
    await page.getByText('Presupuesto orientativo de pendientes', { exact: true }).click();
    await expect(page.getByRole('heading', { name: /^Huevos ·/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Cereales y derivados ·/ })).toBeVisible();
    await expect(page.getByText('ARS 60.00', { exact: true })).toBeVisible();
    await expect(page.getByText('1 de 3 productos con precio', { exact: false })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Compré Ingrediente por revisar' })).toBeDisabled();
    await page.getByRole('checkbox', { name: 'Compré Huevos' }).click();
    await page.getByRole('checkbox', { name: 'Compré Arroz blanco' }).click();
    await page.getByRole('button', { name: 'Revisar compras (2)' }).click();
    await expect(page.getByLabel('Cantidad real de Huevos')).toHaveCount(0);
    await page.getByRole('region', { name: 'Huevos', exact: true }).getByRole('button', { name: 'Editar cantidad o precio' }).click();
    await page.getByRole('region', { name: 'Cereales y derivados', exact: true }).getByRole('button', { name: 'Editar cantidad o precio' }).click();
    await expect(page.getByLabel('Cantidad real de Huevos')).toHaveValue('30');
    await expect(page.getByLabel('Cantidad real de Arroz blanco')).toHaveValue('1');
    await expect(page.getByLabel('Unidad real de Arroz blanco')).toHaveValue('kg');
    const submit = page.getByRole('button', { name: 'Confirmar compras seleccionadas e inventario' });
    await page.getByLabel('Cantidad real de Huevos').fill('25');
    await expect(submit).toBeDisabled();
    await page.getByLabel('Cantidad real de Huevos').fill('30');
    await page.getByLabel('Precio total de Huevos',{exact:true}).fill('6500');
    await expect(submit).toBeDisabled();
    await page.getByLabel('Moneda de Huevos',{exact:true}).selectOption('ARS');
    await page.getByLabel('Precio total de Arroz blanco',{exact:true}).fill('2,50');
    await page.getByLabel('Moneda de Arroz blanco',{exact:true}).selectOption('USD');

    expect(api.requests.filter((r) => r.method === 'POST')).toHaveLength(0);
    page.once('dialog', (dialog) => dialog.dismiss());
    await submit.click();
    expect(api.requests.filter((r) => r.method === 'POST')).toHaveLength(0);
    page.once('dialog', (dialog) => dialog.accept());
    await submit.click();
    await expect(page.getByText('2 productos registrados en el inventario.')).toBeVisible();
    const spend=page.getByRole('heading',{name:'Gasto registrado en la lista'}).locator('..');
    await expect(spend).toContainText('ARS 6500.00');
    await expect(spend).toContainText('USD 2.50');
    await expect(spend).toContainText('2 de 2 compras físicas');

    await expect(page.getByRole('checkbox', { name: 'Compré Huevos' })).toHaveCount(0);
    expect(api.requests.filter((r) => r.method === 'POST' && r.pathname.endsWith('/purchase-group')).map((r) => r.body)).toEqual([
      expect.objectContaining({ groupKey: 'pending:huevos', actualQuantity: '30 unidad',purchasePrice:{amount:'6500.00',currency:'ARS'} }),
      expect.objectContaining({ groupKey: 'pending:arroz blanco', actualQuantity: '1 kg',purchasePrice:{amount:'2.50',currency:'USD'} }),
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });

  test('supermarket stops a partially confirmed batch and requires a fresh list before retry', async ({ page }) => {
    const api = await openShoppingList(page, [
      { ...manualItem, id: 'eggs', ingredient_name: 'Huevos', quantity: '26 unidad' },
      { ...manualItem, id: 'rice', ingredient_name: 'Arroz blanco', quantity: '700 g' },
      { ...manualItem, id: 'milk', ingredient_name: 'Leche', quantity: '1 l' },
    ], false);
    await page.route('**/api/inventory', (route) => route.fulfill({ json: { items: [] } }));
    api.failPurchaseGroup('pending:arroz blanco');
    for (const name of ['Huevos', 'Arroz blanco', 'Leche']) await page.getByRole('checkbox', { name: 'Compré ' + name }).click();
    await page.getByRole('button', { name: 'Revisar compras (3)' }).click();
    const submit = page.getByRole('button', { name: 'Confirmar compras seleccionadas e inventario' });
    page.once('dialog', (dialog) => dialog.accept());
    await submit.click();
    await expect(page.getByText('1 de 3 productos confirmados.', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Actualizar lista' })).toBeVisible();
    await expect(submit).toBeDisabled();
    expect(api.requests.filter((r) => r.method === 'POST' && r.pathname.endsWith('/purchase-group'))).toHaveLength(2);
    await page.getByRole('button', { name: 'Actualizar lista' }).click();
    await page.getByRole('button', { name: 'Historial y gestión de compras' }).click();
    await expect(page.getByRole('heading', { name: 'Pendientes (2)' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Comprados (1)' })).toBeVisible();
  });

  test('35 products can be checked without forms or writes and confirmed together', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const rows = Array.from({ length: 35 }, (_, i) => ({ ...manualItem, id: 'product-' + i, ingredient_name: 'Producto ' + i, quantity: '100 g' }));
    const api = await openShoppingList(page, rows, false);
    await expect(page.getByRole('region', { name: 'Modo supermercado' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /^Compré Producto/ })).toHaveCount(35);
    for (const [index, row] of rows.entries()) {
      const checkbox = page.getByRole('checkbox', { name: 'Compré ' + row.ingredient_name, exact: true });
      await checkbox.click();
      await expect(checkbox).toHaveCount(0);
      await expect(page.getByRole('button', { name: `Revisar compras (${index + 1})`, exact: true })).toBeVisible();
    }
    expect(api.requests.filter(r => r.method === 'POST')).toHaveLength(0);
    await page.getByRole('button', { name: 'Revisar compras (35)' }).click();
    await expect(page.getByLabel(/^Cantidad real de /)).toHaveCount(0);
    await expect(page.getByLabel(/^Precio total de /)).toHaveCount(0);
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Confirmar compras seleccionadas e inventario' }).click();
    await expect(page.getByText('35 productos registrados en el inventario.', { exact: true })).toBeVisible();
    expect(api.requests.filter(r => r.method === 'POST' && r.pathname.endsWith('/purchase-group'))).toHaveLength(35);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });

});

test('economy navigation protects unconfirmed supermarket selections', async ({ page }) => {
  const api = await openShoppingList(page, [manualItem], false);
  await page.getByRole('checkbox', { name: 'Compré Tomates' }).click();
  await expect(page.getByRole('button', { name: 'Revisar compras (1)' })).toBeEnabled();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Economía familiar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Revisar compras (1)' })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Economía familiar', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Herramientas de economía familiar' })).toBeVisible();
  await page.getByRole('button', { name: 'Comprar ahora', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Revisar compras (0)' })).toBeDisabled();
  expect(api.requests.filter(request=>request.method!=='GET')).toHaveLength(0);
});
