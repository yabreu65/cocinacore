import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const auth = vi.fn();
const read = vi.fn();
vi.mock('@/lib/auth/server', () => ({ requireUser: auth }));
vi.mock('@/lib/db/repositories/budgetSpendRepository', () => ({ readBudgetSpend: read }));
const { GET } = await import('./route');
const request = (query = 'timeZone=UTC') =>
  new NextRequest('http://localhost/api/shopping-list/budget-spend?' + query);
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id: scope.userId, tenant: { tenantId: scope.tenantId } });
  read.mockResolvedValue({ timeZone: 'UTC' });
});
describe('budget spend API', () => {
  it('uses authenticated scope and no-store', async () => {
    const result = await GET(request());
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('private, no-store');
    expect(read).toHaveBeenCalledWith(scope, 'UTC', expect.any(Date));
  });
  it.each(['', 'timeZone=Bad/Zone', 'timeZone=UTC&tenantId=other', 'timeZone=UTC&timeZone=UTC'])(
    'rejects invalid query %s',
    async (query) => {
      expect((await GET(request(query))).status).toBe(400);
      expect(read).not.toHaveBeenCalled();
    }
  );
  it('denies missing authentication and tenant', async () => {
    auth.mockRejectedValueOnce(new Error('Unauthorized'));
    expect((await GET(request())).status).toBe(401);
    auth.mockResolvedValueOnce({ id: scope.userId, tenant: null });
    expect((await GET(request())).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
  });
  it('returns an error, never an invented balance, on repository failure', async () => {
    read.mockRejectedValue(new Error('database unavailable'));
    expect((await GET(request())).status).toBe(500);
  });
});
