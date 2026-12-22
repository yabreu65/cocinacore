import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { Pool } from 'pg';
import { signupIsolatedE2EUser } from '../fixtures/auth';
import { validateE2ETargets } from '../database-target';
import {
  assertE2EDisposableIsolation,
  cleanupConnectedRecipeData,
  clearRecipeCache,
  closeE2EDatabase,
  latestRecipeHistory,
  recipeHistoryCount,
  resolveAuthenticatedE2EIdentity,
  seedConnectedRecipeData,
  type ConnectedRecipeSeed,
} from '../fixtures/database';

const mock = 'http://127.0.0.1:4319/__e2e';
const generatedTitle = 'Pollo conectado determinista';
const books = [
  {
    title: 'E2E A Cocina española',
    region: 'Europa',
    country: 'España',
    style: 'Aves',
    marker: 'CATALOG_A_ONLY',
    near: true,
  },
  {
    title: 'E2E B Recetas españolas',
    region: 'Mediterráneo',
    country: 'España',
    style: 'Aves',
    marker: 'CATALOG_B_DISTANT',
    near: false,
  },
  {
    title: 'E2E C Cocina italiana',
    region: 'Europa',
    country: 'Italia',
    style: 'Aves',
    marker: 'CATALOG_C_EXCLUDED',
    near: true,
  },
  {
    title: 'E2E D Pastelería japonesa',
    region: 'Asia',
    country: 'Japón',
    style: 'Pastelería',
    marker: 'CATALOG_D_EXCLUDED',
    near: true,
  },
  {
    title: 'E2E E Sin clasificar',
    region: '',
    country: null,
    style: null,
    marker: '',
    near: false,
  },
];

type Inspection = {
  generationCallCount: number;
  requests: { pathname: string; body: { contents?: { parts?: { text?: string }[] }[] } }[];
};
async function inspect(page: Page): Promise<Inspection> {
  const response = await page.request.get(mock + '/requests');
  expect(response.ok()).toBeTruthy();
  return (await response.json()) as Inspection;
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  ).toBeLessThanOrEqual(1);
}
test.afterAll(async () => {
  await closeE2EDatabase();
});

test('L03 catalog facets, exact selection, RAG isolation, cache and mobile source trace', async ({
  page,
}) => {
  test.setTimeout(70_000);
  page.setDefaultTimeout(10_000);
  page.setDefaultNavigationTimeout(15_000);
  const db = new Pool({ connectionString: validateE2ETargets(process.env).databaseUrl });
  let seed: ConnectedRecipeSeed | undefined;
  const ids = books.map(() => randomUUID());
  const [a, b, c, d, e] = ids;
  let guarded = false;
  try {
    await assertE2EDisposableIsolation(db);
    guarded = true;
    await signupIsolatedE2EUser(page, 'l03-acceptance');
    expect(
      (
        await page.request.put('/api/profile', {
          data: { level: 'Intermedio', onboardingCompleted: true },
        })
      ).ok()
    ).toBeTruthy();
    await clearRecipeCache();
    expect((await page.request.post(mock + '/reset')).ok()).toBeTruthy();
    const identity = await resolveAuthenticatedE2EIdentity(page);
    seed = await seedConnectedRecipeData({
      identity,
      runId: 'l03-acceptance',
      includeRagChunks: true,
    });
    for (const [i, book] of books.entries()) {
      await db.query(
        'insert into public.global_books (id,title,cuisine_region,cuisine_country,cuisine_style) values ($1,$2,$3,$4,$5)',
        [ids[i], book.title, book.region, book.country, book.style]
      );
      await db.query(
        'insert into public.global_pdf_library (global_book_id,storage_path,uploaded_by) values ($1,$2,$3)',
        [ids[i], 'e2e/l03/' + ids[i] + '.pdf', identity.userId]
      );
      if (!book.marker) continue;
      for (const [j, number] of (i === 0 ? [7, 11, 7] : [17]).entries()) {
        await db.query(
          "insert into public.book_chunks (global_book_id,source_type,content,metadata,embedding) values ($1,'global_pdf',$2,$3::jsonb,$4::vector(1536))",
          [
            ids[i],
            book.marker + ' chicken recipe fragment ' + j,
            JSON.stringify({ book_title: 'STALE_UNVERIFIED_TITLE', page_number: number }),
            JSON.stringify(Array(1536).fill(book.near ? 1 : -1)),
          ]
        );
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/library', { waitUntil: 'domcontentloaded' });
    console.log('L03: library navigated');
    await page.getByRole('button', { name: /Catálogo CocinaCore/ }).click();
    await expect(page.getByRole('heading', { name: 'Explorá cocinas del mundo' })).toBeVisible();
    const discovery = page.getByRole('region', { name: 'Explorar el catálogo' });
    const images = discovery.locator('img');
    await expect(images).toHaveCount(9);
    console.log('L03: nine images found');
    for (const src of await images.evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute('src'))
    )) {
      expect(src).toMatch(/^\/images\/library\/regions\//);
      expect((await page.request.get(src!, { timeout: 5000 })).ok()).toBeTruthy();
    }
    await expect(discovery.getByRole('button', { name: /Mediterráneo.*3 libros/ })).toBeVisible();
    await expect(discovery.getByRole('button', { name: /Europa.*3 libros/ })).toBeVisible();
    await expect(discovery.getByRole('button', { name: 'Por clasificar · 1' })).toBeVisible();
    const showRegions = discovery.getByRole('button', { name: 'Ver todas las regiones' });
    await expect(discovery.getByRole('button', { name: /Asia.*1 libro/ })).toBeHidden();
    await showRegions.click();
    await expect(discovery.getByRole('button', { name: /Asia.*1 libro/ })).toBeVisible();
    await discovery.getByRole('button', { name: 'Mostrar menos regiones' }).click();
    await expect(discovery.getByRole('button', { name: /Asia.*1 libro/ })).toBeHidden();
    await discovery.getByRole('button', { name: /Mediterráneo.*3 libros/ }).click();
    console.log('L03: region selected');
    const results = page.getByRole('heading', { name: 'Catálogo CocinaCore', exact: true });
    await expect(results).toBeFocused();
    await expect
      .poll(async () => {
        const [heading, banner] = await Promise.all([
          results.boundingBox(),
          page.getByRole('banner', { name: 'Encabezado de CocinaCore' }).boundingBox(),
        ]);
        return heading && banner ? heading.y - (banner.y + banner.height) : -1;
      })
      .toBeGreaterThanOrEqual(0);
    const showFilters = page.getByRole('button', { name: 'Mostrar filtros' });
    await expect(page.getByRole('combobox', { name: /^País/ })).toBeHidden();
    await showFilters.click();
    await expect(page.getByRole('combobox', { name: /^País/ })).toBeVisible();
    await page.getByRole('combobox', { name: /^País/ }).selectOption('espana');
    console.log('L03: country selected');
    await page.getByRole('combobox', { name: /^Especialidad/ }).selectOption('meat-fish');
    await expect(page.getByText('2 de 5 libros', { exact: true })).toBeVisible();
    for (const book of books.slice(0, 2))
      await expect(page.getByText(book.title, { exact: true })).toHaveCount(1);
    for (const book of books.slice(2))
      await expect(page.getByText(book.title, { exact: true })).toHaveCount(0);
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: width === 320 ? 667 : 844 });
      await noOverflow(page);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    expect((await inspect(page)).requests).toHaveLength(0);
    console.log('L03: country and specialty intersection passed');
    await page.getByRole('link', { name: 'Consultar 2 libros' }).click();
    console.log('L03: catalog handoff opened');
    await page.getByRole('button', { name: 'Tengo un plato en mente' }).click();
    await expect(page.getByLabel('Modo')).toHaveValue('rag');
    await expect(page.getByLabel('Fuente bibliográfica')).toHaveValue('catalog');
    await expect(page.getByText('Libros seleccionados (2)', { exact: true })).toBeVisible();
    console.log('L03: selection verified');
    for (const book of books.slice(0, 2))
      await expect(page.getByText(book.title, { exact: true })).toBeVisible();
    await page.getByLabel('Nombre de receta (opcional)').fill('Pollo');
    await page.getByLabel(/Quiero cocinar con/).fill('chicken');
    await page.getByLabel('Restricciones (separadas por comas)').fill('none');
    await page.getByRole('button', { name: 'Generar receta' }).click();
    await expect(page.getByRole('heading', { name: generatedTitle, exact: true })).toBeVisible();
    console.log('L03: generation visible');
    const first = await inspect(page);
    expect(first.generationCallCount).toBe(1);
    const prompt =
      first.requests.find((r) => r.pathname.endsWith(':generateContent'))?.body.contents?.[0]
        ?.parts?.[0]?.text ?? '';
    expect(prompt).toContain(books[0].marker);
    expect(prompt).toContain(books[0].title);
    for (const book of books.slice(1, 4)) expect(prompt).not.toContain(book.marker);
    for (const excluded of [
      seed.globalBookTitle,
      seed.tenantBookTitle,
      seed.tenantBBookTitle,
      seed.tenantBSecretMarker,
      'STALE_UNVERIFIED_TITLE',
    ])
      expect(prompt).not.toContain(excluded);
    const firstHistory = await latestRecipeHistory(identity);
    expect(firstHistory?.recipe_payload).toMatchObject({
      mode: 'rag',
      ragContextUsed: true,
      libraryScope: { kind: 'catalog', bookIds: [a, b] },
    });
    expect(firstHistory?.recipe_payload.sources).toHaveLength(3);
    expect(firstHistory?.recipe_payload.sources?.every((s) => s.title === books[0].title)).toBe(
      true
    );
    await page.getByRole('button', { name: 'Generar receta' }).click();
    await expect.poll(() => recipeHistoryCount(identity)).toBe(seed.originalHistoryIds.length + 2);
    expect((await inspect(page)).generationCallCount).toBe(1);
    await page.getByRole('link', { name: 'Historial', exact: true }).click();
    const entry = page.getByRole('listitem').filter({ hasText: generatedTitle }).first();
    await entry.getByRole('button', { name: 'Ver detalle' }).click();
    const sources = entry.getByRole('region', { name: 'Fuentes del recetario' });
    await expect(sources).toContainText('2 libros seleccionados · 1 libro consultado');
    await expect(sources).toContainText('Páginas 7, 11');
    await expect(sources.getByText(books[0].title, { exact: true })).toHaveCount(1);
    for (const excluded of [
      books[1].title,
      books[2].title,
      books[3].title,
      seed.tenantBookTitle,
      seed.tenantBBookTitle,
      a,
      b,
      c,
      d,
      e,
    ])
      await expect(sources).not.toContainText(excluded);
    await noOverflow(page);
    console.log('L03: cache and trace verified');
    const beforeInvalid = await inspect(page);
    const api = '/api/library/searchable-books?source=catalog&bookId=';
    expect((await page.request.get(api + 'invalid')).status()).toBe(400);
    expect((await page.request.get(api + a + '&bookId=' + e)).status()).toBe(422);
    expect((await page.request.get(api + seed.tenantBookId)).status()).toBe(422);
    const partial = await page.request.post('/api/recipe-generate', {
      data: {
        mode: 'rag',
        ingredients: ['chicken'],
        libraryScope: { kind: 'catalog', bookIds: [a, e] },
      },
    });
    expect(partial.status()).toBe(422);
    expect((await inspect(page)).requests).toHaveLength(beforeInvalid.requests.length);
    const irrelevant = await page.request.post('/api/recipe-generate', {
      data: {
        mode: 'rag',
        ingredients: ['chicken'],
        libraryScope: { kind: 'catalog', bookIds: [b] },
      },
    });
    expect(irrelevant.status()).toBe(422);
    expect(await irrelevant.json()).toMatchObject({ code: 'RECIPE_SOURCE_NO_CONTEXT' });
    expect((await inspect(page)).generationCallCount).toBe(1);
    await page.goto('/recipes/search?source=catalog&bookId=invalid');
    await page.getByRole('button', { name: 'Tengo un plato en mente' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'La selección no es válida' })
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generar receta' })).toBeDisabled();
    await page.goto('/library', { waitUntil: 'domcontentloaded' });
    console.log('L03: library navigated');
    await page.getByRole('button', { name: /Catálogo CocinaCore/ }).click();
    await page
      .getByRole('listitem')
      .filter({ hasText: books[0].title })
      .getByText(books[0].title, { exact: true })
      .click();
    await page.getByRole('link', { name: 'Consultar solo este libro' }).click();
    await page.getByRole('button', { name: 'Tengo un plato en mente' }).click();
    await expect(page.getByText('Libros seleccionados (1)', { exact: true })).toBeVisible();
    await expect(
      page.getByText(books[0].title, { exact: true }).filter({ visible: true })
    ).toBeVisible();
  } finally {
    console.log('L03: fixture cleanup');
    try {
      if (guarded) {
        await db.query('delete from public.global_books where id=any($1::uuid[])', [ids]);
        if (seed) await cleanupConnectedRecipeData(seed);
        await clearRecipeCache();
      }
    } finally {
      await db.end();
    }
  }
});
