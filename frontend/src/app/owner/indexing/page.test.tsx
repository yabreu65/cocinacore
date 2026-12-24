import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: vi.fn(), owner: vi.fn(), query: vi.fn(), scope: vi.fn(), redirect: vi.fn() }));
vi.mock('@/lib/auth/server', () => ({ getCurrentUser: mocks.user }));
vi.mock('@/lib/db/repositories/platformOwnerRepository', () => ({ isPlatformOwner: mocks.owner }));
vi.mock('@/lib/db', () => ({ scopedTransaction: mocks.scope }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));

const { default: Page } = await import('./page');

describe('owner indexing page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({ id: 'owner', tenant: { tenantId: 'owner-tenant' } });
    mocks.owner.mockResolvedValue(true);
    mocks.redirect.mockImplementation((path: string) => { throw new Error('redirect ' + path); });
    mocks.query.mockResolvedValue({ rows: [] });
    mocks.scope.mockImplementation((_scope: unknown, callback: (client: { query: typeof mocks.query }) => unknown) => callback({ query: mocks.query }));
  });

  it('denies anonymous and household users before querying indexing', async () => {
    mocks.user.mockResolvedValueOnce(null);
    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow('redirect /login');
    expect(mocks.owner).not.toHaveBeenCalled();
    mocks.owner.mockResolvedValueOnce(false);
    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow('redirect /app');
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('queries global aggregates after verifying the platform administrator', async () => {
    const markup = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
    expect(mocks.owner.mock.invocationCallOrder[0]).toBeLessThan(mocks.query.mock.invocationCallOrder[0]);
    expect(mocks.query).toHaveBeenCalledOnce();
    expect(mocks.scope).toHaveBeenCalledWith({ tenantId: 'owner-tenant', userId: 'owner' }, expect.any(Function));
    const sql = mocks.query.mock.calls[0][0] as string;
    expect(sql).toContain("source_type = 'global_pdf'");
    expect(sql).toContain('tenant_id is null and tenant_book_id is null');
    expect(markup).toContain('Todavía no hay libros globales registrados.');
    expect(markup).not.toContain('temporalmente no disponible');
  });

  it('does not substitute zeros or disclose diagnostic errors when the DB read fails', async () => {
    mocks.query.mockRejectedValueOnce(new Error('PRIVATE_DB_DIAGNOSTIC'));
    const markup = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
    expect(markup).toContain('Estado de indexación temporalmente no disponible.');
    expect(markup).not.toContain('PRIVATE_DB_DIAGNOSTIC');
    expect(markup).not.toContain('Fragmentos globales');
  });

  it('filters results and presents unknown total pages honestly', async () => {
    const row = { id: 'book-a', title: 'Cocina mediterránea', pdf_count: 1, page_total: null,
      fragment_count: 5, compatible_count: 2, models: ['Otro modelo'], matched_pages: 1 };
    mocks.query.mockResolvedValueOnce({ rows: [row, { ...row, id: 'b', title: 'Cocina andina' }] });
    const markup = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ q: 'mediterránea' }) }));
    expect(markup).toContain('Cocina mediterránea');
    expect(markup).not.toContain('Cocina andina');
    expect(markup).toContain('Total de páginas desconocido');
    expect(markup).toContain('3 fragmentos no compatibles');
  });
});
