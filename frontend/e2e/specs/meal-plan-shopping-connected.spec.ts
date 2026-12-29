import { expect, test } from '@playwright/test';
import { Pool } from 'pg';
import { validateE2ETargets } from '../database-target';
import { injectAuth } from '../fixtures/auth';

const database = new Pool({ connectionString: validateE2ETargets(process.env).databaseUrl });

type Identity = { userId: string; tenantId: string };
type Seed = { identity: Identity; planId: string; inventoryIds: string[]; source: string };

async function authenticatedIdentity(page: Parameters<typeof injectAuth>[0]): Promise<Identity> {
  await injectAuth(page);
  const response = await page.request.get('/api/profile');
  expect(response.ok()).toBeTruthy();
  const payload = (await response.json()) as {
    user?: { id?: string; tenant?: { tenantId?: string } | null };
  };
  const userId = payload.user?.id;
  const tenantId = payload.user?.tenant?.tenantId;
  if (!userId || !tenantId)
    throw new Error('Authenticated E2E identity is missing user or tenant.');
  return { userId, tenantId };
}

function structuredPlan(names: Record<string, string>) {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return {
    period: 'fortnight',
    dayCount: 14,
    schedule: {
      startDate: yesterday.toISOString().slice(0, 10),
      timeZone: 'UTC',
      confirmedAt: now.toISOString(),
      portionConfirmation: {
        peopleCount: 2,
        confirmedAt: now.toISOString(),
      },
    },
    days: Array.from({ length: 14 }, (_, index) => ({
      dayIndex: index + 1,
      label: `Día ${index + 1}`,
      meals: [
        {
          mealType: 'breakfast',
          title: 'Desayuno de prueba',
          description: null,
          ingredients:
            index === 1
              ? [
                  { name: names.covered, quantity: 1, unit: 'kg' },
                  { name: names.partial, quantity: 1, unit: 'kg' },
                  { name: names.missing, quantity: 1, unit: 'kg' },
                  { name: names.unknown, quantity: null, unit: null },
                ]
              : [{ name: names.covered, quantity: 0.1, unit: 'kg' }],
        },
        {
          mealType: 'lunch',
          title: 'Almuerzo',
          description: null,
          ingredients: [{ name: names.covered, quantity: 0.1, unit: 'kg' }],
        },
        {
          mealType: 'dinner',
          title: 'Cena',
          description: null,
          ingredients: [{ name: names.covered, quantity: 0.1, unit: 'kg' }],
        },
      ],
    })),
  };
}

test.describe('Connected Meal Planner shopping confirmation', () => {
  test.afterAll(async () => {
    await database.end();
  });

  test('shows persisted shortages and writes only explicit selection, then reloads idempotently', async ({
    page,
  }, testInfo) => {
    const identity = await authenticatedIdentity(page);
    const unique = `e2e-${Date.now()}-${testInfo.workerIndex}-${Math.random().toString(36).slice(2, 8)}`;
    const names = {
      covered: `${unique} covered ingredient`,
      partial: `${unique} partial ingredient`,
      missing: `${unique} missing ingredient`,
      unknown: `${unique} unknown ingredient`,
    };
    let seed: Seed | null = null;
    let primaryFailure: unknown;

    try {
      const inventory = await database.query<{ id: string }>(
        `insert into public.recipe_inventory_items
           (tenant_id, user_id, ingredient_name, quantity, unit, normalized_name, expiration_date)
         values ($1, $2, $3, '1000', 'kg', $3, '2999-12-31'),
                ($1, $2, $4, '0.25', 'kg', $4, '2999-12-31')
         returning id`,
        [identity.tenantId, identity.userId, names.covered, names.partial]
      );
      const inventoryIds = inventory.rows.map((row) => row.id);
      const plan = structuredPlan(names);
      const insertedPlan = await database.query<{ id: string }>(
        `insert into public.user_meal_plans
           (tenant_id, user_id, people_count, period, mode, base_cuisine, fusion_cuisines,
            fusion_intensity, restrictions, inventory_snapshot, calendar_payload, ai_content)
         values ($1, $2, 2, 'fortnight', 'balanced_ai', 'E2E', '{}', 'media', '{}',
                 '{"inventoryLines":[]}'::jsonb, $3::jsonb, 'E2E canonical plan')
         returning id`,
        [identity.tenantId, identity.userId, JSON.stringify(plan)]
      );
      const planId = insertedPlan.rows[0]?.id;
      if (!planId) throw new Error('Failed to seed canonical meal plan.');
      seed = { identity, planId, inventoryIds, source: `meal-plan:${planId}` };

      const before = await database.query<{ count: string }>(
        'select count(*)::text as count from public.shopping_list_items where tenant_id = $1 and user_id = $2 and source = $3',
        [identity.tenantId, identity.userId, seed.source]
      );
      expect(before.rows[0]?.count).toBe('0');

      await page.goto('/meal-planner');
      await expect(page.getByRole('heading', { name: 'Planificador de menú' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Menú generado' })).toBeVisible();
      const pendingSuggestions = page.waitForRequest(
        (request) =>
          request.method() === 'GET' &&
          request.url().includes('/api/meal-plan/shopping-suggestions?') &&
          request.url().includes('horizon=14')
      );
      let releaseSuggestions!: () => void;
      const heldSuggestions = new Promise<void>((resolve) => {
        releaseSuggestions = resolve;
      });
      const shoppingPattern = '**/api/meal-plan/shopping-suggestions?*';
      await page.route(shoppingPattern, async (route) => {
        if (route.request().method() === 'GET' && route.request().url().includes('horizon=14'))
          await heldSuggestions;
        await route.continue().catch(() => undefined);
      });
      const shoppingSection = page.locator('section[aria-busy]');
      // Consume any rejection if an earlier UI assertion fails before this waiter is awaited.
      void pendingSuggestions.catch(() => undefined);
      let routeFailure: unknown;
      try {
        await expect(shoppingSection.getByLabel('Horizonte')).toBeEnabled();
        await shoppingSection.getByLabel('Horizonte').selectOption('14');
        await pendingSuggestions;
        await expect(shoppingSection).toHaveAttribute('aria-busy', 'true');
        await page.route('**/api/meal-plan', async (route) => {
          if (route.request().method() !== 'POST') return route.continue();
          await route.fulfill({ status: 503, json: { error: 'Generación de prueba fallida' } });
        });
        await page.getByRole('button', { name: 'Generar menú' }).click();
        await expect(page.getByText('Generación de prueba fallida')).toBeVisible();
        await expect(shoppingSection).toHaveCount(0);
      } catch (error) {
        routeFailure = error;
        throw error;
      } finally {
        releaseSuggestions();
        try {
          await page.unroute(shoppingPattern);
          await page.unroute('**/api/meal-plan');
        } catch (cleanupFailure) {
          if (routeFailure !== undefined) {
            throw new AggregateError([routeFailure, cleanupFailure], 'Test failed and route cleanup also failed');
          }
          throw cleanupFailure;
        }
      }
      // The deterministic POST returns the same already persisted, confirmed fixture.
      // All suggestion reads and confirmation writes remain real HTTP/database operations.
      await page.route('**/api/meal-plan', async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        await route.fulfill({ status: 200, json: { id: planId, plan } });
      });
      await page.getByRole('button', { name: 'Generar menú' }).click();
      await expect(page.getByRole('heading', { name: 'Menú generado' })).toBeVisible();
      await page.unroute('**/api/meal-plan');
      const suggestionsSection = page.locator('section[aria-busy]');
      await expect(
        suggestionsSection.getByRole('heading', { name: 'Compras anticipadas' })
      ).toBeVisible();
      await expect(suggestionsSection.getByLabel('Horizonte')).toBeEnabled();
      await suggestionsSection.getByLabel('Horizonte').selectOption('7');
      await expect(suggestionsSection.getByText(names.covered, { exact: false })).toHaveCount(0);
      await suggestionsSection
        .locator('summary')
        .filter({ hasText: /^Revisar o ajustar/ })
        .click();
      await suggestionsSection
        .locator('summary')
        .filter({ hasText: /^Revisar cantidad/ })
        .click();
      await expect(suggestionsSection.getByText(names.partial, { exact: false })).toBeVisible();
      await expect(suggestionsSection.getByText(names.missing, { exact: false })).toBeVisible();
      await expect(suggestionsSection.getByText(names.unknown, { exact: false })).toBeVisible();
      const partialRow = suggestionsSection.locator('li').filter({ hasText: names.partial });
      await expect(partialRow).toContainText('0.75 kg');
      await partialRow.getByText('Ver origen y cálculo').click();
      await expect(partialRow.getByText('Requerido: 1 kg · Disponible: 0.25 kg')).toBeVisible();
      await expect(partialRow.getByText(/Desayuno de prueba/)).toBeVisible();
      await expect(
        page.getByRole('checkbox', { name: new RegExp(names.partial, 'i') })
      ).toBeChecked();
      await expect(
        page.getByRole('checkbox', { name: new RegExp(names.missing, 'i') })
      ).toBeChecked();
      await expect(
        page.getByRole('checkbox', { name: new RegExp(names.unknown, 'i') })
      ).toHaveCount(0);

      await suggestionsSection.getByLabel('Horizonte').selectOption('14');
      await expect(
        suggestionsSection.getByText(/No se puede calcular este horizonte/)
      ).toBeVisible();
      await suggestionsSection.getByLabel('Horizonte').selectOption('7');
      await suggestionsSection
        .locator('summary')
        .filter({ hasText: /^Revisar o ajustar/ })
        .click();
      await expect(suggestionsSection.getByText(names.partial, { exact: false })).toBeVisible();
      const confirmationRows = await database.query<{ count: string }>(
        'select count(*)::text as count from public.shopping_list_items where tenant_id = $1 and user_id = $2 and source = $3',
        [identity.tenantId, identity.userId, seed.source]
      );
      expect(confirmationRows.rows[0]?.count).toBe('0');

      await expect(
        page.getByRole('checkbox', { name: new RegExp(names.partial, 'i') })
      ).toBeChecked();
      await page.getByRole('checkbox', { name: new RegExp(names.missing, 'i') }).uncheck();
      await expect(
        page.getByRole('checkbox', { name: new RegExp(names.missing, 'i') })
      ).not.toBeChecked();
      await expect(
        page.getByRole('checkbox', { name: new RegExp(names.unknown, 'i') })
      ).toHaveCount(0);
      await suggestionsSection
        .getByRole('button', { name: 'Agregar 1 producto al supermercado' })
        .click();
      await expect(page.getByText(/Se agregaron 1 artículo/)).toBeVisible();

      const persisted = await database.query<{
        id: string;
        tenant_id: string;
        user_id: string;
        source: string;
        ingredient_name: string;
        quantity: string | null;
        status: string;
      }>(
        `select id, tenant_id, user_id, source, ingredient_name, quantity, status
         from public.shopping_list_items where tenant_id = $1 and user_id = $2 and source = $3`,
        [identity.tenantId, identity.userId, seed.source]
      );
      expect(persisted.rows).toHaveLength(1);
      expect(persisted.rows[0]).toMatchObject({
        tenant_id: identity.tenantId,
        user_id: identity.userId,
        source: seed.source,
        ingredient_name: names.partial,
        quantity: '0.75 kg',
        status: 'pending',
      });

      await page.reload();
      await expect(page.getByRole('heading', { name: 'Compras anticipadas' })).toBeVisible();
      await expect(page.getByText('1 ya en la lista')).toBeVisible();
      await expect(
        page.getByRole('checkbox', { name: new RegExp(names.partial, 'i') })
      ).toHaveCount(0);

      const snapshotResponse = await page.request.get(
        `/api/meal-plan/shopping-suggestions?mealPlanId=${encodeURIComponent(seed.planId)}&horizon=7`
      );
      expect(snapshotResponse.ok()).toBeTruthy();
      const snapshot = (await snapshotResponse.json()) as {
        expectedUpdatedAt: string;
        sourceFingerprint: string;
      };
      const replay = await page.request.post('/api/meal-plan/shopping-suggestions', {
        data: {
          mealPlanId: seed.planId,
          horizonDays: 7,
          selectedItems: [names.partial.toLocaleLowerCase()],
          expectedUpdatedAt: snapshot.expectedUpdatedAt,
          expectedFingerprint: snapshot.sourceFingerprint,
        },
      });
      expect(replay.ok()).toBeTruthy();
      const replayBody = (await replay.json()) as {
        added: unknown[];
        alreadyPresent: Array<{ ingredient_name: string; status: string }>;
        ignored: string[];
      };
      expect(replayBody).toMatchObject({
        added: [],
        alreadyPresent: [
          expect.objectContaining({ ingredient_name: names.partial, status: 'pending' }),
        ],
        ignored: [],
      });
      const afterReplay = await database.query<{ count: string }>(
        'select count(*)::text as count from public.shopping_list_items where tenant_id = $1 and user_id = $2 and source = $3',
        [identity.tenantId, identity.userId, seed.source]
      );
      expect(afterReplay.rows[0]?.count).toBe('1');
    } catch (error) {
      primaryFailure = error;
      throw error;
    } finally {
      try {
        if (seed) {
          await database.query(
            'delete from public.shopping_list_items where tenant_id = $1 and user_id = $2 and source = $3',
            [seed.identity.tenantId, seed.identity.userId, seed.source]
          );
          await database.query(
            'delete from public.user_meal_plans where id = $1 and tenant_id = $2 and user_id = $3',
            [seed.planId, seed.identity.tenantId, seed.identity.userId]
          );
        }
        if (seed?.inventoryIds.length) {
          await database.query(
            'delete from public.recipe_inventory_items where id = any($1::uuid[]) and tenant_id = $2 and user_id = $3',
            [seed.inventoryIds, seed.identity.tenantId, seed.identity.userId]
          );
        } else {
          await database.query(
            'delete from public.recipe_inventory_items where tenant_id = $1 and user_id = $2 and ingredient_name = any($3::text[])',
            [identity.tenantId, identity.userId, Object.values(names)]
          );
        }
      } catch (cleanupFailure) {
        if (primaryFailure !== undefined) {
          throw new AggregateError([primaryFailure, cleanupFailure], 'Test failed and cleanup also failed');
        }
        throw cleanupFailure;
      }
    }
  });
});
