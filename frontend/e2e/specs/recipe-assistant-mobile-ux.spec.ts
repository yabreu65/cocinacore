import { test, expect } from '@playwright/test';
import { injectAuth } from '../fixtures/auth';

const generated = {
  title: 'Pollo al horno con verduras',
  recipe: 'Pollo al horno con verduras.\nCocinar el pollo y las verduras.',
  preparation: 'Cocinar el pollo y las verduras.',
  structuredIngredients: [
    { name: 'Pollo', normalized_name: 'pollo', quantity: 500, unit: 'g', structured: true },
  ],
  recipeHistoryId: '00000000-0000-4000-8000-000000000123',
  servings: 4,
  ragContextUsed: false,
  sources: [],
};

test.describe('Asistente de recetas: experiencia móvil', () => {
  test('makes the primary action reachable before the bottom nav and preserves PDF mode and review', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await injectAuth(page);

    let body: Record<string, unknown> | null = null;
    await page.route('**/api/recipe-generate', async (route) => {
      body = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ status: 200, json: generated });
    });
    await page.goto('/recipes/search');
    await expect(page.getByRole('heading', { name: 'Buscar recetas' })).toBeVisible();

    const button = page.getByRole('button', { name: 'Generar receta' });
    const nav = page.getByRole('navigation', { name: 'Navegación rápida' });
    await expect(nav).toBeVisible();
    await button.scrollIntoViewIfNeeded();
    const [buttonBox, navBox] = await Promise.all([button.boundingBox(), nav.boundingBox()]);
    expect(buttonBox).not.toBeNull();
    expect(navBox).not.toBeNull();
    expect(buttonBox!.y + buttonBox!.height).toBeLessThanOrEqual(navBox!.y);

    await page.getByLabel('Modo').selectOption('rag');
    await expect(
      page.getByText('Por defecto, CocinaCore consulta todas tus fuentes disponibles.')
    ).toBeVisible();
    await page.getByLabel(/Quiero cocinar con/).fill('pollo\nzanahoria');
    await page.getByLabel('Restricciones (separadas por comas)').fill('sin leche');
    await page.getByText('Ponerle nombre a mi receta').click();
    await page.getByLabel('Nombre de receta (opcional)').fill('Pollo con verduras');

    await button.click();
    await expect(page.getByRole('heading', { name: generated.title })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Importar al recetario' })).toBeVisible();
    expect(body).toMatchObject({
      mode: 'rag',
      strictIngredients: true,
      ingredients: ['pollo', 'zanahoria'],
      recipeName: 'Pollo con verduras',
      culinaryProfile: { avoid: ['sin leche'] },
    });
    await expect(
      page.getByText('No se encontró contexto documental relevante para esta receta.')
    ).toBeVisible();

    await page.getByRole('button', { name: 'Importar al recetario' }).click();
    await expect(page.getByRole('button', { name: 'Confirmar y guardar' })).toBeVisible();
    await expect(button).toBeDisabled();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    ).toBeLessThanOrEqual(1);
  });

  test('keeps the planned recipe name visible when arriving from the meal planner', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await injectAuth(page);
    await page.goto('/recipes/search?slot=lunch&title=Pollo%20al%20horno&ingredient=pollo');
    await expect(page.getByText('Receta que elegiste: Pollo al horno')).toBeVisible();
    await expect(page.getByLabel('Nombre de receta (opcional)')).toHaveValue('Pollo al horno');
    await expect(page.getByLabel(/Quiero cocinar con/)).toHaveValue('pollo');
  });

  test('keeps desktop navigation and accessible generation inputs', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await injectAuth(page);
    await page.goto('/recipes/search');
    await expect(page.getByRole('heading', { name: 'Buscar recetas' })).toBeVisible();
    await expect(page.getByLabel('Modo')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Navegación rápida' })).toBeHidden();
    await expect(page.locator('aside').getByRole('link', { name: 'CocinaCore' })).toBeVisible();
  });
  test('prepares the book search and uses registered household size, with an editable serving count', async ({ page }) => {
    await injectAuth(page);
    await page.route('**/api/profile', (route) => route.fulfill({ json: {
      profile: { householdMembers: [
        { name: 'Persona A', ageGroup: 'adult' },
        { name: 'Persona B', ageGroup: 'adult' },
        { name: 'Persona C', ageGroup: 'child' },
      ] },
    } }));
    let submitted: Record<string, unknown> | null = null;
    await page.route('**/api/recipe-generate', (route) => {
      submitted = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: { ...generated, servings: 2 } });
    });
    await page.goto('/recipes/search?source=books');
    await expect(page.getByLabel('Modo')).toHaveValue('rag');
    await expect(page.getByLabel('Comensales')).toHaveValue('3');
    expect(submitted).toBeNull();
    await page.getByLabel('Comensales').fill('2');
    await page.getByRole('button', { name: 'Sorprendeme' }).click();
    await page.getByRole('button', { name: 'Generar receta' }).click();
    await expect(page.getByRole('heading', { name: generated.title })).toBeVisible();
    expect(submitted).toMatchObject({ mode: 'rag', peopleCount: 2 });
  });

  test('a late profile response does not overwrite a manually selected number', async ({ page }) => {
    await injectAuth(page);
    let release: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/profile', async (route) => {
      await pending;
      await route.fulfill({ json: { profile: { householdMembers: [{ name: 'Persona A', ageGroup: 'adult' }] } } });
    });
    try {
      await page.goto('/recipes/search');
      await page.getByLabel('Comensales').fill('5');
      const response = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/profile');
      release();
      await response;
      await expect(page.getByLabel('Comensales')).toHaveValue('5');
    } finally { release(); }
  });

  test('a Today handoff keeps the explicit serving count instead of consulting the profile', async ({ page }) => {
    await injectAuth(page);
    await page.goto('/recipes/search?slot=lunch&title=Arroz&ingredient=arroz&servings=2');
    await expect(page.getByLabel('Comensales')).toHaveValue('2');
  });

});

test('selects real pantry names without changing stock, and retains manual ingredients',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await injectAuth(page);
  let writes=0;
  let generatedBody:unknown;
  await page.route('**/api/inventory',route=>{
    if(route.request().method()!=='GET')writes++;
    return route.fulfill({json:{items:[
      {ingredient_name:'Pollo',quantity:'500',unit:'g',category:'Aves',expiration_date:'2099-01-01',low_stock_threshold:null},
      {ingredient_name:'Pollo',quantity:'1',unit:'kg',category:'Aves',expiration_date:'2099-01-02',low_stock_threshold:null},
      {ingredient_name:'Vencido',quantity:'1',unit:'kg',category:'Otros',expiration_date:'2020-01-01',low_stock_threshold:null},
      {ingredient_name:'Limón',quantity:null,unit:null,category:'Frutas',expiration_date:null,low_stock_threshold:null},
    ]}});
  });
  await page.route('**/api/recipe-generate',route=>{generatedBody=route.request().postDataJSON() as unknown;return route.fulfill({json:generated})});
  await page.goto('/recipes/search?source=books');
  await page.getByLabel(/Quiero cocinar con/).fill('arroz');
  await page.getByRole('button',{name:'Elegir de mi despensa'}).click();
  await expect(page.getByRole('button',{name:'Pollo',exact:true})).toContainText('1,5 kg');
  await expect(page.getByRole('button',{name:'Vencido',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Pollo',exact:true}).click();
  await page.getByRole('searchbox',{name:'Buscar en mi despensa'}).fill('limon');
  await expect(page.getByRole('button',{name:'Limón',exact:true})).toContainText('Revisar cantidad o fecha');
  await page.getByRole('button',{name:'Limón',exact:true}).click();
  await expect(page.getByLabel(/Quiero cocinar con/)).toHaveValue('arroz\nPollo\nLimón');
  await page.getByRole('button',{name:'30 min',exact:true}).click();
  await page.getByRole('button',{name:'Generar receta',exact:true}).click();
  await expect(page.getByRole('heading',{name:generated.title})).toBeVisible();
  expect(generatedBody).toMatchObject({mode:'rag',ingredients:['arroz','Pollo','Limón'],availableTimeMinutes:30});
  expect(writes).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('selects one authorized book on mobile and sends only its typed identifier',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await injectAuth(page);
  const id='00000000-0000-4000-8000-000000000123';
  let body:unknown;
  await page.route('**/api/library/searchable-books',route=>route.fulfill({json:{books:[{id,title:'Mis salsas',library:'private'}]}}));
  await page.route('**/api/recipe-generate',route=>{body=route.request().postDataJSON();return route.fulfill({json:generated});});
  await page.goto('/recipes/search?slot=lunch&title=Pollo&ingredient=pollo');
  await expect(page.getByLabel('Fuente bibliográfica')).toHaveValue('all');
  await page.getByLabel('Fuente bibliográfica').selectOption('book');
  await expect(page.getByRole('button',{name:'Generar receta'})).toBeDisabled();
  await page.getByLabel('Libro',{exact:true}).selectOption('private:'+id);
  await page.getByRole('button',{name:'Generar receta'}).click();
  await expect(page.getByRole('heading',{name:generated.title})).toBeVisible();
  expect(body).toMatchObject({mode:'rag',libraryScope:{kind:'book',library:'private',bookId:id}});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});
