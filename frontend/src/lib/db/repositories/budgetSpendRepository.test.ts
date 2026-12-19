import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodePurchasePrice } from '@/lib/inventory/purchase-price';

const transaction = vi.fn();
vi.mock('@/lib/db', () => ({ scopedTransaction: transaction }));
const { readBudgetSpend } = await import('./budgetSpendRepository');
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const client = { query: vi.fn() };
const now = new Date('2026-12-15T13:00:00Z');
beforeEach(() => {
  vi.clearAllMocks();
  transaction.mockImplementation(
    async (_scope: unknown, work: (c: typeof client) => Promise<unknown>) => work(client)
  );
});
describe('budget spend repository', () => {
  it('reads both overlapping periods in a single authenticated snapshot', async () => {
    const notes = encodePurchasePrice({ amount: '100', currency: 'ARS' });
    client.query.mockResolvedValueOnce({ rows: [{ anchor: '2026-12-01' }] }).mockResolvedValueOnce({
      rows: [
        { notes, in_week: true, in_month: true, in_fortnight: true },
        { notes, in_week: false, in_month: true, in_fortnight: false },
        { notes: null, in_week: true, in_month: true, in_fortnight: true },
      ],
    });
    const result = await readBudgetSpend(scope, 'UTC', now);
    expect(result.weeklySpend).toEqual({
      total: 2,
      covered: 1,
      subtotals: [{ currency: 'ARS', amount: '100.00' }],
    });
    expect(result.monthlySpend).toEqual({
      total: 3,
      covered: 2,
      subtotals: [{ currency: 'ARS', amount: '200.00' }],
    });
    expect(transaction).toHaveBeenCalledWith(scope, expect.any(Function));
    expect(result.fortnight).toEqual({ start: '2026-12-15', end: '2026-12-29' });
    expect(result.fortnightSpend).toEqual({ total: 2, covered: 1, subtotals: [{ currency: 'ARS', amount: '100.00' }] });
    expect(client.query).toHaveBeenCalledTimes(2);
    const [sql, values] = client.query.mock.calls[1] as [string, unknown[]];
    expect(sql).toContain('m.tenant_id = $1');
    expect(sql).toContain("m.movement_type = 'purchase' and (m.source = 'shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')");
    expect(sql).toContain('at time zone $6');
    expect(sql).toContain('p.in_week or p.in_month');
    expect(values).toEqual([
      'tenant-1',
      '2026-12-14',
      '2026-12-21',
      '2026-12-01',
      '2027-01-01',
      'UTC',
      10001,
      '2026-12-15',
      '2026-12-29',
    ]);
  });
  it('counts only food purchases in the food budget spend', async () => {
    client.query.mockResolvedValueOnce({ rows: [{ anchor: '2026-12-01' }] }).mockResolvedValueOnce({
      rows: [],
    });
    await readBudgetSpend(scope, 'UTC', now);
    const [sql] = client.query.mock.calls[1] as [string, unknown[]];
    expect(sql).toMatch(/join public\.recipe_inventory_items i[\s\S]*?i\.item_kind = 'food'/);
  });
  it('does not truncate financial summaries', async () => {
    client.query.mockResolvedValueOnce({ rows: [{ anchor: null }] }).mockResolvedValueOnce({
      rows: Array.from({ length: 10001 }, () => ({ notes: null })),
    });
    await expect(readBudgetSpend(scope, 'UTC', now)).rejects.toThrow('Budget spend limit exceeded');
  });
  it('rejects invalid zone before opening the transaction', async () => {
    await expect(readBudgetSpend(scope, 'Invalid/Zone', now)).rejects.toThrow(
      'Invalid budget periods'
    );
    expect(transaction).not.toHaveBeenCalled();
  });
});
