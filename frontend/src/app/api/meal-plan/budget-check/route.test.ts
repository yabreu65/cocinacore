import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const auth = vi.fn(),
  context = vi.fn(),
  source = vi.fn(),
  assess = vi.fn();
vi.mock('@/lib/auth/server', () => ({ requireUser: auth }));
vi.mock('@/lib/db/repositories/mealPlanBudgetRepository', () => ({
  readMealPlanBudgetContext: context,
}));
vi.mock('@/lib/db/repositories/shoppingProposalRepository', () => ({
  withShoppingProposalSource: source,
}));
vi.mock('@/lib/meal-planner/budget-planning', () => ({ assessPurchaseBudget: assess }));
const { GET } = await import('./route');
const id = '12345678-1234-4234-8234-123456789abc';
const scope = { tenantId: 'tenant-1', userId: 'user-1' };
const req = (query = `mealPlanId=${id}&horizon=7`) =>
  new NextRequest('http://localhost/api/meal-plan/budget-check?' + query);
const loaded = { status: 'loaded', proposal: { status: 'ready' }, inventoryItems: [] };
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id: scope.userId, tenant: { tenantId: scope.tenantId } });
  context.mockResolvedValue({ target: { amount: '100.00' }, history: [] });
  source.mockImplementation(
    async (
      _scope: unknown,
      _id: unknown,
      _horizon: unknown,
      callback: (client: unknown, value: unknown) => unknown
    ) => callback({}, loaded)
  );
  assess.mockReturnValue({ status: 'within' });
});
describe('budget check API', () => {
  it('uses the authenticated plan and inventory source, with private cache', async () => {
    const result = await GET(req());
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('private, no-store');
    expect(context).toHaveBeenCalledWith(scope);
    expect(source).toHaveBeenCalledWith(scope, id, 7, expect.any(Function));
    expect(assess).toHaveBeenCalledWith({ amount: '100.00' }, loaded.proposal, [], []);
  });
  it('evaluates the complete thirty-day horizon', async () => {
    expect((await GET(req(`mealPlanId=${id}&horizon=30`))).status).toBe(200);
    expect(source).toHaveBeenCalledWith(scope, id, 30, expect.any(Function));
  });
  it('rejects cross-tenant plans even when no budget is configured', async () => {
    context.mockResolvedValue(null);
    source.mockImplementationOnce(
      async (
        _scope: unknown,
        _id: unknown,
        _horizon: unknown,
        callback: (client: unknown, value: unknown) => unknown
      ) => callback({}, { status: 'not_found' })
    );
    expect((await GET(req())).status).toBe(404);
    expect(assess).not.toHaveBeenCalled();
  });
  it('returns not configured instead of an invented balance', async () => {
    context.mockResolvedValue(null);
    expect(await (await GET(req())).json()).toEqual({ status: 'not_configured' });
    expect(assess).not.toHaveBeenCalled();
  });
  it.each([
    '',
    'mealPlanId=bad&horizon=7',
    `mealPlanId=${id}&horizon=31`,
    `mealPlanId=${id}&horizon=7&tenantId=other`,
  ])('rejects invalid scope/query %s', async (query) => {
    expect((await GET(req(query))).status).toBe(400);
    expect(context).not.toHaveBeenCalled();
    expect(source).not.toHaveBeenCalled();
  });
  it('denies missing identity and fails closed on read failure', async () => {
    auth.mockRejectedValueOnce(new Error('Unauthorized'));
    expect((await GET(req())).status).toBe(401);
    context.mockRejectedValueOnce(new Error('db'));
    expect((await GET(req())).status).toBe(500);
  });
});
