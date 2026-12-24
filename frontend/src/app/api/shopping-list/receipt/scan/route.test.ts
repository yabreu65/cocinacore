import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { requireUser } from '@/lib/auth/server';
import { checkRateLimit } from '@/lib/rate-limit';
import { getOpenAIApiKey } from '@/lib/ai/openai-config';
import { extractReceipt, ReceiptScanError } from '@/lib/inventory/receipt-scan';
import { isReceiptImported } from '@/lib/db/repositories/receiptRepository';

vi.mock('@/lib/auth/server', () => ({ requireUser: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn() }));
vi.mock('@/lib/ai/openai-config', () => ({ getOpenAIApiKey: vi.fn(), getOpenAIModel: vi.fn(() => 'gpt-6-luna') }));
vi.mock('@/lib/db/repositories/receiptRepository', () => ({ isReceiptImported: vi.fn() }));
vi.mock('@/lib/inventory/receipt-scan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/inventory/receipt-scan')>()),
  extractReceipt: vi.fn(),
}));
const user = { id: 'user', tenant: { tenantId: 'family' } } as Awaited<
  ReturnType<typeof requireUser>
>;
const request = () =>
  new NextRequest('http://localhost/api/shopping-list/receipt/scan', {
    method: 'POST',
    headers: { 'content-type': 'image/png' },
    body: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]),
  });
const draft = {
  merchant: 'Prueba',
  number: null,
  date: null,
  currency: null,
  total: null,
  lines: [
    { name: 'Arroz', quantity: null, unit: null, amount: null, itemKind: 'food' as const },
    {
      name: 'Lavandina',
      quantity: null,
      unit: null,
      amount: null,
      itemKind: 'household' as const,
    },
    {
      name: 'Producto dudoso',
      quantity: null,
      unit: null,
      amount: null,
      itemKind: null as null,
    },
  ],
};
describe('receipt scan route', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireUser).mockResolvedValue(user);
    vi.mocked(isReceiptImported).mockResolvedValue(false);
    vi.mocked(getOpenAIApiKey).mockReturnValue('test-only');
    vi.mocked(checkRateLimit).mockResolvedValue({
      success: true,
      limit: 5,
      remaining: 4,
      resetAt: 0,
      storage: 'redis',
    });
    vi.mocked(extractReceipt).mockResolvedValue(draft);
  });
  it('requires authentication before accessing the provider', async () => {
    vi.mocked(requireUser).mockRejectedValueOnce(new Error('Unauthorized'));
    expect((await POST(request())).status).toBe(401);
    expect(extractReceipt).not.toHaveBeenCalled();
  });
  it('does not scan previously registered images', async () => {
    vi.mocked(isReceiptImported).mockResolvedValueOnce(true);
    expect((await POST(request())).status).toBe(409);
    expect(extractReceipt).not.toHaveBeenCalled();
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
    expect(extractReceipt).not.toHaveBeenCalled();
  });
  it.each([
    ['invalid_document', 422],
    ['unreadable', 422],
    ['provider_unavailable', 503],
    ['provider_timeout', 504],
    ['invalid_response', 502],
  ] as const)('returns actionable %s error', async (code, status) => {
    vi.mocked(extractReceipt).mockRejectedValueOnce(new ReceiptScanError(code));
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
    expect(extractReceipt).toHaveBeenCalledOnce();
  });
});
