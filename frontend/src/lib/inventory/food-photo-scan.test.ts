import { describe, expect, it, vi } from 'vitest';
import { generateOpenAIResponse } from '@/lib/ai/openai-generation';
import { extractFoodPhoto } from './food-photo-scan';
import { ReceiptScanError } from './receipt-scan';
vi.mock('@/lib/ai/openai-generation', async (original) => ({
  ...(await original<typeof import('@/lib/ai/openai-generation')>()),
  generateOpenAIResponse: vi.fn(),
}));
const bytes = Buffer.from([1, 2, 3]);
const lines = [
  { name: 'Huevos', quantity: '6', unit: 'unidad', evidence: 'count' },
  { name: 'Carne', quantity: '2', unit: 'kg', evidence: 'unknown' },
  { name: 'Arroz', quantity: '500', unit: 'g', evidence: 'count' },
  { name: 'Leche', quantity: '1', unit: 'l', evidence: 'label' },
];
describe('food photo extraction', () => {
  it('preserves only supported visible counts and labeled amounts', async () => {
    vi.mocked(generateOpenAIResponse).mockResolvedValueOnce({
      text: JSON.stringify({ status: 'foods', draft: { lines } }),
      usage: null,
    });
    expect(await extractFoodPhoto(bytes, 'image/png')).toEqual({
      lines: [
        lines[0],
        { ...lines[1], quantity: null, unit: null },
        { ...lines[2], quantity: null, unit: null, evidence: 'unknown' },
        lines[3],
      ],
    });
    expect(vi.mocked(generateOpenAIResponse).mock.lastCall?.[0]).toMatchObject({
      imageDataUrl: 'data:image/png;base64,AQID',
      format: { name: 'food_photo_v1', strict: true },
    });
  });
  it.each([
    ['no_food', 'invalid_document'],
    ['unreadable', 'unreadable'],
  ] as const)('handles %s without a fabricated list', async (status, code) => {
    vi.mocked(generateOpenAIResponse).mockResolvedValueOnce({
      text: JSON.stringify({ status, draft: null }),
      usage: null,
    });
    await expect(extractFoodPhoto(bytes, 'image/png')).rejects.toEqual(new ReceiptScanError(code));
  });
  it('rejects malformed data', async () => {
    vi.mocked(generateOpenAIResponse).mockResolvedValueOnce({ text: '{}', usage: null });
    await expect(extractFoodPhoto(bytes, 'image/png')).rejects.toEqual(
      new ReceiptScanError('invalid_response')
    );
  });
});
