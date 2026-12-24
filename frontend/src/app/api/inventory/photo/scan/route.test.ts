import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { requireUser } from '@/lib/auth/server';
import { checkRateLimit } from '@/lib/rate-limit';
import { getOpenAIApiKey } from '@/lib/ai/openai-config';
import { ReceiptScanError } from '@/lib/inventory/receipt-scan';
import { extractFoodPhoto } from '@/lib/inventory/food-photo-scan';

vi.mock('@/lib/auth/server', () => ({ requireUser: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn() }));
vi.mock('@/lib/ai/openai-config', () => ({ getOpenAIApiKey: vi.fn(), getOpenAIModel: vi.fn(() => 'gpt-6-luna') }));
vi.mock('@/lib/inventory/food-photo-scan', () => ({ extractFoodPhoto: vi.fn() }));
const user = { id: 'user', tenant: { tenantId: 'family' } } as Awaited<
  ReturnType<typeof requireUser>
>;
const request = () =>
  new NextRequest('http://localhost/api/inventory/photo/scan', {
    method: 'POST',
    headers: { 'content-type': 'image/png' },
    body: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]),
  });
const draft = {
  lines: [{ name: 'Arroz', quantity: null, unit: null, evidence: 'unknown' as const }],
};
describe('food photo scan route', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireUser).mockResolvedValue(user);
    vi.mocked(getOpenAIApiKey).mockReturnValue('test-only');
    vi.mocked(checkRateLimit).mockResolvedValue({
      success: true,
      limit: 5,
      remaining: 4,
      resetAt: 0,
      storage: 'redis',
    });
    vi.mocked(extractFoodPhoto).mockResolvedValue(draft);
  });
  it('requires authentication before accessing the provider', async () => {
    vi.mocked(requireUser).mockRejectedValueOnce(new Error('Unauthorized'));
    expect((await POST(request())).status).toBe(401);
    expect(extractFoodPhoto).not.toHaveBeenCalled();
  });
  it('fails closed when the shared rate limiter is unavailable', async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce({
      success: false,
      limit: 5,
      remaining: 0,
      resetAt: 0,
      storage: 'unavailable',
    });
    expect((await POST(request())).status).toBe(503);
    expect(extractFoodPhoto).not.toHaveBeenCalled();
  });
  it.each([
    ['invalid_document', 422],
    ['unreadable', 422],
    ['provider_unavailable', 503],
    ['provider_timeout', 504],
    ['invalid_response', 502],
  ] as const)('returns actionable %s error', async (code, status) => {
    vi.mocked(extractFoodPhoto).mockRejectedValueOnce(new ReceiptScanError(code));
    const response = await POST(request());
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  });
  it('returns only a read-only draft, with a non-cached image fingerprint', async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const body = (await response.json()) as { draft: unknown; imageHash: string };
    expect(body.draft).toEqual(draft);
    expect(body.imageHash).toMatch(/^[a-f0-9]{64}$/);
    expect(checkRateLimit).toHaveBeenCalledTimes(2);
    expect(extractFoodPhoto).toHaveBeenCalledOnce();
  });
});
