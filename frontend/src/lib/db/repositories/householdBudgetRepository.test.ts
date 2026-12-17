import { beforeEach, describe, expect, it, vi } from 'vitest';
const transaction = vi.fn();
vi.mock('@/lib/db', () => ({ scopedTransaction: transaction }));
const { readHouseholdBudget, updateHouseholdBudget } = await import('./householdBudgetRepository');
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const client = { query: vi.fn() };
const settings = {
  weekly: '75000.00',
  monthly: '300000.00',
  currency: 'ARS' as const,
  timeZone: 'UTC',
};
const row = {
  budget_weekly: settings.weekly,
  budget_monthly: settings.monthly,
  budget_fortnight: null,
  budget_fortnight_start: null,
  budget_currency: settings.currency,
  budget_timezone: settings.timeZone,
};
beforeEach(() => {
  vi.clearAllMocks();
  transaction.mockImplementation(
    async (_scope: unknown, fn: (c: typeof client) => Promise<unknown>) => fn(client)
  );
});
describe('household budget repository', () => {
  it.each([
    ['owner', true],
    ['admin', true],
    ['member', false],
  ])('reads membership %s from storage', async (role, canManage) => {
    client.query.mockResolvedValue({ rows: [{ ...row, role }] });
    expect(await readHouseholdBudget(scope)).toEqual({ settings: { ...settings, fortnight: null, fortnightStart: null }, canManage });
    expect(transaction).toHaveBeenCalledWith(scope, expect.any(Function));
  });
  it('distinguishes unset and invalid persisted settings', async () => {
    client.query.mockResolvedValueOnce({
      rows: [
        {
          budget_weekly: null,
          budget_monthly: null,
          budget_fortnight: null,
          budget_fortnight_start: null,
          budget_currency: null,
          budget_timezone: null,
          role: 'owner',
        },
      ],
    });
    expect(await readHouseholdBudget(scope)).toEqual({ settings: null, canManage: true });
    client.query.mockResolvedValueOnce({
      rows: [{ ...row, budget_timezone: 'Bad/Zone', role: 'owner' }],
    });
    await expect(readHouseholdBudget(scope)).rejects.toThrow('Invalid persisted household budget');
  });
  it('preserves the new fields for an older client and checks membership in the write', async () => {
    client.query.mockResolvedValue({ rows: [row] });
    expect(await updateHouseholdBudget(scope, settings)).toEqual({ settings: { ...settings, fortnight: null, fortnightStart: null }, canManage: true });
    const [sql, values] = client.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain(
      'set budget_weekly=$3,budget_monthly=$4,budget_currency=$5,budget_timezone=$6'
    );
    expect(sql).toContain("m.role in ('owner','admin')");
    expect(sql).toContain('m.user_id=$2');
    expect(values).toEqual([
      scope.tenantId,
      scope.userId,
      settings.weekly,
      settings.monthly,
      settings.currency,
      settings.timeZone,
      false, null, null,
    ]);
  });
  it('persists the fortnight amount and anchor for an authorized member', async () => {
    client.query.mockResolvedValue({ rows: [{ ...row, budget_fortnight: '1000.00', budget_fortnight_start: '2026-12-01' }] });
    const input = { ...settings, fortnight: '1000', fortnightStart: '2026-12-01' };
    expect((await updateHouseholdBudget(scope, input))?.settings).toMatchObject({ fortnight: '1000.00', fortnightStart: '2026-12-01' });
    const values = client.query.mock.calls[0][1] as unknown[];
    expect(values.slice(-3)).toEqual([true, '1000.00', '2026-12-01']);
  });
  it('returns denial for absent membership and invalid write', async () => {
    client.query.mockResolvedValue({ rows: [] });
    expect(await readHouseholdBudget(scope)).toBeNull();
    expect(await updateHouseholdBudget(scope, settings)).toBeNull();
    await expect(updateHouseholdBudget(scope, { ...settings, weekly: '-1' })).rejects.toThrow(
      'Invalid household budget'
    );
  });
});
