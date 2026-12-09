import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ session: vi.fn(), platform: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getSessionFromRequest: mocks.session }));
vi.mock('@/lib/db/repositories/platformOwnerRepository', () => ({ isPlatformOwner: mocks.platform }));
const { proxy } = await import('./proxy');

const request = (path: string) => new NextRequest('https://cocinacore.test' + path);
const user = (role: string) => ({ id: 'u1', tenant: { tenantId: 't1', role } });
const destination = (response: Response) => new URL(response.headers.get('location') ?? '/', 'https://cocinacore.test').pathname;

describe('unified login boundary', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ user: user('owner') });
    mocks.platform.mockResolvedValue(false);
  });
  it.each(['/owner', '/owner/global-pdfs/upload'])('denies a household owner access to %s', async path => {
    expect(destination(await proxy(request(path)))).toBe('/app');
  });
  it.each(['/api/owner/health', '/api/embeddings', '/api/owner/global-pdfs'])('denies household API cross-access %s', async path => {
    expect((await proxy(request(path))).status).toBe(403);
  });
  it.each(['/app', '/dashboard', '/recipes/search', '/meal-planner', '/shopping-list', '/profile', '/library', '/members'])('keeps platform accounts out of household UI %s', async path => {
    mocks.session.mockResolvedValue({ user: user('member') });
    mocks.platform.mockResolvedValue(true);
    expect(destination(await proxy(request(path)))).toBe('/owner');
  });
  it.each(['/api/dashboard', '/api/inventory', '/api/recipes', '/api/meal-plan', '/api/recipe-generate', '/api/library/private-pdfs'])('blocks platform access to household API %s', async path => {
    mocks.platform.mockResolvedValue(true);
    expect((await proxy(request(path))).status).toBe(403);
  });
  it('preserves authorized household and platform paths', async () => {
    expect((await proxy(request('/app'))).headers.get('x-middleware-next')).toBe('1');
    expect((await proxy(request('/members'))).headers.get('x-middleware-next')).toBe('1');
    mocks.platform.mockResolvedValue(true);
    expect((await proxy(request('/owner'))).headers.get('x-middleware-next')).toBe('1');
    expect((await proxy(request('/api/embeddings'))).headers.get('x-middleware-next')).toBe('1');
  });
  it('denies member-only access to administration of household members', async () => {
    mocks.session.mockResolvedValue({ user: user('member') });
    expect(destination(await proxy(request('/members')))).toBe('/app');
  });
  it('redirects an authenticated visit to login using current authority', async () => {
    expect(destination(await proxy(request('/login?next=/owner')))).toBe('/app');
    mocks.platform.mockResolvedValue(true);
    expect(destination(await proxy(request('/login?next=/recipes')))).toBe('/owner');
    expect(destination(await proxy(request('/login?next=/owner/global-pdfs')))).toBe('/owner/global-pdfs');
  });
  it('handles anonymous or revoked sessions and preserves anonymous login', async () => {
    mocks.session.mockResolvedValue(null);
    const result = await proxy(request('/owner/global-pdfs?tab=ready'));
    expect(destination(result)).toBe('/login');
    expect(new URL(result.headers.get('location')!).searchParams.get('next')).toBe('/owner/global-pdfs?tab=ready');
    expect((await proxy(request('/api/dashboard'))).status).toBe(401);
    expect((await proxy(request('/login'))).headers.get('x-middleware-next')).toBe('1');
    expect(mocks.platform).not.toHaveBeenCalled();
  });
  it('fails closed on authority or session lookup errors', async () => {
    mocks.platform.mockRejectedValueOnce(new Error('database unavailable'));
    expect((await proxy(request('/api/dashboard'))).status).toBe(503);
    mocks.session.mockRejectedValueOnce(new Error('database unavailable'));
    expect((await proxy(request('/app'))).status).toBe(503);
  });
  it.each(['/api/health', '/api/auth/login', '/api/auth/logout', '/forgot-password', '/reset-password', '/signup'])('does not add a role gate to public %s', async path => {
    expect((await proxy(request(path))).headers.get('x-middleware-next')).toBe('1');
    expect(mocks.session).not.toHaveBeenCalled();
  });
});
