import { beforeEach, describe, expect, it, vi } from 'vitest';
const transaction = vi.fn();
vi.mock('@/lib/db', () => ({ scopedTransaction: transaction }));
const { readPurchasePriceHistory } = await import('./purchasePriceHistoryRepository');
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const client = { query: vi.fn() };
beforeEach(() => {
  vi.clearAllMocks();
  transaction.mockImplementation(
    async (_scope: unknown, work: (c: typeof client) => Promise<unknown>) => work(client)
  );
});
describe('price history repository', () => {
  it('uses exact tenant-scoped physical records and stable bounded ordering', async () => {
    client.query.mockResolvedValue({ rows: [] });
    expect(await readPurchasePriceHistory(scope, '  Limón ')).toEqual({
      ingredient: 'limon',
      truncated: false,
      entries: [],
    });
    expect(transaction).toHaveBeenCalledWith(scope, expect.any(Function));
    const [sql, params] = client.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('m.tenant_id = $1 and m.normalized_name = $2');
    expect(sql).toContain("m.movement_type = 'purchase' and (m.source = 'shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')");
    expect(sql).toContain('order by m.created_at desc, m.id desc');
    expect(sql).not.toMatch(/\b(join|insert|update|delete)\b/i);
    expect(params).toEqual(['tenant-1', 'limon', 51]);
  });
  it('reports truncation without leaking the additional row', async () => {
    client.query.mockResolvedValue({
      rows: Array.from({ length: 51 }, (_, i) => ({
        id: String(i),
        created_at: new Date(1800000000000 - i).toISOString(),
        quantity: '1',
        unit: 'kg',
        notes: null,
      })),
    });
    const history = await readPurchasePriceHistory(scope, 'arroz');
    expect(history.truncated).toBe(true);
    expect(history.entries).toHaveLength(50);
  });
  it('rejects invalid names before querying', async () => {
    await expect(readPurchasePriceHistory(scope, '')).rejects.toThrow('Invalid history ingredient');
    expect(transaction).not.toHaveBeenCalled();
  });
});
