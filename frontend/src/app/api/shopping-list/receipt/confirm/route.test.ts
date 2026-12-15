import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { requireUser } from '@/lib/auth/server';
import { confirmReceipt, DuplicateReceiptError } from '@/lib/db/repositories/receiptRepository';
vi.mock('@/lib/auth/server', () => ({ requireUser: vi.fn() }));
vi.mock('@/lib/db/repositories/receiptRepository', () => ({
  confirmReceipt: vi.fn(),
  DuplicateReceiptError: class extends Error {},
}));
const user = { id: 'user', tenant: { tenantId: 'family' } } as Awaited<
  ReturnType<typeof requireUser>
>;
const valid = {
  merchant: 'Prueba',
  number: '123',
  date: '2020-01-01',
  currency: 'ARS',
  total: '100',
  imageHash: 'a'.repeat(64),
  timeZone: 'UTC',
  reviewed: true,
  lines: [{ name: 'Arroz', quantity: '1', unit: 'kg', amount: '100', food: true }],
};
const req = (body: unknown) =>
  new NextRequest('http://localhost/confirm', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
describe('receipt confirm route', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireUser).mockResolvedValue(user);
    vi.mocked(confirmReceipt).mockResolvedValue({ count: 1 });
  });
  it('never accepts tenant or user identifiers from the body', async () => {
    expect((await POST(req({ ...valid, tenantId: 'other' }))).status).toBe(400);
    expect(confirmReceipt).not.toHaveBeenCalled();
  });
  it('does not write until review and totals pass', async () => {
    expect((await POST(req({ ...valid, reviewed: false }))).status).toBe(400);
    expect((await POST(req({ ...valid, total: '101' }))).status).toBe(400);
    expect(confirmReceipt).not.toHaveBeenCalled();
  });
  it('derives scope from authentication', async () => {
    const r = await POST(req(valid));
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ count: 1 });
    expect(confirmReceipt).toHaveBeenCalledWith(
      { tenantId: 'family', userId: 'user' },
      expect.objectContaining({
        merchant: 'Prueba',
        foodLines: [expect.objectContaining({ name: 'Arroz' })],
      })
    );
  });
  it('reports a duplicate as a conflict', async () => {
    vi.mocked(confirmReceipt).mockRejectedValueOnce(new DuplicateReceiptError('duplicate'));
    expect((await POST(req(valid))).status).toBe(409);
  });
});
