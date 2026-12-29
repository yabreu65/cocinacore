import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: vi.fn(), scoped: vi.fn(), query: vi.fn() }));
vi.mock('@/lib/auth/server', () => ({ getCurrentUser: mocks.user }));
vi.mock('@/lib/db', () => ({ scopedTransaction: mocks.scoped }));
const { default: Page } = await import('./page');

describe('billing authenticated tenant scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user.mockResolvedValue({
      id: 'user-1',
      tenant: { tenantId: 'tenant-1', role: 'owner', tenantType: 'home' },
    });
    mocks.query.mockResolvedValue({ rows: [] });
    mocks.scoped.mockImplementation(
      async (
        _scope: unknown,
        callback: (client: { query: typeof mocks.query }) => Promise<unknown>
      ) => callback({ query: mocks.query })
    );
  });

  it('runs the tenant-filtered reads through the authenticated scoped client', async () => {
    await Page();
    expect(mocks.scoped).toHaveBeenCalledOnce();
    expect(mocks.scoped).toHaveBeenCalledWith(
      { tenantId: 'tenant-1', userId: 'user-1' },
      expect.any(Function)
    );
    expect(mocks.query).toHaveBeenCalledTimes(4);
    const calls = mocks.query.mock.calls as unknown as [string, unknown[]][];
    expect(calls[0][0]).toMatch(/public\.tenants where id\s*=\s*\$1/);
    expect(calls[0][1]).toEqual(['tenant-1']);
    for (const index of [1, 3]) {
      expect(calls[index][0]).toMatch(/tenant_id\s*=\s*\$1/);
      expect(calls[index][1]).toEqual(['tenant-1']);
    }
    expect(calls[2][0]).toMatch(/billing_offers where plan\s*=\s*\$1/);
    expect(calls[2][1]).toEqual(['home']);
    expect(
      calls.every(([sql]) => !sql.includes('password_hash') && !sql.includes('receipt_type'))
    ).toBe(true);
  });

  it('does not read data without an authenticated tenant', async () => {
    mocks.user.mockResolvedValueOnce(null);
    await Page();
    expect(mocks.scoped).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });
});
