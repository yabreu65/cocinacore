import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const auth = vi.fn();
const read = vi.fn();
const write = vi.fn();
vi.mock('@/lib/auth/server', () => ({ requireUser: auth }));
vi.mock('@/lib/db/repositories/householdBudgetRepository', () => ({
  readHouseholdBudget: read,
  updateHouseholdBudget: write,
}));
const { GET, PUT } = await import('./route');
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const settings = { weekly: '75000.00', monthly: '300000.00', currency: 'ARS', timeZone: 'UTC' };
const get = () => new NextRequest('http://localhost/api/shopping-list/budget');
const put = (body: unknown) =>
  new NextRequest('http://localhost/api/shopping-list/budget', {
    method: 'PUT',
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id: scope.userId, tenant: { tenantId: scope.tenantId, role: 'owner' } });
  read.mockResolvedValue({ settings, canManage: true });
  write.mockResolvedValue({ settings, canManage: true });
});
describe('household budget API', () => {
  it('loads persisted settings from session scope and uses private no-store', async () => {
    const r = await GET(get());
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('private, no-store');
    expect(await r.json()).toEqual({ settings, canManage: true });
    expect(read).toHaveBeenCalledWith(scope);
  });
  it('saves validated normalized settings under server scope', async () => {
    const r = await PUT(put({ ...settings, weekly: '75000' }));
    expect(r.status).toBe(200);
    expect(write).toHaveBeenCalledWith(scope, settings);
  });
  it.each([null, {}, { ...settings, tenantId: 'other' }, { ...settings, monthly: '-1' }])(
    'rejects bad writes %j',
    async (body) => {
      expect((await PUT(put(body))).status).toBe(400);
      expect(write).not.toHaveBeenCalled();
    }
  );
  it('honors repository denial even with owner session claim', async () => {
    write.mockResolvedValue(null);
    expect((await PUT(put(settings))).status).toBe(403);
  });
  it('denies absent authentication and household', async () => {
    auth.mockRejectedValueOnce(new Error('Unauthorized'));
    expect((await GET(get())).status).toBe(401);
    auth.mockResolvedValueOnce({ id: scope.userId, tenant: null });
    expect((await PUT(put(settings))).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
  it('rejects URL scope overrides', async () => {
    expect(
      (await GET(new NextRequest('http://localhost/api/shopping-list/budget?tenantId=other')))
        .status
    ).toBe(400);
    expect(read).not.toHaveBeenCalled();
  });
});
