import { test, expect } from '@playwright/test';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Recipe, RecipeVersion } from '@/app/recipes/recipe-ui';
import type { SubstitutionProposal, Stock } from '@/lib/recipes/substitution';

test('C02: mobile alternative, explicit review, immutable history, scope and concurrent approval', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signupIsolatedE2EUser(page, 'substitution');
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
        data: { ingredientName: 'Yogur natural', quantity: '0.25', unit: 'kg' },
      })
    ).status()
  ).toBe(201);
  const before: unknown = await (await page.request.get('/api/inventory')).json();
  const original = {
    title: 'Pasta con crema de leche',
    servings: 2,
    ingredients: [
      { name: 'Pasta', quantity: '200', unit: 'g' },
      { name: 'Crema de leche', quantity: '150', unit: 'ml' },
    ],
    instructions: 'Cocina la pasta y mezcla con crema de leche.',
    category: 'Cena',
    tags: ['casera'],
  };
  const created = await page.request.post('/api/recipes', { data: original });
  expect(created.status()).toBe(201);
  const { recipe } = (await created.json()) as { recipe: Recipe };
  const endpoint = '/api/recipes/' + recipe.id + '/substitution';
  const data = { action: 'suggest', versionId: recipe.current_version.id, index: 1 };
  const versions = async () =>
    (
      (await (await page.request.get('/api/recipes/' + recipe.id + '/versions')).json()) as {
        versions: RecipeVersion[];
      }
    ).versions;
  const capture = process.env.CC_SUBSTITUTION_CAPTURE_DIR;
  const screenshot = async (name: string) => {
    if (capture) {
      await mkdir(capture, { recursive: true });
      await page.screenshot({ path: join(capture, name + '.png'), fullPage: true });
    }
  };
  await page.goto('/recipes/' + recipe.id);
  await expect(page.getByRole('heading', { name: original.title })).toBeVisible();
  await screenshot('01-receta');
  await page.getByRole('button', { name: 'Sustituir Crema de leche' }).click();
  await page.getByRole('button', { name: 'Buscar alternativa', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Yogur natural', exact: true })).toBeVisible();
  await expect(page.getByText('Cantidad suficiente registrada')).toBeVisible();
  await expect(page.getByText('Registrado: 250 g')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Aplicar sustitución' })).toBeDisabled();
  expect(await versions()).toHaveLength(1);
  await screenshot('02-alternativa');
  await page.getByRole('button', { name: 'Revisar cómo queda la receta' }).click();
  await expect(page.getByRole('heading', { name: 'Pasta con salsa de yogur' })).toBeVisible();
  await screenshot('03-revisar');
  await page.getByRole('checkbox', { name: /Revisé la cantidad/ }).check();
  const appliedResponse = page.waitForResponse(
    (r) => r.url().endsWith(endpoint) && r.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Aplicar sustitución' }).click();
  expect((await appliedResponse).status()).toBe(200);
  await expect(page.getByRole('region', { name: 'Sustituir ingrediente' })).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Pasta con salsa de yogur', exact: true, level: 1 })
  ).toBeVisible();
  await expect(page.getByRole('list', { name: 'Ingredientes de la receta' })).toContainText(
    '150 g'
  );
  const after = await versions();
  expect(after).toHaveLength(2);
  expect(after[0]).toMatchObject({
    version_number: 2,
    title: 'Pasta con salsa de yogur',
    servings: 2,
    ingredients: [original.ingredients[0], { name: 'Yogur natural', quantity: '150', unit: 'g' }],
  });
  expect(after[1]).toMatchObject({
    id: recipe.current_version.id,
    version_number: 1,
    title: original.title,
    servings: original.servings,
    instructions: original.instructions,
    ingredients: original.ingredients,
  });
  expect(await (await page.request.get('/api/inventory')).json()).toEqual(before);
  await screenshot('04-aplicada');
  // Restore the prior version; new proposals must be bound to that exact current version.
  const restored = await page.request.post('/api/recipes/' + recipe.id + '/restore', {
    data: { versionId: recipe.current_version.id },
  });
  expect(restored.status()).toBe(200);
  const base = (await versions())[0];
  expect(base.ingredients).toEqual(original.ingredients);
  const suggest = { ...data, versionId: base.id };
  const offered = await page.request.post(endpoint, { data: suggest });
  expect(offered.status()).toBe(200);
  const { proposal, token } = (await offered.json()) as {
    proposal: SubstitutionProposal;
    stock: Stock;
    token: string;
  };
  const apply = { action: 'apply', versionId: base.id, index: 1, proposal, token, reviewed: true };
  expect(
    (
      await page.request.post(endpoint, {
        data: { ...apply, proposal: { ...proposal, quantity: '999' } },
      })
    ).status()
  ).toBe(409);
  expect(
    (await page.request.post(endpoint, { data: { ...apply, reviewed: false } })).status()
  ).toBe(400);
  expect((await page.request.put('/api/profile', { data: { allergies: ['Leche'] } })).ok()).toBe(
    true
  );
  expect((await page.request.post(endpoint, { data: apply })).status()).toBe(409);
  expect((await page.request.post(endpoint, { data: suggest })).status()).toBe(422);
  expect((await page.request.put('/api/profile', { data: { allergies: [] } })).ok()).toBe(true);
  const fresh = await page.request.post(endpoint, { data: suggest });
  expect(fresh.status()).toBe(200);
  const next = (await fresh.json()) as { proposal: SubstitutionProposal; token: string };
  const concurrent = { ...apply, proposal: next.proposal, token: next.token };
  const responses = await Promise.all([
    page.request.post(endpoint, { data: concurrent }),
    page.request.post(endpoint, { data: concurrent }),
  ]);
  expect(responses.map((r) => r.status()).sort()).toEqual([200, 409]);
  expect(await versions()).toHaveLength(4);
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const p = await other.newPage();
    expect((await p.request.post(endpoint, { data: suggest })).status()).toBe(401);
    await signupIsolatedE2EUser(p, 'substitution-other');
    expect((await p.request.post(endpoint, { data: suggest })).status()).toBe(404);
    expect((await p.request.post(endpoint, { data: concurrent })).status()).toBe(409);
  } finally {
    await other.close();
  }
});
