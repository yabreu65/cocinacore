import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { Pool } from 'pg';
import { validateE2ETargets } from '../database-target';
import { hasExplicitOwnerCredentials, injectOwnerAuth, signupIsolatedE2EUser } from '../fixtures/auth';
import { assertE2EDisposableIsolation, resolveAuthenticatedE2EIdentity, closeE2EDatabase } from '../fixtures/database';

test.afterAll(async () => closeE2EDatabase());

test('ADM01 global model compatibility, attributable pages, authorization and responsive navigation', async ({ page }) => {
  test.skip(!hasExplicitOwnerCredentials(), 'Requires disposable owner credentials.');
  const db = new Pool({ connectionString: validateE2ETargets(process.env).databaseUrl });
  const id = randomUUID();
  const privateId = randomUUID();
  let guarded = false;
  try {
    await assertE2EDisposableIsolation(db);
    guarded = true;
    await signupIsolatedE2EUser(page, 'adm01-indexing');
    const user = await resolveAuthenticatedE2EIdentity(page);
    await page.goto('/owner/indexing');
    await expect(page).toHaveURL(/\/app/);
    await db.query("insert into public.global_books (id,title) values ($1,'ADM01 Cocina global')", [id]);
    await db.query("insert into public.tenant_books (id,tenant_id,title) values ($1,$2,'ADM01 PRIVATE BOOK')", [privateId,user.tenantId]);
    await db.query('insert into public.global_pdf_library (global_book_id,storage_path,page_count,uploaded_by) values ($1,$2,4,$3)', [id,'internal-path-adm01.pdf',user.userId]);
    const vector = JSON.stringify(Array(1536).fill(1));
    for (const [model, pageNumber, path] of [
      ['gemini-embedding-001', 1, 'internal-path-adm01.pdf'],
      ['gemini-embedding-001', 1, 'internal-path-adm01.pdf'],
      ['gemini-embedding-001', 2, 'internal-path-adm01.pdf'],
      ['gemini-embedding-001', 'invalid', 'internal-path-adm01.pdf'],
      ['gemini-embedding-001', 5, 'internal-path-adm01.pdf'],
      ['gemini-embedding-001', 3, 'different-path.pdf'],
      ['private-unexpected-model', 3, 'internal-path-adm01.pdf'],
    ]) {
      await db.query("insert into public.book_chunks (global_book_id,source_type,content,metadata,embedding) values ($1,'global_pdf','PRIVATE_FRAGMENT_TEXT',$2::jsonb,$3::vector(1536))", [id, JSON.stringify({ embedding_model: model, page_number: pageNumber, storage_path: path }), vector]);
    }
    await db.query("insert into public.book_chunks (tenant_book_id,tenant_id,source_type,content,metadata,embedding) values ($1,$2,'tenant_pdf','PRIVATE_TENANT_TEXT',$3::jsonb,$4::vector(1536))", [privateId,user.tenantId,JSON.stringify({embedding_model:'gemini-embedding-001'}),vector]);
    await page.context().clearCookies();
    await injectOwnerAuth(page);
    await page.goto('/owner/indexing');
    const book = page.getByRole('listitem').filter({ hasText: 'ADM01 Cocina global' });
    await expect(book).toContainText('Disponible');
    await expect(book).toContainText('2 / 4');
    await expect(book).toContainText('1 fragmentos no compatibles');
    await expect(book.getByText('7', { exact: true })).toBeVisible();
    await expect(book.getByText('6', { exact: true })).toBeVisible();
    for (const secret of ['PRIVATE_FRAGMENT_TEXT', 'PRIVATE_TENANT_TEXT', 'ADM01 PRIVATE BOOK', 'internal-path-adm01.pdf', 'private-unexpected-model']) {
      expect(await page.content()).not.toContain(secret);
    }
    for (const width of [320, 390, 430, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Abrir menú de administración' }).click();
    const nav = page.getByRole('navigation', { name: 'Administración móvil' });
    await expect(nav.getByRole('link', { name: 'Indexación', exact: true })).toHaveAttribute('aria-current','page');
    await page.keyboard.press('Escape');
    await page.getByRole('searchbox', { name: 'Buscar por título' }).fill('sin coincidencia adm01');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page).toHaveURL(/q=sin(?:\+|%20)coincidencia(?:\+|%20)adm01/);
    const result = page.getByRole('main').getByRole('region', { name: 'Estado por libro' });
    await expect(result.getByText('No hay libros que coincidan con los filtros.', { exact: true })).toBeVisible();
  } finally {
    if (guarded) {
      await db.query('delete from public.global_books where id=$1', [id]);
      await db.query('delete from public.tenant_books where id=$1', [privateId]);
    }
    await db.end();
  }
});
