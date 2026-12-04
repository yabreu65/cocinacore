import { describe, it, expect } from 'vitest';
import {
  parsePurchasePrice,
  encodePurchasePrice,
  decodePurchasePrice,
  purchasePriceDraft,
  summarizePurchasePrices,
} from './purchase-price';
describe('purchase amount paid', () => {
  it('validates a complete explicit monetary tuple, preserving zero and cents', () => {
    expect(parsePurchasePrice({ amount: '0006,5', currency: 'ARS' })).toEqual({
      amount: '6.50',
      currency: 'ARS',
    });
    expect(parsePurchasePrice({ amount: '0', currency: 'USD' })).toEqual({
      amount: '0.00',
      currency: 'USD',
    });
    for (const amount of ['-1', '1e3', '1.234', '100000000', '1,000.50', ''])
      expect(parsePurchasePrice({ amount, currency: 'USD' })).toBeNull();
    expect(parsePurchasePrice({ amount: '1', currency: 'BTC' })).toBeNull();
    expect(purchasePriceDraft({ amount: '', currency: '' })).toEqual({
      ok: true,
      price: undefined,
    });
    expect(purchasePriceDraft({ amount: '1', currency: '' }).ok).toBe(false);
  });
  it('uses a versioned receipt and treats unknown legacy data as unknown', () => {
    const price = { amount: '6500.00', currency: 'ARS' as const };
    expect(decodePurchasePrice(encodePurchasePrice(price))).toEqual(price);
    for (const notes of [
      null,
      'manual note',
      'shopping_purchase_v1:{"amount":"1","currency":"BTC"}',
      'shopping_purchase_v1:{',
    ])
      expect(decodePurchasePrice(notes)).toBeNull();
  });
  it('totals exact cents by currency, not guessed conversions', () => {
    expect(
      summarizePurchasePrices([
        { amount: '0.10', currency: 'USD' },
        { amount: '0.20', currency: 'USD' },
        { amount: '6500', currency: 'ARS' },
        null,
      ])
    ).toEqual({
      covered: 3,
      total: 4,
      subtotals: [
        { currency: 'USD', amount: '0.30' },
        { currency: 'ARS', amount: '6500.00' },
      ],
    });
  });
});
