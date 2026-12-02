import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

interface ProviderRequestCapture {
  pathname: string;
  body: {
    contents?: Array<{
      parts?: Array<{ text?: string }>;
    }>;
  };
}

interface ProviderCapture {
  generationCallCount: number;
  requests: ProviderRequestCapture[];
}

async function providerCaptureUrl(path: string): Promise<string> {
  const port = process.env.E2E_PROVIDER_PORT;
  if (!port || !/^\d+$/.test(port)) throw new Error('E2E provider port is unavailable.');
  return `http://127.0.0.1:${port}${path}`;
}

test('connects saved culinary context to safe Today recommendations and recipe handoff', async ({
  page,
}) => {
  test.skip(
    process.env.COCINACORE_ISOLATED_E2E !== '1',
    'Requires the isolated E2E runner to prevent creating data in the default environment.'
  );

  const uniqueId = randomUUID();
  const email = `m2-today-e2e-${uniqueId}@cocinacore.local`;
  const password = `M2TodayE2E!${randomUUID()}`;
  const fullName = `M2Today Synthetic ${uniqueId}`;
  const profileFullName = `M2Today Profile ${uniqueId}`;
  const memberName = `M2Household Synthetic ${uniqueId}`;
  const adultMemberName = `M2Adult Synthetic ${uniqueId}`;
  const signupResponse = await page.request.post('/api/auth/signup', {
    data: { email, password, confirmPassword: password, fullName, termsAccepted: true },
  });
  expect(signupResponse.ok()).toBe(true);

  // Save historical name data without exposing it to the provider.
  await page.goto('/profile');
  const legacy=await page.evaluate(async data=>{const r=await fetch('/api/profile',{method:'PUT',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(data)});return {status:r.status,body:await r.text()};},{fullName:profileFullName,householdMembers:[{name:memberName,ageGroup:'child'},{name:adultMemberName,ageGroup:'adult'}]});
  expect(legacy.status,legacy.body).toBe(200);
  await page.reload();
  const nav=page.getByRole('navigation',{name:'Secciones del perfil'});
  const open=async(title:string)=>{await nav.getByRole('button',{name:new RegExp('^'+title)}).click();};
  const save=async()=>{await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Cambios guardados.'})).toBeVisible();await page.getByRole('button',{name:'Perfil',exact:true}).click();};
  await open('Alimentación y salud');
  await page.locator('summary').filter({hasText:'Alergias alimentarias'}).click();
  await page.getByLabel('Otras alergias',{exact:true}).fill('peanut');
  await page.getByRole('button',{name:'Añadir a Otras alergias',exact:true}).click();await save();
  await open('Mi hogar');await page.getByRole('button',{name:'Añadir Adultos mayores',exact:true}).click();await page.getByRole('button',{name:'Quitar Adultos mayores',exact:true}).click();
  // Explicitly change a count to store the mobile section.
  await page.getByRole('button',{name:'Añadir Adultos mayores',exact:true}).click();await save();
  await open('Tiempo para cocinar');await page.getByRole('button',{name:'Personalizado',exact:true}).click();await page.getByLabel('Minutos (5–240)').fill('240');await save();
  await open('Mi cocina');await page.locator('summary').filter({hasText:'Cocción'}).first().click();await page.getByRole('button',{name:'Horno',exact:true}).click();await page.getByRole('button',{name:'Freidora de aire',exact:true}).click();await save();
  await page.reload();
  await expect(page.getByRole('heading',{name:'Mi perfil culinario',exact:true})).toBeVisible();
  await expect(nav.getByRole('button',{name:/Mi hogar/})).toContainText('3 comensales');
  await expect(nav.getByRole('button',{name:/Alimentación y salud/})).toContainText('1 alergias');
  await expect(nav.getByRole('button',{name:/Tiempo para cocinar/})).toContainText('240 minutos');

  // Complete the first-run prerequisites from the authenticated browser context.
  // Keep the same session used to save and reload the culinary preferences.
  const setupStatus = await page.evaluate(async () => {
    const onboarding = await fetch('/api/profile', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level: 'Intermedio', onboardingCompleted: true }),
    });
    if (!onboarding.ok) return { onboarding: onboarding.status, inventory: null };
    const inventory = await fetch('/api/inventory', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ingredientName: 'rice', quantity: '2', unit: 'kg' }),
    });
    return { onboarding: onboarding.status, inventory: inventory.status };
  });
  expect(setupStatus).toEqual({ onboarding: 200, inventory: 201 });

  await page.goto('/app');
  await expect(page.getByRole('heading', { name: '¿Qué cocino hoy?' })).toBeVisible();
  const resetResponse = await fetch(await providerCaptureUrl('/__e2e/reset'), { method: 'POST' });
  expect(resetResponse.ok).toBe(true);

  await page.getByRole('radio', { name: 'Almuerzo' }).click();
  await page.getByRole('button', { name: 'Ver opciones' }).click();
  await expect(page.getByRole('heading', { name: 'Opciones para Almuerzo' })).toBeVisible();
  const todaySection = page.getByRole('region', { name: '¿Qué cocino hoy?' });
  const safeTitles = ['Tomato rice bowl', 'Bean and corn tacos', 'Spinach pasta'];
  for (const title of safeTitles) {
    await expect(todaySection.getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
  await expect(todaySection.getByRole('heading', { name: 'Peanut bowl', exact: true })).toHaveCount(
    0
  );
  await expect(todaySection.getByRole('article')).toHaveCount(3);

  const captureResponse = await fetch(await providerCaptureUrl('/__e2e/requests'));
  expect(captureResponse.ok).toBe(true);
  const capture = (await captureResponse.json()) as ProviderCapture;
  expect(capture.generationCallCount).toBe(1);
  const todayRequest = capture.requests.find((entry) =>
    entry.pathname.endsWith(':generateContent')
  );
  expect(Boolean(todayRequest)).toBe(true);
  const prompt = todayRequest?.body.contents?.[0]?.parts?.[0]?.text ?? '';
  const contextMarker = 'Trusted meal context JSON:\n';
  const contextStart = prompt.indexOf(contextMarker);
  const contextEnd = prompt.indexOf('\nOptional trusted cookbook text', contextStart);
  const contextText =
    contextStart < 0
      ? ''
      : prompt.slice(contextStart + contextMarker.length, contextEnd < 0 ? undefined : contextEnd);
  let context: {
    slot?: string;
    maxPrepMinutes?: number;
    allergies?: string[];
    kitchenEquipment?: string[];
    householdCounts?: { adult: number; teen: number; child: number; older?:number };
  };
  try {
    context = JSON.parse(contextText) as typeof context;
  } catch {
    throw new Error('Provider meal context was missing or invalid.');
  }
  expect(context.kitchenEquipment).toEqual(['Horno', 'Freidora de aire']);
  expect(context.slot === 'lunch').toBe(true);
  expect(context.maxPrepMinutes === 240).toBe(true);
  expect(context.allergies?.some((allergy) => allergy.toLowerCase() === 'peanut')).toBe(true);
  expect(context.householdCounts?.adult === 1).toBe(true);
  expect(context.householdCounts?.teen === 0).toBe(true);
  expect(context.householdCounts?.child === 1).toBe(true);
  expect(context.householdCounts?.older === 1).toBe(true);
  expect(prompt.includes(fullName)).toBe(false);
  expect(prompt.includes(profileFullName)).toBe(false);
  expect(prompt.includes(email)).toBe(false);
  expect(prompt.includes(password)).toBe(false);
  expect(prompt.includes(memberName)).toBe(false);
  expect(prompt.includes(adultMemberName)).toBe(false);

  const selectedTitle = safeTitles[0];
  await todaySection.getByLabel(`Porciones originales: ${selectedTitle}`).fill('2');
  await todaySection.getByLabel(`Porciones deseadas: ${selectedTitle}`).fill('2');
  const recipeButton = todaySection.getByRole('button', { name: `Ver receta: ${selectedTitle}` });
  await expect(recipeButton).toBeEnabled();
  await recipeButton.click();
  await expect(page).toHaveURL(/\/recipes\/search\?/);
  const handoffUrl = new URL(page.url());
  expect(handoffUrl.pathname === '/recipes/search').toBe(true);
  expect(handoffUrl.searchParams.get('slot') === 'lunch').toBe(true);
  expect(handoffUrl.searchParams.get('title') === selectedTitle).toBe(true);
  const selectedOptionIngredients: Record<string, string[]> = {
    'Tomato rice bowl': ['rice', 'tomato', 'olive oil'],
    'Bean and corn tacos': ['beans', 'corn', 'tortillas'],
    'Spinach pasta': ['pasta', 'spinach', 'garlic'],
  };
  const expectedIngredients = selectedOptionIngredients[selectedTitle];
  expect(
    JSON.stringify(handoffUrl.searchParams.getAll('ingredient')) ===
      JSON.stringify(expectedIngredients)
  ).toBe(true);
  expect(
    (await page.getByLabel('Nombre de receta (opcional)').inputValue()) === selectedTitle
  ).toBe(true);
  expect(
    (await page.getByLabel(/Quiero cocinar con/).inputValue()) === expectedIngredients.join('\n')
  ).toBe(true);

  const afterHandoffResponse = await fetch(await providerCaptureUrl('/__e2e/requests'));
  expect(afterHandoffResponse.ok).toBe(true);
  const afterHandoff = (await afterHandoffResponse.json()) as ProviderCapture;
  expect(afterHandoff.generationCallCount).toBe(1);

  await page.getByLabel('Modo').selectOption('free');
  await page.getByRole('button', { name: 'Generar receta' }).click();
  await expect(page.getByRole('heading', { name: 'Pollo conectado determinista', exact: true })).toBeVisible();
  const history = await page.evaluate(async () => {
    const response = await fetch('/api/recipe-history', { credentials: 'same-origin' });
    return { status: response.status, body: response.ok ? await response.json() as {
      items: { recipe_payload: { slot?: string; peopleCount?: number } }[];
    } : null };
  });
  expect(history.status).toBe(200);
  const body = history.body!;
  expect(body.items).toEqual(expect.arrayContaining([
    expect.objectContaining({ recipe_payload: expect.objectContaining({ slot: 'lunch', peopleCount: 2 }) }),
  ]));
});
