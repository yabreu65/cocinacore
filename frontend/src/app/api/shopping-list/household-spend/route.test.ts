import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const auth = vi.fn();
const read = vi.fn();
const readMonthly = vi.fn();
vi.mock('@/lib/auth/server', () => ({ requireUser: auth }));
vi.mock('@/lib/db/repositories/householdSpendRepository', () => ({
  readHouseholdSpend: read,
  readMonthlyHouseholdSpend: readMonthly,
}));
const { GET } = await import('./route');
const request = (query = 'timeZone=UTC') =>
  new NextRequest('http://localhost/api/shopping-list/household-spend?' + query);
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const summary = { month: '2026-12', timeZone: 'UTC', total: 1, covered: 0, subtotals: [] };

beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id: scope.userId, tenant: { tenantId: scope.tenantId } });
  read.mockResolvedValue({ timeZone: 'UTC' });
  readMonthly.mockResolvedValue(summary);
});

describe('household spend API', () => {
  it('uses authenticated scope, current periods and no-store', async () => {
    const result = await GET(request());
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('private, no-store');
    expect(read).toHaveBeenCalledWith(scope, 'UTC', expect.any(Date));
    expect(readMonthly).not.toHaveBeenCalled();
  });

  it('returns a requested household month with authenticated scope', async () => {
    const result = await GET(request('month=2026-12&timeZone=UTC'));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual(summary);
    expect(readMonthly).toHaveBeenCalledWith(scope, '2026-12', 'UTC');
    expect(read).not.toHaveBeenCalled();
  });

  it.each([
    '',
    'timeZone=Bad/Zone',
    'timeZone=UTC&tenantId=other',
    'timeZone=UTC&timeZone=UTC',
    'month=2026-13&timeZone=UTC',
    'month=2026-12&timeZone=Bad/Zone',
    'month=2026-12&timeZone=UTC&tenantId=other',
    'timeZone=UTC&month=2026-12&month=2026-11',
  ])('rejects invalid query %s', async (query) => {
    expect((await GET(request(query))).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
    expect(readMonthly).not.toHaveBeenCalled();
  });

  it('denies missing authentication and tenant', async () => {
    auth.mockRejectedValueOnce(new Error('Unauthorized'));
    expect((await GET(request())).status).toBe(401);
    auth.mockResolvedValueOnce({ id: scope.userId, tenant: null });
    expect((await GET(request())).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
  });

  it('returns an error, never zero household spending, on repository failure', async () => {
    read.mockRejectedValue(new Error('database unavailable'));
    expect((await GET(request())).status).toBe(500);
  });
});
