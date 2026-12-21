import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  owner: vi.fn(),
  query: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(path);
  }),
}));
vi.mock('@/lib/auth/server', () => ({ getCurrentUser: mocks.user }));
vi.mock('@/lib/db', () => ({ query: mocks.query }));
vi.mock('@/lib/db/repositories/platformOwnerRepository', () => ({ isPlatformOwner: mocks.owner }));
vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ refresh: vi.fn() }),
}));
const { default: Page } = await import('./page');
const renderPage = (params: Record<string, string> = {}) =>
  Page({ searchParams: Promise.resolve(params) });

describe('owner global taxonomy projection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user.mockResolvedValue({ id: 'owner' });
    mocks.owner.mockResolvedValue(true);
    mocks.query.mockResolvedValue({ rows: [] });
  });
  it('requires platform ownership before any query', async () => {
    mocks.owner.mockResolvedValue(false);
    await expect(renderPage()).rejects.toThrow('/app');
    expect(mocks.query).not.toHaveBeenCalled();
    mocks.user.mockResolvedValue(null);
    await expect(renderPage()).rejects.toThrow('/login');
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it('shows the legacy and projected labels without hiding or duplicating a book', async () => {
    mocks.query.mockResolvedValue({
      rows: [
        {
          id: 'legacy',
          title: 'Libro antiguo',
          cuisine_region: 'Iberoamericana',
          cuisine_country: null,
          cuisine_style: 'casero',
          tags: [],
        },
        {
          id: 'test',
          title: 'Libro de prueba',
          cuisine_region: 'Europa',
          cuisine_country: 'Italia',
          cuisine_style: null,
          tags: ['Panadería'],
        },
      ],
    });
    const html = renderToStaticMarkup(await renderPage());
    expect(html).toContain('Libros registrados');
    expect(html).toContain('Por clasificar');
    expect(html).toContain('Iberoamericana');
    expect(html).toContain('Europa · Mediterráneo');
    expect(html).toContain('Panadería y masas');
    expect(html.match(/>Libro de prueba</g)).toHaveLength(1);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.query.mock.calls[0][0]).not.toContain('limit 24');
    expect(mocks.query.mock.calls[0][0]).not.toContain('storage_path');
    expect(html).toContain('Mostrando 1–2 de 2');
    expect(html).toContain('Editar clasificación');
  });
  it('renders the second page and no-match state without changing global counts', async () => {
    mocks.query.mockResolvedValue({
      rows: Array.from({ length: 25 }, (_, i) => ({
        id: String(i),
        title: 'Libro ' + i,
        author: null,
        cuisine_region: 'Europa',
        cuisine_country: null,
        cuisine_style: null,
        tags: [],
      })),
    });
    const html = renderToStaticMarkup(await renderPage({ page: '2', region: 'europe' }));
    expect(html).toContain('Página 2 de 3');
    expect(html).toContain('Mostrando 13–24 de 25');
    expect(html).toContain('Libro 12');
    expect(html).not.toContain('>Libro 0<');
    expect(html).toContain('region=europe&amp;page=3');
    const noMatch = renderToStaticMarkup(await renderPage({ q: 'inexistente' }));
    expect(noMatch).toContain('No encontramos libros con esos filtros.');
    expect(noMatch).toContain('0 de 25 libros');
  });
  it('renders a genuinely empty collection', async () => {
    expect(renderToStaticMarkup(await renderPage())).toContain(
      'Todavía no hay libros en la biblioteca global.'
    );
  });
});
