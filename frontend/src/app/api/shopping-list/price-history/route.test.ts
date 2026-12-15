import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const auth = vi.fn();
const read = vi.fn();
vi.mock('@/lib/auth/server', () => ({ requireUser: auth }));
vi.mock('@/lib/db/repositories/purchasePriceHistoryRepository', () => ({
  readPurchasePriceHistory: read,
}));
const { GET } = await import('./route');
const request = (query = 'ingredient=Arroz') =>
  new NextRequest('http://localhost/api/shopping-list/price-history?' + query);
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const result = { ingredient: 'arroz', truncated: false, entries: [] };
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id: scope.userId, tenant: { tenantId: scope.tenantId } });
  read.mockResolvedValue(result);
});
describe('price history API', () => {
  it('uses server identity and private no-store cache policy', async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual(result);
    expect(read).toHaveBeenCalledWith(scope, 'arroz');
  });
  it.each([
    '',
    'ingredient=',
    'ingredient=arroz&ingredient=pollo',
    'ingredient=arroz&tenantId=other',
  ])('denies invalid parameters %s', async (query) => {
    expect((await GET(request(query))).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
  });
  it('denies absent session or household', async () => {
    auth.mockRejectedValueOnce(new Error('Unauthorized'));
    expect((await GET(request())).status).toBe(401);
    auth.mockResolvedValueOnce({ id: scope.userId, tenant: null });
    expect((await GET(request())).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
  });
  it('does not disguise DB failure as empty history', async () => {
    read.mockRejectedValue(new Error('Unavailable'));
    expect((await GET(request())).status).toBe(500);
  });
});
