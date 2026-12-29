import { test, expect, type Page } from '@playwright/test';
import { injectAuth } from '../fixtures/auth';
import { STUB_MEAL_PLAN_RESPONSE, stubMealPlan } from '../fixtures/stubs';
import { MealPlannerPage } from '../pages/meal-planner';

type AcceptedSchedule = { startDate: string; timeZone: string; confirmedAt: string; portionConfirmation: { peopleCount: number; confirmedAt: string } };

async function stubAcceptance(page: Page, planId: string, onAccepted?: (schedule: AcceptedSchedule) => void) {
  await page.route('**/api/meal-plan/schedule', async (route) => {
    const body = route.request().postDataJSON() as { startDate: string; timeZone: string; expectedPeopleCount: number };
    const confirmedAt = '2026-01-01T00:00:00Z';
    const schedule = { startDate: body.startDate, timeZone: body.timeZone, confirmedAt, portionConfirmation: { peopleCount: body.expectedPeopleCount, confirmedAt } };
    onAccepted?.(schedule);
    await route.fulfill({ json: { mealPlanId: planId, schedule } });
  });
}

test.describe('Meal Planner', () => {
  test('user can generate a meal plan with stubbed AI', async ({ page }) => {
    await injectAuth(page);
    await stubMealPlan(page);

    const mealPlannerPage = new MealPlannerPage(page);
    await mealPlannerPage.goto();

    // Wait for page to load
    await expect(mealPlannerPage.title).toBeVisible();

    // Generate plan
    await mealPlannerPage.generatePlan();

    // Should see stubbed meal plan content
    await expect(page.getByRole('heading', { name: 'Menú generado' })).toBeVisible({ timeout: 10000 });
  });

  test('generates preparation only after clicking one meal and keeps it inline without consuming stock', async ({
    page,
  }) => {
    await injectAuth(page);
    await stubMealPlan(page);
    let calls = 0;
    let requestedDish = '';
    await page.route('/api/recipe-generate', async (route) => {
      calls += 1;
      const body = route.request().postDataJSON() as {
        recipeName?: string;
        peopleCount?: number;
        ingredients?: string[];
      };
      requestedDish = body.recipeName ?? '';
      expect(body.peopleCount).toBe(4);
      expect(body.ingredients).toContain('pollo');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          title: 'Pollo al horno',
          recipe:
            'Pollo al horno\nINGREDIENTES\n- 1 kg pollo\nPREPARACIÓN\nPrecalentar el horno a 180 grados.',
          preparation: '1. Precalentar el horno a 180 grados.\n2. Hornear el pollo.',
          servings: 4,
        }),
      });
    });

    await page.goto('/meal-planner');
    const lunch = page.locator('article').filter({ hasText: 'Almuerzo: Pollo al horno' }).first();
    await expect(lunch.getByRole('button', { name: 'Ver preparación' })).toBeVisible();
    expect(calls).toBe(0);
    await lunch.getByRole('button', { name: 'Ver preparación' }).click();
    await expect(
      lunch.getByRole('region', { name: 'Preparación de Pollo al horno' })
    ).toContainText('Hornear el pollo.');
    expect(requestedDish).toBe('Pollo al horno');
    expect(calls).toBe(1);
    await lunch.getByRole('button', { name: 'Ocultar preparación' }).click();
    await expect(lunch.getByRole('region', { name: 'Preparación de Pollo al horno' })).toHaveCount(
      0
    );
    await lunch.getByRole('button', { name: 'Ver preparación' }).click();
    await expect(
      lunch.getByRole('region', { name: 'Preparación de Pollo al horno' })
    ).toBeVisible();
    expect(calls).toBe(1);
  });

  test('meal planner page loads for authenticated user', async ({ page }) => {
    await injectAuth(page);

    const mealPlannerPage = new MealPlannerPage(page);
    await mealPlannerPage.goto();

    await expect(mealPlannerPage.title).toBeVisible();
    await expect(mealPlannerPage.generateButton).toBeVisible();
  });

  test('shows an adaptive proposal before confirmation and only confirms after an explicit click', async ({
    page,
  }) => {
    await injectAuth(page);
    let confirmationCalls = 0;
    const fortnightPlan = {
      ...STUB_MEAL_PLAN_RESPONSE.plan,
      period: 'fortnight',
      dayCount: 14,
      days: Array.from({ length: 14 }, (_, index) => ({
        ...STUB_MEAL_PLAN_RESPONSE.plan.days[index % 7],
        dayIndex: index + 1,
        label: `Día ${index + 1}`,
      })),
    };
    let acceptedSchedule: AcceptedSchedule | undefined;
    await stubAcceptance(page, 'plan-u3-e2e', (schedule) => { acceptedSchedule = schedule; });
    const shoppingHorizons: string[] = [];
    await page.route('/api/meal-plan', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ plan: null, content: null }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ plan: fortnightPlan, id: 'plan-u3-e2e' }),
      });
    });
    await page.route('**/api/meal-plan/shopping-suggestions**', async (route) => {
      if (route.request().method() === 'GET') {
        shoppingHorizons.push(new URL(route.request().url()).searchParams.get('horizon') ?? '');
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [],
          status: 'ready',
          expectedUpdatedAt: '2026-10-27T00:00:00.000Z',
          sourceFingerprint: 'shopping-fixture',
          cost: { status: 'complete', estimatedTotal: 0, knownItemCount: 0, itemCount: 0 },
        }),
      });
    });
    await page.route('**/api/meal-plan/consumption**', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ consumptions: {} }),
        });
        return;
      }
      await route.continue();
    });
    await page.route('/api/meal-plan/adaptive-proposal', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mealPlanId: 'plan-u3-e2e',
          expectedUpdatedAt: '2026-10-27T00:00:00.000Z',
          sourceFingerprint: 'fixture-source',
          proposal: {
            plan: { ...fortnightPlan, schedule: acceptedSchedule },
            changes: [
              {
                slotKey: '1:dinner',
                previousMeal: 'Sopa de verduras',
                proposedMeal: 'Pollo al horno',
                reason: 'Vencimiento próximo.',
              },
            ],
            lockedSlotKeys: [],
            evidence: [{ label: 'Vencimientos', status: 'known', detail: 'Inventario fixture.' }],
            confidence: 'high',
            metrics: {},
            limitations: ['Solo reordena recetas existentes.'],
          },
        }),
      });
    });
    await page.route('/api/meal-plan/adaptive-proposal/confirm', async (route) => {
      confirmationCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'plan-u3-e2e',
          plan: { ...fortnightPlan, schedule: acceptedSchedule },
          content: 'fixture',
        }),
      });
    });

    const mealPlannerPage = new MealPlannerPage(page);
    await mealPlannerPage.goto();
    await page.getByRole('combobox', { name: 'Período', exact: true }).selectOption('fortnight');
    await mealPlannerPage.generatePlan();
    await expect(page.getByRole('heading', { name: 'Menú generado' })).toBeVisible();
    expect(shoppingHorizons).toHaveLength(0);
    await page.getByRole('button', { name: 'Aceptar menú y calcular compras' }).click();
    await page.getByRole('combobox', { name: 'Horizonte' }).selectOption('7');
    await expect(page.getByRole('combobox', { name: 'Horizonte' })).toBeEnabled();
    shoppingHorizons.length = 0;
    await page.getByRole('combobox', { name: 'Horizonte' }).selectOption('14');
    await expect.poll(() => shoppingHorizons).toContain('14');
    await page.getByText('Más opciones del menú', { exact: true }).click();
    await page.getByRole('button', { name: 'Preparar propuesta' }).click();
    await expect(page.getByTestId('adaptive-proposal')).toBeVisible();
    expect(confirmationCalls).toBe(0);
    await page.getByRole('button', { name: 'Confirmar y guardar propuesta' }).click();
    await expect(page.getByText('Propuesta confirmada.', { exact: false })).toBeVisible();
    await expect.poll(() => shoppingHorizons.filter((horizon) => horizon === '14')).toHaveLength(2);
    expect(confirmationCalls).toBe(1);
  });

  test('preselects safe shopping quantities, hides exceptions and submits one reviewed selection', async ({
    page,
  }) => {
    await injectAuth(page);
    const confirmations: string[][] = [];
    await stubAcceptance(page, 'plan-shopping-e2e');
    const fixtureItem = (name: string, status: 'buy' | 'review', alreadyPresent = false) => ({
      normalizedName: name.toLowerCase(),
      ingredientName: name,
      requiredQuantity: status === 'buy' ? 2 : null,
      availableQuantity: 0.5,
      quantityToBuy: status === 'buy' ? 1.5 : null,
      unit: status === 'buy' ? 'kg' : 'unknown',
      status,
      usedInRecipes: ['Almuerzo de prueba'],
      estimatedCost: null,
      alreadyPresent,
      shoppingStatus: alreadyPresent ? 'pending' : null,
      transferCompleted: false,
      existingShoppingSources: [],
    });
    const items = [
      fixtureItem('Arroz', 'buy'),
      fixtureItem('Pollo', 'buy'),
      fixtureItem('Pimienta', 'review'),
      fixtureItem('Sal', 'buy', true),
    ];
    await page.route('/api/meal-plan', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          route.request().method() === 'GET'
            ? { plan: null, content: null }
            : { ...STUB_MEAL_PLAN_RESPONSE, id: 'plan-shopping-e2e' }
        ),
      });
    });
    await page.route('**/api/meal-plan/shopping-suggestions**', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            items: items.map((item) =>
              item.normalizedName === 'arroz' && confirmations.length > 0
                ? { ...item, alreadyPresent: true, shoppingStatus: 'pending' }
                : item
            ),
            status: 'ready',
            expectedUpdatedAt: '2026-11-20T12:00:00.000Z',
            sourceFingerprint: 'a'.repeat(64),
          }),
        });
        return;
      }
      const body = route.request().postDataJSON() as { selectedItems: string[] };
      confirmations.push(body.selectedItems);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          added: [{ ingredient_name: 'Arroz', status: 'pending' }],
          alreadyPresent: [],
          ignored: [],
        }),
      });
    });
    await page.route('**/api/meal-plan/consumption**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ consumptions: {} }),
      });
    });

    const planner = new MealPlannerPage(page);
    await planner.goto();
    await planner.generatePlan();
    await page.getByRole('button', { name: 'Aceptar menú y calcular compras' }).click();
    await expect(page.getByText('2 por comprar')).toBeVisible();
    await expect(page.getByText('1 ya en la lista')).toBeVisible();
    await expect(page.getByText('1 requieren revisar cantidad')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Agregar 2 productos al supermercado' })
    ).toBeEnabled();
    expect(confirmations).toHaveLength(0);
    await page.getByText('Revisar o ajustar 2 productos (2 seleccionados)').click();
    await page.getByRole('checkbox', { name: 'Pollo, Comprar' }).uncheck();
    await expect(
      page.getByRole('button', { name: 'Agregar 1 producto al supermercado' })
    ).toBeEnabled();
    await page.getByRole('button', { name: 'Agregar 1 producto al supermercado' }).click();
    await expect(page.getByRole('link', { name: 'Ver mi lista del supermercado' })).toBeVisible();
    expect(confirmations).toEqual([['arroz']]);
  });
  test('suggests household diners only for a new menu and keeps the saved plan authoritative', async ({ page }) => {
    await injectAuth(page);
    let saved = false;
    await page.route('**/api/profile', (route) => route.fulfill({ json: { profile: { householdMembers: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] } } }));
    await page.route('**/api/meal-plan', (route) => route.fulfill({ json: saved ? { ...STUB_MEAL_PLAN_RESPONSE, peopleCount: 5 } : { plan: null, content: null } }));
    await page.goto('/meal-planner');
    await expect(page.getByLabel('Comensales')).toHaveValue('3');
    await page.getByLabel('Comensales').fill('2');
    await expect(page.getByLabel('Comensales')).toHaveValue('2');
    saved = true;
    await page.reload();
    await expect(page.getByLabel('Comensales')).toHaveValue('5');
  });

  test('a late household lookup does not overwrite a manual edit', async ({ page }) => {
    await injectAuth(page);
    await page.route('**/api/meal-plan', (route) => route.fulfill({ json: { plan: null, content: null } }));
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/profile', async (route) => { await held; await route.fulfill({ json: { profile: { householdMembers: [{ name: 'A' }] } } }); });
    try {
      const requested = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/profile');
      await page.goto('/meal-planner');
      await requested;
      await page.getByLabel('Comensales').fill('6');
      const response = page.waitForResponse((result) => new URL(result.url()).pathname === '/api/profile');
      release();
      await response;
      await expect(page.getByLabel('Comensales')).toHaveValue('6');
    } finally { release(); }
  });

  test('weekly overview shows all days of a long menu and links to the original details on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await injectAuth(page);
    const plan = { ...STUB_MEAL_PLAN_RESPONSE.plan, period: 'month', dayCount: 30,
      days: Array.from({ length: 30 }, (_, index) => ({ ...STUB_MEAL_PLAN_RESPONSE.plan.days[index % 7], dayIndex: index + 1, label: 'Día ' + (index + 1) })) };
    await page.route('**/api/meal-plan', (route) => route.fulfill({ json: { plan, peopleCount: 4, period: 'month' } }));
    await page.goto('/meal-planner');
    const weekly = page.getByRole('region', { name: 'Vista semanal del menú' });
    await expect(weekly.getByRole('link')).toHaveCount(7);
    await weekly.getByLabel('Semana del menú').selectOption('4');
    await expect(weekly.getByRole('link')).toHaveCount(2);
    await expect(weekly.getByRole('link', { name: /Día 30/ })).toHaveAttribute('href', '#planner-day-30');
    await weekly.getByRole('link', { name: /Día 30/ }).click();
    await expect(page.locator('#planner-day-30')).toBeVisible();
    await expect(page.locator('#planner-day-29')).not.toBeVisible();
    await expect(page.locator('#planner-day-1')).not.toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });

});
