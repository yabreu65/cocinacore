import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getOpenAIApiKey, getOpenAIModel } from '@/lib/ai/openai-config';
import { extractReceipt } from './receipt-scan';
import { validateReceipt } from './receipt-import';
import { parsePurchasePrice } from './purchase-price';

describe.runIf(process.env.CC_RECEIPT_LIVE_TEST === '1')('opt-in synthetic receipt vision', () => {
  it('reads a synthetic receipt with physical units, net totals and non-food exclusion', async () => {
    expect(Boolean(getOpenAIApiKey())).toBe(true);
    const file = process.env.CC_RECEIPT_LIVE_IMAGE;
    if (!file) throw new Error('Synthetic receipt fixture required');
    const bytes = readFileSync(file);
    const started = Date.now();
    const draft = await extractReceipt(bytes, 'image/png');
    const validated = validateReceipt(
      {
        ...draft,
        imageHash: createHash('sha256').update(bytes).digest('hex'),
        timeZone: 'America/Argentina/Buenos_Aires',
        reviewed: true,
      },
      new Date('2026-12-15T18:00:00Z')
    );
    console.log(
      JSON.stringify({
        model: getOpenAIModel(),
        elapsedMs: Date.now() - started,
        draft,
        validated: validated.ok,
      })
    );
    expect(draft.number).toBe('0001-00000421');
    expect(draft.date).toBe('2026-12-15');
    expect(draft.currency).toBe('ARS');
    expect(parsePurchasePrice({ amount: draft.total, currency: draft.currency })?.amount).toBe(
      '7800.00'
    );
    expect(draft.lines).toHaveLength(5);
    expect(validated.ok).toBe(true);
    if (!validated.ok) throw new Error(validated.error);
    expect(
      validated.receipt.foodLines.map((line) => ({
        quantity: line.quantity,
        unit: line.unit,
        amount: line.price.amount,
      }))
    ).toEqual([
      { quantity: '1', unit: 'kg', amount: '2000.00' },
      { quantity: '0.75', unit: 'kg', amount: '1000.00' },
      { quantity: '6', unit: 'unidad', amount: '1800.00' },
      { quantity: '900', unit: 'ml', amount: '2500.00' },
    ]);
    expect(draft.lines.filter((line) => line.itemKind === 'food')).toHaveLength(4);
    expect(draft.lines.filter((line) => line.itemKind === 'household')).toHaveLength(1);
    expect(validated.receipt.householdLines.map((line) => ({
      quantity: line.quantity,
      unit: line.unit,
      amount: line.price.amount,
      itemKind: line.itemKind,
    }))).toEqual([{ quantity: '1', unit: 'unidad', amount: '500.00', itemKind: 'household' }]);
  }, 110000);
});
