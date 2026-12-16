import { test, expect } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import type { Recipe, RecipeVersion } from '@/app/recipes/recipe-ui';
import { applyProposal, substitutionProposalSchema, type Stock } from '@/lib/recipes/substitution';

test('opt-in real OpenAI substitution and immutable recipe version', async ({ page }) => {
  test.skip(process.env.CC_SUBSTITUTION_LIVE_TEST !== '1', 'Paid provider, explicit opt-in only');
  test.setTimeout(150000);
  expect(process.env.AI_PROVIDER).toBe('openai');
  await signupIsolatedE2EUser(page, 'substitution-openai');
  expect(
    (
      await page.request.put('/api/profile', {
        data: { level: 'Intermedio', availableTimeMinutes: 30, onboardingCompleted: true },
      })
    ).ok()
  ).toBe(true);
  expect(
    (
      await page.request.post('/api/inventory', {
        data: { ingredientName: 'Yogur natural', quantity: '250', unit: 'g' },
      })
    ).status()
  ).toBe(201);
  const stockBefore: unknown = await (await page.request.get('/api/inventory')).json();
  const original = {
    title: 'Pasta con crema de leche',
    servings: 2,
    ingredients: [
      { name: 'Pasta', quantity: '200', unit: 'g' },
      { name: 'Crema de leche', quantity: '150', unit: 'ml' },
    ],
    instructions: 'Cocina la pasta. Mezcla con crema de leche y sirve.',
    category: 'Cena',
    tags: ['casera'],
  };
  const created = await page.request.post('/api/recipes', { data: original });
  expect(created.status()).toBe(201);
  const { recipe } = (await created.json()) as { recipe: Recipe };
  const endpoint = '/api/recipes/' + recipe.id + '/substitution';
  const versionId = recipe.current_version.id;
  const start = Date.now();
  const response = await page.request.post(endpoint, {
    data: { action: 'suggest', versionId, index: 1 },
    timeout: 90000,
  });
  const elapsed = Date.now() - start;
  const body = (await response.json()) as {
    proposal: unknown;
    stock: Stock;
    token: string;
    error?: string;
  };
  console.log(
    JSON.stringify({
      live: 'C02',
      provider: 'openai',
      model: process.env.OPENAI_MODEL ?? 'gpt-6-luna',
      status: response.status(),
      durationMs: elapsed,
      error: body.error,
    })
  );
  expect(response.status()).toBe(200);
  const proposal = substitutionProposalSchema.parse(body.proposal);
  const expected = applyProposal(original.ingredients, 1, proposal, [], original.title);
  expect(expected).not.toBeNull();
  expect(body.token).toBeTruthy();
  console.log(JSON.stringify({ live: 'C02-proposal', proposal, stock: body.stock }));
  const versions = async () => {
    const result = await page.request.get('/api/recipes/' + recipe.id + '/versions');
    expect(result.status()).toBe(200);
    return ((await result.json()) as { versions: RecipeVersion[] }).versions;
  };
  expect(await versions()).toHaveLength(1);
  const apply = {
    action: 'apply',
    versionId,
    index: 1,
    proposal,
    token: body.token,
    reviewed: true,
  };
  const applied = await page.request.post(endpoint, { data: apply });
  expect(applied.status()).toBe(200);
  const history = await versions();
  expect(history).toHaveLength(2);
  expect(history[0]).toMatchObject({
    version_number: 2,
    title: proposal.title,
    servings: 2,
    ingredients: expected,
    instructions: proposal.instructions,
  });
  expect(history[1]).toMatchObject({
    id: versionId,
    version_number: 1,
    title: original.title,
    servings: 2,
    ingredients: original.ingredients,
    instructions: original.instructions,
  });
  expect((await page.request.post(endpoint, { data: apply })).status()).toBe(409);
  expect(await versions()).toHaveLength(2);
  expect(await (await page.request.get('/api/inventory')).json()).toEqual(stockBefore);
  console.log(
    JSON.stringify({
      live: 'C02-acceptance',
      result: 'PASS',
      versions: 2,
      inventoryUnchanged: true,
      replayRejected: true,
    })
  );
});
