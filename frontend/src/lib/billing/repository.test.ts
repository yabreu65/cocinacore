import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/lib/auth/types';
const mocks = vi.hoisted(() => ({ scoped: vi.fn(), query: vi.fn() }));
vi.mock('@/lib/db', () => ({ scopedTransaction: mocks.scoped }));
import { decidePayment, submitPayment } from './repository';
const user: AuthUser = {
  id: 'user-1',
  email: 'test@example.invalid',
  fullName: null,
  tenant: { tenantId: 'tenant-1', role: 'owner', tenantType: 'home', onboardingCompleted: true },
  termsAcceptedAt: null,
  termsVersion: null,
  onboardingCompleted: true,
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.scoped.mockImplementation(
    async (_scope, callback: (c: { query: typeof mocks.query }) => Promise<unknown>) =>
      callback({ query: mocks.query })
  );
  mocks.query.mockResolvedValue({ rows: [] });
});
describe('manual billing transactions', () => {
  it('binds the authenticated household and current offer when submitting', async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ id: 'payment-1' }] });
    const result = await submitPayment(user, {
      country: 'AR',
      offerVersion: '2026-12-29T12:00:00Z',
      reference: 'REF123',
      mime: 'image/png',
      receipt: Buffer.from('receipt'),
    });
    expect(result).toBe('payment-1');
    expect(mocks.scoped).toHaveBeenCalledWith(
      { tenantId: 'tenant-1', userId: 'user-1' },
      expect.any(Function)
    );
    expect(mocks.query.mock.calls[0][1]).toEqual([
      'tenant-1',
      'user-1',
      'AR',
      'REF123',
      'image/png',
      Buffer.from('receipt'),
      '2026-12-29T12:00:00Z',
    ]);
    expect(mocks.query.mock.calls[0][0]).toContain('o.updated_at=$7::timestamptz');
  });
  it('extends only a pending approved payment in the same transaction', async () => {
    mocks.query.mockResolvedValueOnce({
      rows: [{ tenant_id: 'tenant-1', trial_until: '2027-01-01' }],
    });
    expect(await decidePayment(user, 'payment-1', 'approved', null)).toBe(true);
    expect(mocks.query).toHaveBeenCalledTimes(2);
    expect(mocks.query.mock.calls[0][0]).toContain("status='pending'");
    expect(mocks.query.mock.calls[1][1]).toEqual(['tenant-1', '2027-01-01']);
  });
  it('does not extend an already resolved payment or a rejected payment', async () => {
    expect(await decidePayment(user, 'payment-1', 'approved', null)).toBe(false);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    mocks.query.mockClear();
    mocks.query.mockResolvedValueOnce({ rows: [{ tenant_id: 'tenant-1', trial_until: null }] });
    expect(await decidePayment(user, 'payment-2', 'rejected', 'No ingresó')).toBe(true);
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });
});
