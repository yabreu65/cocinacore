import { expect, test } from '@playwright/test';
import { injectAuth } from '../fixtures/auth';

test.describe('UX Bistró — páginas del hogar restantes', () => {
  test('Inventario expone existencias y acciones sin alterar cantidades', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await injectAuth(page);
    await page.route('**/api/inventory', (route) =>
      route.fulfill({
        status: 200,
        json: {
          items: [
            {
              id: '00000000-0000-4000-8000-000000000006',
              ingredient_name: 'Arroz',
              quantity: '1',
              unit: 'kg',
              category: 'Granos',
              expiration_date: '2027-04-25',
              purchase_location: 'Tienda',
              low_stock_threshold: 0.2,
              revision: 'rev-demo',
            },
          ],
        },
      })
    );
    await page.route('**/api/inventory/currency', (route) =>
      route.fulfill({ status: 200, json: { currency: 'COP', canManageCurrency: false } })
    );

    await page.goto('/recipes/inventory');
    await expect(page.getByRole('heading', { name: 'Inventario de ingredientes' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Agregar ingrediente' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Resumen del inventario' })).toBeVisible();
    await expect(page.getByText('Arroz', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mi despensa' })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    ).toBeLessThanOrEqual(1);
  });

  test('Planificador conserva los campos y la acción principal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await injectAuth(page);
    await page.route('**/api/meal-plan', (route) =>
      route.fulfill({ status: 200, json: { plan: null, content: null } })
    );
    await page.goto('/meal-planner');
    await expect(page.getByRole('heading', { name: 'Planificador de menú' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generar menú' })).toBeVisible();
    await expect(page.getByLabel('Comensales')).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Período', exact: true })).toBeVisible();
    await expect(page.getByLabel('Cocina base')).toBeHidden();
    await expect(page.getByLabel('Inicio del nuevo menú')).toBeVisible();
    await page.getByText('Preferencias adicionales (opcional)', { exact: true }).click();
    await expect(page.getByLabel('Cocina base')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    ).toBeLessThanOrEqual(1);
  });

  test('Compras muestra cantidades y ayuda secundaria sin guardar automáticamente', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await injectAuth(page);
    await page.route('**/api/shopping-list', (route) =>
      route.fulfill({ status: 200, json: { items: [] } })
    );
    await page.goto('/shopping-list');
      await page.getByRole('button', { name: 'Historial y gestión de compras' }).click();
    await expect(page.getByRole('heading', { name: 'Lista de compras' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Agregar', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tu lista está vacía' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Agregar ingrediente' })).toHaveAttribute(
      'href',
      '#shopping-ingredient-name'
    );
    const help = page.getByText('Cómo funcionan las cantidades y el inventario', { exact: true });
    await help.click();
    await expect(
      page.getByText('No se modifica la cantidad guardada', { exact: false })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Pendientes/ })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    ).toBeLessThanOrEqual(1);
  });

  test('Las cuatro rutas heredadas mantienen la redirección existente', async ({ page }) => {
    await injectAuth(page);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/app$/);
    await page.goto('/premium');
    await expect(page).toHaveURL(/\/app\/premium$/);
    await page.goto('/recipes/rating');
    await expect(page).toHaveURL(/\/recipes\/history$/);
  });
  test('Inventario sugiere unidades, conserva protección de lotes y permite seguir agregando', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await injectAuth(page);
    const items = [{ id: 'rice', ingredient_name: 'Arroz', quantity: '1', unit: 'kg', category: 'Granos', expiration_date: '2020-01-01', purchase_location: null, low_stock_threshold: null, revision: 'rev-demo' }];
    const writes: Array<Record<string, unknown>> = [];
    await page.route('**/api/inventory', async (route) => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        writes.push(body);
        const item = { id: 'new-' + writes.length, ingredient_name: String(body.ingredientName), quantity: String(body.quantity), unit: String(body.unit), category: String(body.category), expiration_date: '2020-01-01', purchase_location: null, low_stock_threshold: null, revision: 'rev-new' };
        items.push(item);
        await route.fulfill({ status: 201, json: { item } });
        return;
      }
      await route.fulfill({ json: { items } });
    });
    await page.route('**/api/inventory/currency', (route) => route.fulfill({ json: { currency: 'ARS', canManageCurrency: false } }));
    await page.goto('/recipes/inventory');
    await expect(page.getByRole('button', { name: 'Vencidos', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Agregar ingrediente' }).click();
    const name = page.getByLabel('Ingrediente', { exact: true });
    await name.fill('Arroz');
    await page.getByRole('textbox', { name: 'Cantidad disponible', exact: true }).fill('2');
    await page.getByRole('button', { name: 'Usar unidad sugerida: kg' }).click();
    await page.getByRole('button', { name: 'Guardar ingrediente' }).click();
    await expect(page.getByText('Ya existe', { exact: false })).toBeVisible();
    expect(writes).toHaveLength(0);
    await name.fill('Huevos');
    await page.getByLabel('Unidad', { exact: true }).selectOption('');
    await page.getByRole('button', { name: 'Usar unidad sugerida: unidad' }).click();
    await page.getByRole('textbox', { name: 'Cantidad disponible', exact: true }).fill('12');
    await page.getByLabel('Seguir agregando ingredientes después de guardar').check();
    await page.getByRole('button', { name: 'Guardar ingrediente' }).click();
    await expect(page.getByText('Ingrediente agregado. Podés añadir el siguiente.')).toBeVisible();
    await expect(name).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Guardar ingrediente' })).toBeEnabled();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ ingredientName: 'Huevos', quantity: '12', unit: 'unidad' });
    await name.fill('Leche');
    await page.getByRole('button', { name: 'Usar unidad sugerida: l' }).click();
    await page.getByRole('textbox', { name: 'Cantidad disponible', exact: true }).fill('2');
    await page.getByRole('button', { name: 'Guardar ingrediente' }).click();
    await expect(name).toHaveValue('');
    expect(writes).toHaveLength(2);
  });

});

test('Mi despensa agrupa lotes sin modificar sus cantidades y restablece el estado al cambiar categoría', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await injectAuth(page);
  const lot = (id:string, ingredient_name:string, quantity:string|null, unit:string|null, category:string, expiration_date:string|null) => ({
    id,ingredient_name,quantity,unit,category,expiration_date,purchase_location:null,low_stock_threshold:null,revision:'rev-'+id,
  });
  const items = [
    lot('a','Pechuga de pollo','500','g','Proteínas','2099-01-01'),
    lot('b','Pechuga de pollo','800','g','Aves','2099-01-02'),
    lot('c','Pechuga de pollo','1.5','kg','Aves','2099-01-03'),
    lot('d','Pechuga de pollo','200','g','Aves','2020-01-01'),
    lot('e','Pechuga de pollo',null,null,'Aves',null),
    ...Array.from({length:145},(_,i)=>lot('fruit-'+i,'Manzana '+i,'1','kg','Frutas','2099-01-01')),
  ];
  let writes=0;
  await page.route('**/api/inventory', route => {
    if(route.request().method()!=='GET') writes++;
    return route.fulfill({json:{items}});
  });
  await page.route('**/api/inventory/currency', route=>route.fulfill({json:{currency:'ARS',canManageCurrency:false}}));
  await page.goto('/recipes/inventory');
  const main=page.getByRole('main');
  const birds=main.getByRole('button',{name:/^Aves/});
  await expect(birds).toHaveAttribute('aria-expanded','false');
  await birds.click();
  const chicken=main.getByRole('button',{name:/^Pechuga de pollo/});
  await expect(chicken).toContainText('2,8 kg');
  await expect(chicken).toContainText('1 vencidos excluidos');
  await chicken.click();
  await expect(main.getByRole('heading',{name:'Pechuga de pollo',exact:true})).toHaveCount(5);
  await main.getByRole('button',{name:'Vencidos',exact:true}).click();
  await main.getByLabel('Filtrar categoría',{exact:true}).selectOption('Frutas');
  await expect(main.getByRole('heading',{name:'Manzana 0',exact:true})).toBeVisible();
  await expect(main.getByRole('heading',{name:'Pechuga de pollo',exact:true})).toHaveCount(0);
  await expect(main.getByLabel('Vencimiento',{exact:true})).toHaveValue('all');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  expect(writes).toBe(0);
});
