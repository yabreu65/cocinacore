import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  scopedTransaction: vi.fn(),
  clientQuery: vi.fn(),
}));

vi.mock('@/lib/auth/server', () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock('@/lib/db', () => ({ scopedTransaction: mocks.scopedTransaction }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { default: LibraryPage } = await import('./page');

describe('authenticated library page data access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({
      id: 'authenticated-user',
      tenant: { tenantId: 'authenticated-tenant', tenantType: 'home', role: 'admin' },
    });
    mocks.clientQuery.mockResolvedValue({ rows: [] });
    mocks.scopedTransaction.mockImplementation(
      async (
        _scope: unknown,
        operation: (client: { query: typeof mocks.clientQuery }) => Promise<unknown>
      ) => operation({ query: mocks.clientQuery })
    );
  });

  it('loads books and PDFs on the same scoped client and authenticated tenant/user', async () => {
    await LibraryPage();
    expect(mocks.scopedTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.scopedTransaction.mock.calls[0]?.[0]).toEqual({
      tenantId: 'authenticated-tenant',
      userId: 'authenticated-user',
    });
    expect(mocks.clientQuery).toHaveBeenCalledTimes(2);
    const [tenantSql, params] = mocks.clientQuery.mock.calls[0] as [string, unknown[]];
    expect(tenantSql).toContain('tenant_id = $1');
    expect(params).toEqual(['authenticated-tenant']);
  });

  it('shows one titled card per private PDF without exposing storage paths', async () => {
    const pdf = {
      id: 'pdf-1',
      tenant_book_id: 'old-book',
      storage_path: 'private/book.pdf',
      created_at: '2026-11-14T12:00:00.123456Z',
      processing_status: 'ready',
      page_count: 20,
      uploaded_by: 'authenticated-user',
      book_id: 'old-book',
      book_title: 'Older linked book',
      book_author: 'Author',
      total_count: '3',
    };
    mocks.clientQuery.mockResolvedValueOnce({
      rows: [
        pdf,
        { ...pdf, id: 'pdf-2' },
        {
          ...pdf,
          id: 'pdf-3',
          tenant_book_id: 'foreign',
          book_id: null,
          book_title: null,
          book_author: null,
        },
      ],
    });
    const markup = renderToStaticMarkup(await LibraryPage());
    const sql = mocks.clientQuery.mock.calls[0][0] as string;
    expect(sql).toContain('with visible_pdfs as');
    expect(sql).toContain(
      'left join public.tenant_books b on b.id = p.tenant_book_id and b.tenant_id = $1'
    );
    expect(sql.match(/limit 50/g)).toHaveLength(1);
    expect(markup.match(/>Older linked book</g)).toHaveLength(2);
    expect(markup).toContain('3 de 5 libros');
    expect(markup).toContain('Disponible para recetas');
    expect(markup).toContain('Eliminar libro');
    expect(markup).not.toContain('private/book.pdf');
    expect(markup).not.toContain('Libros vinculados');
    expect(markup).not.toContain('foreign');
    expect(markup).not.toContain('authenticated-user');
    expect(markup).not.toContain('uploaded_by');
  });
  it('shows the actual quota and allows members to manage only their own books', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 'authenticated-user',
      tenant: { tenantId: 'authenticated-tenant', tenantType: 'home', role: 'member' },
    });
    const base = {
      id: 'pdf-own',
      book_title: 'Libro mío',
      book_author: null,
      total_count: '5',
      created_at: '2026-11-14T12:00:00Z',
      processing_status: 'failed',
      page_count: null,
      uploaded_by: 'authenticated-user',
    };
    mocks.clientQuery.mockResolvedValueOnce({
      rows: [
        base,
        { ...base, id: 'pdf-other', book_title: 'Libro compartido', uploaded_by: 'other-member' },
      ],
    });
    const markup = renderToStaticMarkup(await LibraryPage());
    expect(markup).toContain('5 de 5 libros');
    expect(markup).toContain('No se pudo procesar');
    expect(markup).toContain('Biblioteca completa');
    expect(markup).not.toContain('href="/library/upload"');
    expect(markup).toContain('Eliminar libro: Libro mío');
    expect(markup).not.toContain('Eliminar libro: Libro compartido');
  });

  it('renders only global PDF book metadata, without exposing storage paths', async () => {
    mocks.clientQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
      rows: [
        {
          id: '12345678-1234-4234-8234-123456789abc',
          title: 'Global cookbook',
          author: 'Chef',
          description: 'Recipes',
          cuisine_region: 'Europa',
          cuisine_country: 'Italia',
          cuisine_style: 'casero',
          tags: ['Panadería', 'internal-only-test-tag'],
          storage_path: 'global-pdfs/secret.pdf',
        },
      ],
    });
    const markup = renderToStaticMarkup(await LibraryPage());
    const sql = mocks.clientQuery.mock.calls[1][0] as string;
    expect(sql).toContain('from public.global_books');
    expect(sql).toContain('exists (select 1 from public.global_pdf_library');
    expect(sql).not.toContain('storage_path');
    expect(markup).toContain('Global cookbook');
    expect(markup).toContain('/recipes/search?source=catalog&amp;bookId=12345678-1234-4234-8234-123456789abc');
    expect(markup).toContain('Chef');
    expect(markup).toContain('Europa · Mediterráneo');
    expect(markup).toContain('Italia');
    expect(markup).toContain('Panadería y masas');
    expect(markup).not.toContain('internal-only-test-tag');
    expect(markup).not.toContain('global-pdfs/secret.pdf');
  });

  it('displays an editorial override without leaking the revision or original metadata', async () => {
    mocks.clientQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
      rows: [
        {
          id: 'global-override',
          title: 'Edited cookbook',
          author: null,
          description: null,
          cuisine_region: 'Original legacy classification',
          cuisine_country: 'Original country',
          cuisine_style: null,
          tags: ['Panadería'],
          editorial_regions: ['latin-america-caribbean'],
          editorial_country: 'Venezuela',
          editorial_specialties: ['sauces'],
          editorial_revision: 12345,
        },
      ],
    });
    const markup = renderToStaticMarkup(await LibraryPage());
    expect(markup).toContain('América Latina y el Caribe');
    expect(markup).toContain('Venezuela');
    expect(markup).toContain('Salsas y fondos');
    expect(markup).not.toContain('Original country');
    expect(markup).not.toContain('12345');
    expect(markup).not.toContain('Editar clasificación');
  });

  it('links to private uploads and explains their scope', async () => {
    const markup = renderToStaticMarkup(await LibraryPage());
    expect(markup).toContain('href="/library/upload"');
    expect(markup).toContain('Agregar libro PDF');
    expect(markup).toContain('fuentes privadas de tu hogar');
    expect(markup).toContain('0 de 5 libros');
  });

  it('shows the professional plan quota', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 'authenticated-user',
      tenant: { tenantId: 'authenticated-tenant', tenantType: 'professional' },
    });
    expect(renderToStaticMarkup(await LibraryPage())).toContain('0 de 15 libros');
  });

  it('shows an empty global catalog', async () => {
    expect(renderToStaticMarkup(await LibraryPage())).toContain(
      'No hay libros globales disponibles.'
    );
  });
  it('does not query tenant documents without an authenticated tenant', async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 'authenticated-user', tenant: null });
    await LibraryPage();
    expect(mocks.scopedTransaction).not.toHaveBeenCalled();
    expect(mocks.clientQuery).not.toHaveBeenCalled();
  });
});
