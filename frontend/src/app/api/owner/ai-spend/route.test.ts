import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  isPlatformOwner: vi.fn(),
  scopedTransaction: vi.fn(),
  getAiSpendConsole: vi.fn(),
  setAiSpendBudget: vi.fn(),
  setAiSpendHouseholdLimit: vi.fn(),
  removeAiSpendHouseholdLimit: vi.fn(),
  setAiSpendEnabled: vi.fn(),
  rollAiSpendPeriod: vi.fn(),
  sweepAbandonedAiSpendReservations: vi.fn(),
  logger: vi.fn(),
}));

vi.mock('@/lib/auth/server', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/db/repositories/platformOwnerRepository', () => ({ isPlatformOwner: mocks.isPlatformOwner }));
vi.mock('@/lib/db', () => ({
  scopedTransaction: mocks.scopedTransaction,
}));
vi.mock('@/lib/ai/spend-console', () => ({
  MICRO_USD_PER_DOLLAR: 1_000_000,
  getAiSpendConsole: mocks.getAiSpendConsole,
  setAiSpendBudget: mocks.setAiSpendBudget,
  setAiSpendHouseholdLimit: mocks.setAiSpendHouseholdLimit,
  removeAiSpendHouseholdLimit: mocks.removeAiSpendHouseholdLimit,
  setAiSpendEnabled: mocks.setAiSpendEnabled,
  rollAiSpendPeriod: mocks.rollAiSpendPeriod,
  sweepAbandonedAiSpendReservations: mocks.sweepAbandonedAiSpendReservations,
}));
vi.mock('@/lib/serverLogger', () => ({
  serverLogger: { info: mocks.logger, warn: mocks.logger, error: mocks.logger },
}));

import { GET, POST } from './route';

const owner = { id: 'owner-1', tenant: { tenantId: 'tenant-1', role: 'owner' } };
const consoleData = {
  periodMonth: '2026-12-01',
  enabled: true,
  monthlyBudgetMicroUsd: 5_000_000,
  defaultHouseholdLimitMicroUsd: null,
  settledMicroUsd: 0,
  reservedMicroUsd: 0,
  availableMicroUsd: 5_000_000,
  rejections: 0,
  households: [],
  history: [],
};
const postRequest = (body: unknown) =>
  new NextRequest('http://localhost/api/owner/ai-spend', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('platform-owner AI spend console', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue(owner);
    mocks.isPlatformOwner.mockResolvedValue(true);
    mocks.getAiSpendConsole.mockResolvedValue(consoleData);
    mocks.scopedTransaction.mockImplementation(async (_ctx: unknown, callback: (client: unknown) => Promise<unknown>) =>
      callback({})
    );
    mocks.setAiSpendEnabled.mockResolvedValue({ action: 'set_enabled', previous: null, next: null });
  });

  it('answers unauthenticated GET and POST with 401 and never touches the console', async () => {
    mocks.requireUser.mockRejectedValue(new Error('Unauthorized'));
    const getResponse = await GET(new NextRequest('http://localhost/api/owner/ai-spend'));
    expect(getResponse.status).toBe(401);
    const postResponse = await POST(postRequest({ action: 'set_enabled', enabled: false }));
    expect(postResponse.status).toBe(401);
    expect(mocks.getAiSpendConsole).not.toHaveBeenCalled();
    expect(mocks.scopedTransaction).not.toHaveBeenCalled();
  });

  it('denies non-owner family accounts with 403 before any console or mutation work', async () => {
    mocks.requireUser.mockResolvedValue({ id: 'member-1', tenant: { tenantId: 'tenant-1', role: 'member' } });
    mocks.isPlatformOwner.mockResolvedValue(false);
    const getResponse = await GET(new NextRequest('http://localhost/api/owner/ai-spend'));
    expect(getResponse.status).toBe(403);
    const postResponse = await POST(postRequest({ action: 'set_enabled', enabled: false }));
    expect(postResponse.status).toBe(403);
    expect(mocks.getAiSpendConsole).not.toHaveBeenCalled();
    expect(mocks.scopedTransaction).not.toHaveBeenCalled();
  });

  it('returns the console payload to platform owners with private no-store headers', async () => {
    const response = await GET(new NextRequest('http://localhost/api/owner/ai-spend'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual(consoleData);
    expect(mocks.getAiSpendConsole).toHaveBeenCalledOnce();
  });

  it('rejects malformed requests and invalid values with 400 without mutating anything', async () => {
    const invalidJson = await POST(
      new NextRequest('http://localhost/api/owner/ai-spend', { method: 'POST', body: 'not-json' })
    );
    expect(invalidJson.status).toBe(400);
    expect(mocks.scopedTransaction).not.toHaveBeenCalled();
    const unknownAction = await POST(postRequest({ action: 'delete_everything' }));
    expect(unknownAction.status).toBe(400);
    const invalidBudget = await POST(postRequest({ action: 'set_budget', monthlyBudgetUsd: -5 }));
    expect(invalidBudget.status).toBe(400);
    expect(mocks.setAiSpendBudget).not.toHaveBeenCalled();
    expect(mocks.setAiSpendEnabled).not.toHaveBeenCalled();
    expect(mocks.getAiSpendConsole).not.toHaveBeenCalled();
  });

  it('applies administrative mutations in one scoped transaction and returns the refreshed console', async () => {
    const response = await POST(postRequest({ action: 'set_enabled', enabled: false }));
    expect(response.status).toBe(200);
    expect(mocks.scopedTransaction).toHaveBeenCalledTimes(2);
    expect(mocks.scopedTransaction.mock.calls[0]?.[0]).toEqual({ tenantId: 'tenant-1', userId: 'owner-1' });
    expect(mocks.setAiSpendEnabled).toHaveBeenCalledWith({}, 'owner-1', false);
    expect(mocks.getAiSpendConsole).toHaveBeenCalledOnce();
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toEqual({ ok: true, ...consoleData });
  });

  it('runs the abandonment sweep attributed to the platform owner session', async () => {
    mocks.sweepAbandonedAiSpendReservations.mockResolvedValue(2);
    const response = await POST(postRequest({ action: 'sweep' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, swept: 2 });
    expect(mocks.sweepAbandonedAiSpendReservations).toHaveBeenCalledWith('owner-1');
  });
});
