import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ user: vi.fn(), context: vi.fn() }));
vi.mock('@/lib/auth/server', () => ({ requireUser: mocks.user }));
vi.mock('@/lib/recipes/persisted-context', () => ({ loadPersistedRecipeContext: mocks.context }));
import { GET } from './route';
const req = () => new NextRequest('http://localhost/api/shopping-list/seasonal?tenantId=other');
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: 'me', tenant: { tenantId: 'home' } });
});
describe('seasonal guide', () => {
  it('denies anonymous and tenantless users', async () => {
    mocks.user.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ id: 'me' });
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req())).status).toBe(401);
    expect(mocks.context).not.toHaveBeenCalled();
  });
  it('limits context to the authenticated home and returns only the guide', async () => {
    mocks.context.mockResolvedValue({
      profile: { allergies: ['private allergy'], avoid: [] },
      quickLots: [{ ingredient_name: 'private stock' }],
    });
    const r = await GET(req());
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.context).toHaveBeenCalledWith('me', 'home', true);
    const data: unknown = await r.json();
    expect(data).toMatchObject({
      seasons: [
        { title: 'Verano' },
        { title: 'Otoño' },
        { title: 'Invierno' },
        { title: 'Primavera' },
      ],
    });
    expect(JSON.stringify(data)).not.toContain('private');
  });
  it('does not substitute an unfiltered calendar on profile failure', async () => {
    mocks.context.mockRejectedValue(new Error('private'));
    const r = await GET(req());
    expect(r.status).toBe(503);
    expect(await r.text()).not.toContain('private');
  });
});
