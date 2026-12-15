import { beforeEach, describe, expect, it, vi } from 'vitest';
const transaction = vi.fn();
vi.mock('@/lib/db', () => ({ scopedTransaction: transaction }));
const { readMonthlyPurchaseSpend } = await import('./monthlyPurchaseSpendRepository');
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const client = { query: vi.fn() };
beforeEach(() => {
  vi.clearAllMocks();
  transaction.mockImplementation(
    async (_scope: unknown, work: (c: typeof client) => Promise<unknown>) => work(client)
  );
});
describe('monthly purchase repository', () => {
  it('reads only physical purchase movements under authenticated tenant scope and calendar boundaries', async () => {
    client.query.mockResolvedValue({ rows: [{ notes: null }] });
    expect(
      await readMonthlyPurchaseSpend(scope, '2026-12', 'America/Argentina/Buenos_Aires')
    ).toMatchObject({ month: '2026-12', total: 1, covered: 0 });
    expect(transaction).toHaveBeenCalledWith(scope, expect.any(Function));
    const [sql, values] = client.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('m.tenant_id = $1');
    expect(sql).toContain("m.movement_type = 'purchase' and (m.source = 'shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')");
    expect(sql).toContain('m.created_at >= ($2::date::timestamp at time zone $4)');
    expect(sql).toContain('m.created_at < ($3::date::timestamp at time zone $4)');
    expect(sql).not.toMatch(/\b(join|insert|update|delete)\b/i);
    expect(values).toEqual([
      'tenant-1',
      '2026-12-01',
      '2027-01-01',
      'America/Argentina/Buenos_Aires',
      10001,
    ]);
  });
  it('fails closed rather than showing truncated expenses', async () => {
    client.query.mockResolvedValue({
      rows: Array.from({ length: 10001 }, () => ({ notes: null })),
    });
    await expect(readMonthlyPurchaseSpend(scope, '2026-12', 'UTC')).rejects.toThrow(
      'Purchase summary limit exceeded'
    );
  });
  it('rejects invalid periods before accessing the database', async () => {
    await expect(readMonthlyPurchaseSpend(scope, '2026-13', 'UTC')).rejects.toThrow(
      'Invalid purchase month'
    );
    expect(transaction).not.toHaveBeenCalled();
  });
});
