import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: vi.fn(), owner: vi.fn(), read: vi.fn(), redirect: vi.fn() }));
vi.mock('@/lib/auth/server', () => ({ getCurrentUser: mocks.user }));
vi.mock('@/lib/db/repositories/platformOwnerRepository', () => ({ isPlatformOwner: mocks.owner }));
vi.mock('@/lib/owner/metrics', () => ({
  householdTrialStates: ['En prueba', 'Prueba vencida', 'Bloqueo registrado', 'Prueba programada', 'Sin fechas válidas'],
  getOwnerHouseholds: mocks.read,
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
const { default: Page } = await import('./page');

describe('owner household directory', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({ id: 'platform-owner', tenant: { tenantId: 'owner-tenant' } });
    mocks.owner.mockResolvedValue(true);
    mocks.redirect.mockImplementation((path: string) => { throw new Error('redirect ' + path); });
    mocks.read.mockResolvedValue({ total: 0, inTrial: 0, expired: 0, blocked: 0, matching: 0, page: 1, pages: 1, households: [] });
  });

  it('denies anonymous and non-platform users before the privileged read', async () => {
    mocks.user.mockResolvedValueOnce(null);
    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow('redirect /login');
    mocks.owner.mockResolvedValueOnce(false);
    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow('redirect /app');
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it('uses normalized bounded filters and approved owner check', async () => {
    await Page({ searchParams: Promise.resolve({ q: '  familia  ', estado: 'Prueba vencida', pagina: '3' }) });
    expect(mocks.owner.mock.invocationCallOrder[0]).toBeLessThan(mocks.read.mock.invocationCallOrder[0]);
    expect(mocks.read).toHaveBeenCalledWith({ q: 'familia', status: 'Prueba vencida', page: 3 });
    await Page({ searchParams: Promise.resolve({ q: ['a', 'b'], estado: 'fake', pagina: '-1' }) });
    expect(mocks.read).toHaveBeenLastCalledWith({ q: '', status: '', page: 1 });
  });

  it('acknowledges empty directory and does not fake data on failure', async () => {
    expect(renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }))).toContain('Todavía no hay hogares');
    mocks.read.mockRejectedValueOnce(new Error('PRIVATE_DB_DIAGNOSTIC'));
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('Directorio de hogares temporalmente no disponible');
    expect(html).not.toContain('PRIVATE_DB_DIAGNOSTIC');
    expect(html).not.toContain('Prueba vencida');
  });

  it('shows registration and stored trial state without presenting a fake subscription', async () => {
    mocks.read.mockResolvedValueOnce({
      total: 25, inTrial: 1, expired: 24, blocked: 0, matching: 25, page: 1, pages: 2,
      households: [{ id: 'h1', name: 'Familia de prueba', created_at: '2026-12-01T00:00:00Z',
        trial_started_at: '2026-12-01T00:00:00Z', trial_ends_at: '2026-12-15T00:00:00Z',
        customer_count: 2, trial_status: 'Prueba vencida' }],
    });
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('Familia de prueba');
    expect(html).toContain('Usuarios de clientes');
    expect(html).toContain('Prueba vencida');
    expect(html).toContain('Página 1 de 2');
    expect(html).toContain('Siguiente');
    expect(html).not.toContain('h1</');
  });
});
