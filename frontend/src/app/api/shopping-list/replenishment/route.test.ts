import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const auth = vi.fn(),
  read = vi.fn(),
  confirm = vi.fn();
vi.mock('@/lib/auth/server', () => ({ requireUser: auth }));
vi.mock('@/lib/db/repositories/replenishmentRepository', () => ({
  readReplenishment: read,
  confirmReplenishment: confirm,
}));
const { GET, POST } = await import('./route');
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const input = { key: 'arroz', quantity: '1.5', unit: 'kg' };
const request = (body?: unknown, query = 'timeZone=UTC') =>
  new NextRequest(
    'http://localhost/api/shopping-list/replenishment?' + query,
    body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }
  );
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id: scope.userId, tenant: { tenantId: scope.tenantId } });
  read.mockResolvedValue([]);
  confirm.mockResolvedValue({ id: 'item' });
});
describe('replenishment API', () => {
  it('reads only the session scope and private cache', async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(read).toHaveBeenCalledWith(scope, 'UTC');
  });
  it('requires explicit valid confirmation', async () => {
    expect((await POST(request(input))).status).toBe(201);
    expect(confirm).toHaveBeenCalledWith(scope, 'UTC', 'arroz', '1.5', 'kg');
  });
  it('rejects replay/stale selection', async () => {
    confirm.mockResolvedValue(null);
    expect((await POST(request(input))).status).toBe(409);
  });
  it('rejects scope overrides and invalid amounts', async () => {
    expect((await GET(request(undefined, 'timeZone=UTC&tenantId=other'))).status).toBe(400);
    expect((await POST(request({ ...input, quantity: '-1' }))).status).toBe(400);
    expect((await POST(request({ ...input, tenantId: 'other' }))).status).toBe(400);
    expect(confirm).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });
  it('denies missing authentication', async () => {
    auth.mockRejectedValue(new Error('Unauthorized'));
    expect((await GET(request())).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
  });
});
