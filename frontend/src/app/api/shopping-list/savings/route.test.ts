import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const auth = vi.fn(),
  budget = vi.fn(),
  read = vi.fn();
vi.mock('@/lib/auth/server', () => ({ requireUser: auth }));
vi.mock('@/lib/db/repositories/householdBudgetRepository', () => ({ readHouseholdBudget: budget }));
vi.mock('@/lib/db/repositories/monthlyPurchaseSpendRepository', () => ({
  readMonthlyPurchaseSpend: read,
}));
const { GET } = await import('./route');
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const request = (query = 'timeZone=UTC') =>
  new NextRequest('http://localhost/api/shopping-list/savings?' + query);
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id: scope.userId, tenant: { tenantId: scope.tenantId } });
  budget.mockResolvedValue({ settings: { timeZone: 'America/Caracas' } });
  read.mockImplementation(async (_scope: unknown, month: string, timeZone: string) => ({
    month,
    timeZone,
    total: 0,
    covered: 0,
    subtotals: [],
  }));
});
describe('savings API', () => {
  it('uses server household timezone and session scope', async () => {
    const result = await GET(request());
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('private, no-store');
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledWith(
      scope,
      expect.stringMatching(/^20\d\d-\d\d$/),
      'America/Caracas'
    );
  });
  it('denies invalid or foreign scope', async () => {
    expect((await GET(request('timeZone=UTC&tenantId=other'))).status).toBe(400);
    auth.mockRejectedValueOnce(new Error('Unauthorized'));
    expect((await GET(request())).status).toBe(401);
    budget.mockResolvedValueOnce(null);
    expect((await GET(request())).status).toBe(403);
    expect(read).not.toHaveBeenCalled();
  });
  it('does not hide database failure as savings', async () => {
    read.mockRejectedValue(new Error('db'));
    expect((await GET(request())).status).toBe(500);
  });
});
