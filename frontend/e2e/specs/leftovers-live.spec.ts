import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import { usesConfirmedLeftover } from '@/lib/leftovers/recipe-context';
import type { Leftover } from '@/lib/leftovers/leftover-draft';

test('opt-in actual OpenAI recipe with persisted prepared food', async ({ page }) => {
  test.skip(process.env.CC_LEFTOVERS_LIVE_TEST !== '1', 'Paid provider test, explicit opt-in only');
  test.setTimeout(120000);
  await signupIsolatedE2EUser(page, 'leftovers-openai');
  expect(
    (
      await page.request.put('/api/profile', {
        data: { level: 'Intermedio', availableTimeMinutes: 30, onboardingCompleted: true },
      })
    ).ok()
  ).toBe(true);
  const before: unknown = await (await page.request.get('/api/inventory')).json();
  const item: Leftover = {
    id: randomUUID(),
    name: 'Pollo al horno',
    portions: 2,
    preparedAt: new Date(Date.now() - 3600000).toISOString(),
    storage: 'fridge',
    coldChainConfirmed: true,
  };
  expect((await page.request.post('/api/leftovers', { data: item })).status()).toBe(201);
  const started = Date.now();
  const response = await page.request.post('/api/recipe-generate', {
    data: { leftoverId: item.id, leftoverReviewed: true, peopleCount: 2, mode: 'free' },
    timeout: 90000,
  });
  const result = (await response.json()) as {
    provider?: string;
    model?: string;
    title?: string;
    recipe?: string;
    preparation?: string;
    servings?: number;
    recipeHistoryId?: string;
    cached?: boolean;
    code?: string;
    structuredIngredients?: {
      name: string;
      quantity: number | null;
      unit: string | null;
      optional_quantity_text?: string | null;
    }[];
  };
  console.log(
    JSON.stringify({
      live: 'C01',
      status: response.status(),
      provider: result.provider,
      model: result.model,
      title: result.title,
      durationMs: Date.now() - started,
      code: result.code,
    })
  );
  expect(response.status()).toBe(200);
  expect(result.provider).toBe('openai');
  // The new-generation response omits cached; cache hits explicitly set it to true.
  expect(result.cached).not.toBe(true);
  expect(result.servings).toBe(2);
  expect(result.recipeHistoryId).toBeTruthy();
  expect(usesConfirmedLeftover(item, result.structuredIngredients ?? [])).toBe(true);
  expect([result.recipe, result.preparation].join('\n')).toMatch(/74\s*°?\s*C/i);
  expect(await (await page.request.get('/api/leftovers')).json()).toMatchObject({
    items: [{ id: item.id, portions: 2 }],
  });
  expect(await (await page.request.get('/api/inventory')).json()).toEqual(before);
});
