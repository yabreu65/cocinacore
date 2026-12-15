import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const auth = vi.fn();
const read = vi.fn();
vi.mock('@/lib/auth/server', () => ({ requireUser: auth }));
vi.mock('@/lib/db/repositories/monthlyPurchaseSpendRepository', () => ({
  readMonthlyPurchaseSpend: read,
}));
const { GET } = await import('./route');
const request = (query = 'month=2026-12&timeZone=UTC') =>
  new NextRequest('http://localhost/api/shopping-list/monthly-spend?' + query);
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const summary = { month: '2026-12', timeZone: 'UTC', total: 1, covered: 0, subtotals: [] };
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id: scope.userId, tenant: { tenantId: scope.tenantId } });
  read.mockResolvedValue(summary);
});
describe('monthly spend API', () => {
  it('derives scope exclusively from authentication and never caches private results', async () => {
    const result = await GET(request());
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('private, no-store');
    expect(await result.json()).toEqual(summary);
    expect(read).toHaveBeenCalledWith(scope, '2026-12', 'UTC');
  });
  it.each([
    'month=2026-13&timeZone=UTC',
    'month=2026-12',
    'month=2026-12&timeZone=UTC&tenantId=other',
    'month=2026-12&month=2026-11&timeZone=UTC',
  ])('rejects invalid or extra query %s', async (query) => {
    expect((await GET(request(query))).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
  });
  it('denies absent authentication or household', async () => {
    auth.mockRejectedValueOnce(new Error('Unauthorized'));
    expect((await GET(request())).status).toBe(401);
    auth.mockResolvedValueOnce({ id: scope.userId, tenant: null });
    expect((await GET(request())).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
  });
  it('does not turn repository failures into zero spending', async () => {
    read.mockRejectedValue(new Error('database unavailable'));
    expect((await GET(request())).status).toBe(500);
  });
});
