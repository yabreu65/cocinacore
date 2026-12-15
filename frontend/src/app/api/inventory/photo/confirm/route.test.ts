import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { requireUser } from '@/lib/auth/server';
import { confirmFoodPhoto, FoodPhotoConflict } from '@/lib/db/repositories/foodPhotoRepository';
vi.mock('@/lib/auth/server', () => ({ requireUser: vi.fn() }));
vi.mock('@/lib/db/repositories/foodPhotoRepository', () => ({
  confirmFoodPhoto: vi.fn(),
  FoodPhotoConflict: class extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
}));
const user = { id: 'user', tenant: { tenantId: 'family' } } as Awaited<
  ReturnType<typeof requireUser>
>;
const valid = {
  imageHash: 'a'.repeat(64),
  reviewed: true,
  lines: [{ name: 'Arroz', quantity: '500', unit: 'g', separateLot: false }],
};
const req = (body: unknown) =>
  new NextRequest('http://localhost/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
describe('food photo confirm route', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireUser).mockResolvedValue(user);
    vi.mocked(confirmFoodPhoto).mockResolvedValue({ count: 1 });
  });
  it('requires authentication', async () => {
    vi.mocked(requireUser).mockRejectedValueOnce(new Error('Unauthorized'));
    expect((await POST(req(valid))).status).toBe(401);
    expect(confirmFoodPhoto).not.toHaveBeenCalled();
  });
  it('rejects unreviewed and spoofed scope', async () => {
    expect((await POST(req({ ...valid, reviewed: false }))).status).toBe(400);
    expect((await POST(req({ ...valid, tenantId: 'other' }))).status).toBe(400);
    expect(confirmFoodPhoto).not.toHaveBeenCalled();
  });
  it('uses authenticated scope and validated lines', async () => {
    expect((await POST(req(valid))).status).toBe(201);
    expect(vi.mocked(confirmFoodPhoto).mock.lastCall?.[0]).toEqual({
      tenantId: 'family',
      userId: 'user',
    });
  });
  it('rejects duplicate images', async () => {
    vi.mocked(confirmFoodPhoto).mockRejectedValueOnce(new FoodPhotoConflict('duplicate_photo'));
    expect((await POST(req(valid))).status).toBe(409);
  });
});
