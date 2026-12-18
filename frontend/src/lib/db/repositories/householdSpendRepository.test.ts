import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodePurchasePrice } from '@/lib/inventory/purchase-price';

const transaction = vi.fn();
vi.mock('@/lib/db', () => ({ scopedTransaction: transaction }));
const { readHouseholdSpend, readMonthlyHouseholdSpend } = await import(
  './householdSpendRepository'
);
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const client = { query: vi.fn() };
const now = new Date('2026-12-15T13:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  transaction.mockImplementation(
    async (_scope: unknown, work: (c: typeof client) => Promise<unknown>) => work(client)
  );
});

describe('household spend repository', () => {
  it('reads household periods in a single authenticated snapshot', async () => {
    const notes = encodePurchasePrice({ amount: '100', currency: 'ARS' });
    client.query.mockResolvedValueOnce({ rows: [{ anchor: '2026-12-01' }] }).mockResolvedValueOnce({
      rows: [
        { notes, in_week: true, in_month: true, in_fortnight: true, in_year: true },
        { notes, in_week: false, in_month: true, in_fortnight: false, in_year: true },
        { notes: null, in_week: false, in_month: false, in_fortnight: false, in_year: true },
      ],
    });
    const result = await readHouseholdSpend(scope, 'UTC', now);
    expect(result.weeklySpend).toEqual({
      total: 1,
      covered: 1,
      subtotals: [{ currency: 'ARS', amount: '100.00' }],
    });
    expect(result.monthlySpend).toEqual({
      total: 2,
      covered: 2,
      subtotals: [{ currency: 'ARS', amount: '200.00' }],
    });
    expect(result.yearlySpend).toEqual({
      total: 3,
      covered: 2,
      subtotals: [{ currency: 'ARS', amount: '200.00' }],
    });
    expect(result.year).toEqual({ start: '2026-01-01', end: '2027-01-01' });
    expect(result.fortnight).toEqual({ start: '2026-12-15', end: '2026-12-29' });
    expect(result.fortnightSpend).toEqual({
      total: 1,
      covered: 1,
      subtotals: [{ currency: 'ARS', amount: '100.00' }],
    });
    expect(transaction).toHaveBeenCalledWith(scope, expect.any(Function));
    expect(client.query).toHaveBeenCalledTimes(2);
    const [sql, values] = client.query.mock.calls[1] as [string, unknown[]];
    expect(sql).toContain('m.tenant_id = $1');
    expect(sql).toContain(
      "m.movement_type = 'purchase' and (m.source = 'shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')"
    );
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
      '2026-01-01',
      '2027-01-01',
    ]);
  });

  it('counts only household purchases and keeps classification without pantry existence filters', async () => {
    client.query
      .mockResolvedValueOnce({ rows: [{ anchor: null }] })
      .mockResolvedValueOnce({ rows: [] });
    await readHouseholdSpend(scope, 'UTC', now);
    const [sql] = client.query.mock.calls[1] as [string, unknown[]];
    expect(sql).toMatch(
      /join public\.recipe_inventory_items i[\s\S]*?i\.item_kind = 'household'/
    );
    expect(sql).not.toMatch(/i\.item_kind\s*=\s*'food'/);
    expect(sql).not.toMatch(/archived_at/i);
    expect(sql).not.toMatch(/quantity\s*>/i);
  });

  it('does not truncate financial summaries', async () => {
    client.query.mockResolvedValueOnce({ rows: [{ anchor: null }] }).mockResolvedValueOnce({
      rows: Array.from({ length: 10001 }, () => ({
        notes: null,
        in_week: false,
        in_month: false,
        in_fortnight: false,
        in_year: false,
      })),
    });
    await expect(readHouseholdSpend(scope, 'UTC', now)).rejects.toThrow(
      'Household spend limit exceeded'
    );
  });

  it('rejects invalid zone before opening the transaction', async () => {
    await expect(readHouseholdSpend(scope, 'Invalid/Zone', now)).rejects.toThrow(
      'Invalid household spend periods'
    );
    expect(transaction).not.toHaveBeenCalled();
  });
});

describe('monthly household spend repository', () => {
  it('reads only household purchase movements for the requested calendar month', async () => {
    client.query.mockResolvedValue({ rows: [{ notes: null }] });
    expect(
      await readMonthlyHouseholdSpend(scope, '2026-12', 'America/Argentina/Buenos_Aires')
    ).toMatchObject({ month: '2026-12', total: 1, covered: 0 });
    const [sql, values] = client.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(
      /join public\.recipe_inventory_items i[\s\S]*?i\.item_kind = 'household'/
    );
    expect(sql).not.toMatch(/i\.item_kind\s*=\s*'food'/);
    expect(sql).not.toMatch(/archived_at/i);
    expect(sql).toContain('m.created_at >= ($2::date::timestamp at time zone $4)');
    expect(sql).toContain('m.created_at < ($3::date::timestamp at time zone $4)');
    expect(values).toEqual([
      'tenant-1',
      '2026-12-01',
      '2027-01-01',
      'America/Argentina/Buenos_Aires',
      10001,
    ]);
  });

  it('fails closed rather than showing truncated household expenses', async () => {
    client.query.mockResolvedValue({
      rows: Array.from({ length: 10001 }, () => ({ notes: null })),
    });
    await expect(readMonthlyHouseholdSpend(scope, '2026-12', 'UTC')).rejects.toThrow(
      'Household purchase summary limit exceeded'
    );
  });

  it('rejects invalid periods before accessing the database', async () => {
    await expect(readMonthlyHouseholdSpend(scope, '2026-13', 'UTC')).rejects.toThrow(
      'Invalid household purchase month'
    );
    expect(transaction).not.toHaveBeenCalled();
  });
});
