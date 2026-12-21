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
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
const { default: Page } = await import('./page');

describe('owner global taxonomy projection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user.mockResolvedValue({ id: 'owner' });
    mocks.owner.mockResolvedValue(true);
    mocks.query.mockResolvedValue({ rows: [] });
  });
  it('requires platform ownership before any query', async () => {
    mocks.owner.mockResolvedValue(false);
    await expect(Page()).rejects.toThrow('/app');
    expect(mocks.query).not.toHaveBeenCalled();
    mocks.user.mockResolvedValue(null);
    await expect(Page()).rejects.toThrow('/login');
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
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain('Libros visibles');
    expect(html).toContain('Por clasificar');
    expect(html).toContain('Iberoamericana');
    expect(html).toContain('Europa · Mediterráneo');
    expect(html).toContain('Panadería y masas');
    expect(html.match(/>Libro de prueba</g)).toHaveLength(1);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.query.mock.calls[0][0]).toContain('limit 24');
  });
});
