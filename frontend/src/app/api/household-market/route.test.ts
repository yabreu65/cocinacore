import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ user: vi.fn(), transaction: vi.fn(), lock: vi.fn(), inventory: vi.fn() }));
vi.mock('@/lib/auth/server', () => ({ requireUser: mocks.user }));
vi.mock('@/lib/db', () => ({ scopedTransaction: mocks.transaction }));
vi.mock('@/lib/db/inventory-source-lock', () => ({ lockInventorySourceTenant: mocks.lock }));
vi.mock('@/lib/db/repositories/inventoryRepository', () => ({ listInventoryItemsScoped: mocks.inventory }));
import { GET, POST } from './route';

const client = { query: vi.fn() };
const request = (body: unknown) => new Request('http://localhost/api/household-market', { method: 'POST', body: JSON.stringify(body) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: 'u1', tenant: { tenantId: 't1' } });
  mocks.transaction.mockImplementation(async (_scope: unknown, callback: (c: typeof client) => Promise<unknown>) => callback(client));
  mocks.inventory.mockResolvedValue([]);
  client.query.mockResolvedValue({ rows: [] });
});
describe('household market', () => {
  it('loads only the authenticated household products', async () => {
    mocks.inventory.mockResolvedValue([{ id: 'i', ingredient_name: 'Jabón', quantity: '1', unit: 'unidad', revision: '1:1' }]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [{ id: 'i', name: 'Jabón', quantity: '1', unit: 'unidad', revision: '1:1' }] });
    expect(mocks.inventory).toHaveBeenCalledWith({ tenantId: 't1', userId: 'u1' }, 'household');
  });
  it('adds only chosen catalog items in one scoped transaction and skips pending duplicates', async () => {
    client.query.mockResolvedValueOnce({ rows: [{ ingredient_name: 'Pasta dental' }] }).mockResolvedValue({ rows: [] });
    const result = await POST(request({ items: [{ id: 'toothpaste', quantity: 2 }, { id: 'bleach', quantity: 1 }] }));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ added: ['Lavandina (cloro)'], alreadyListed: ['Pasta dental'] });
    expect(mocks.transaction).toHaveBeenCalledWith({ tenantId: 't1', userId: 'u1' }, expect.any(Function));
    expect(client.query).toHaveBeenCalledTimes(2);
    expect(client.query).toHaveBeenLastCalledWith(expect.stringContaining("'household'"), ['t1', 'u1', 'Lavandina (cloro)', '1 unidad']);
  });
  it('allows a custom household article and avoids duplicates with catalog selections', async () => {
    const response = await POST(request({ items: [{ id: 'bleach', quantity: 1 }], custom: { name: '  lavandina (cloro)  ', quantity: 2 } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ added: ['Lavandina (cloro)'], alreadyListed: ['lavandina (cloro)'] });
    expect(client.query).toHaveBeenCalledTimes(2);
  });
  it('allows only a custom article when chosen', async () => {
    const response = await POST(request({ items: [], custom: { name: 'Guantes de limpieza', quantity: 2 } }));
    expect(response.status).toBe(200);
    expect(client.query).toHaveBeenLastCalledWith(expect.stringContaining("'household'"), ['t1', 'u1', 'Guantes de limpieza', '2 unidad']);
  });
  it.each([
    { items: [{ id: 'unknown', quantity: 1 }] },
    { items: [{ id: 'bleach', quantity: 0 }] },
    { items: [{ id: 'bleach', quantity: 1 }, { id: 'bleach', quantity: 2 }] },
    { items: [{ id: 'bleach', quantity: 1 }], tenantId: 'other' },
  ])('rejects invalid selections without writing', async (body) => {
    expect((await POST(request(body))).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('requires authentication', async () => {
    mocks.user.mockRejectedValue(new Error('Unauthorized'));
    expect((await GET()).status).toBe(401);
    expect((await POST(request({ items: [{ id: 'bleach', quantity: 1 }] }))).status).toBe(401);
  });
});
