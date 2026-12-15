import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractReceipt, readReceiptImage, receiptImageMime } from './receipt-scan';
import { generateOpenAIResponse } from '@/lib/ai/openai-generation';
import { RECEIPT_MAX_BYTES } from './receipt-import';

vi.mock('@/lib/ai/openai-generation', () => ({ generateOpenAIResponse: vi.fn() }));
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
const draft = {
  merchant: 'Prueba',
  number: null,
  date: null,
  currency: null,
  total: null,
  lines: [{ name: 'Arroz', quantity: null, unit: null, amount: null, food: true }],
};
describe('receipt scan boundary', () => {
  beforeEach(() => vi.resetAllMocks());
  it('recognizes supported image bytes and rejects disguised and oversized input', () => {
    expect(receiptImageMime(png)).toBe('image/png');
    expect(receiptImageMime(Buffer.from('not an image at all'))).toBeNull();
    expect(receiptImageMime(Buffer.alloc(RECEIPT_MAX_BYTES + 1))).toBeNull();
  });
  it('hashes the bounded image without storing it and rejects mismatched content type', async () => {
    const image = await readReceiptImage(
      new Request('http://localhost/scan', {
        method: 'POST',
        body: new Uint8Array(png),
        headers: { 'Content-Type': 'image/png' },
      })
    );
    expect(image.imageHash).toMatch(/^[a-f0-9]{64}$/);
    await expect(
      readReceiptImage(
        new Request('http://localhost/scan', {
          method: 'POST',
          body: new Uint8Array(png),
          headers: { 'Content-Type': 'image/jpeg' },
        })
      )
    ).rejects.toThrow();
  });
  it('passes image only to the provider, keeps unknown fields null and rejects invented format', async () => {
    vi.mocked(generateOpenAIResponse).mockResolvedValueOnce({
      text: JSON.stringify(draft),
      usage: null,
    });
    expect(await extractReceipt(png, 'image/png')).toEqual(draft);
    expect(vi.mocked(generateOpenAIResponse).mock.calls[0][0]).toMatchObject({
      imageDataUrl: 'data:image/png;base64,' + png.toString('base64'),
      max_output_tokens: 4000,
      format: { name: 'receipt_v1', strict: true },
    });
    vi.mocked(generateOpenAIResponse).mockResolvedValueOnce({
      text: JSON.stringify({ ...draft, lines: [] }),
      usage: null,
    });
    await expect(extractReceipt(png, 'image/png')).rejects.toThrow();
  });
});
