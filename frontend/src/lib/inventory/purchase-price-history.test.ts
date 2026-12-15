import { describe, expect, it } from 'vitest';
import {
  buildPurchasePriceHistory,
  parseHistoryIngredient,
  type PurchaseHistoryRow,
} from './purchase-price-history';
import { encodePurchasePrice } from './purchase-price';
import type { InventoryCurrency } from './inventory-price';

function row(
  day: number,
  quantity: string,
  unit: string,
  amount: string | null,
  currency: InventoryCurrency = 'ARS'
): PurchaseHistoryRow {
  return {
    id: String(day),
    created_at: new Date(Date.UTC(2026, 11, day)).toISOString(),
    quantity,
    unit,
    notes: amount === null ? null : encodePurchasePrice({ amount, currency }),
  };
}

describe('historical purchase prices', () => {
  it('normalizes exact names without conflating distinct ingredients', () => {
    expect(parseHistoryIngredient('  ARROZ   Integral ')).toBe('arroz integral');
    expect(parseHistoryIngredient('Limón')).toBe('limon');
    expect(parseHistoryIngredient('arroz')).not.toBe(parseHistoryIngredient('arroz integral'));
    for (const invalid of ['', ' ', null, 123, 'x'.repeat(201), 'arroz\npollo'])
      expect(parseHistoryIngredient(invalid)).toBeNull();
  });
  it('accepts PostgreSQL timestamptz text and preserves the recorded instant', () => {
    const latest = { ...row(15, '1', 'kg', '3000'), created_at: '2026-12-15 10:30:00.123456-03' };
    const previous = { ...row(14, '1', 'kg', '2500'), created_at: '2026-12-14 13:00:00+00' };
    expect(buildPurchasePriceHistory([latest, previous])[0]).toMatchObject({
      purchasedAt: '2026-12-15T13:30:00.123Z',
      comparison: { previousAt: '2026-12-14T13:00:00.000Z', changePercent: '20.0' },
    });
    expect(() => buildPurchasePriceHistory([{ ...latest, created_at: 'invalid' }])).toThrow(
      'Invalid purchase timestamp'
    );
  });
  it('compares kg and grams using actual paid amount, not package total', () => {
    const result = buildPurchasePriceHistory([
      row(15, '500', 'g', '1500'),
      row(10, '2', 'kg', '5000'),
    ]);
    expect(result[0]).toMatchObject({
      paid: { amount: '1500.00', currency: 'ARS' },
      rate: { amount: '3000.00', basis: 'kg', currency: 'ARS' },
      comparison: { previousAmount: '2500.00', changePercent: '20.0' },
    });
    expect(result[1].comparison).toBeNull();
  });
  it('handles litres, cheaper purchases and per-unit amounts', () => {
    expect(
      buildPurchasePriceHistory([row(15, '750', 'ml', '900'), row(10, '1', 'l', '1500')])[0]
    ).toMatchObject({
      rate: { amount: '1200.00', basis: 'l' },
      comparison: { changePercent: '-20.0' },
    });
    expect(buildPurchasePriceHistory([row(15, '30', 'unidad', '6000')])[0].rate).toMatchObject({
      amount: '200.00',
      basis: 'unidad',
    });
  });
  it('does not compare currencies, mass to volume, simultaneous purchases or ambiguous packages', () => {
    const result = buildPurchasePriceHistory([
      row(15, '1', 'kg', '10', 'USD'),
      row(15, '1', 'kg', '9', 'USD'),
      row(14, '1', 'kg', '2000'),
      row(13, '1', 'l', '10', 'USD'),
      row(12, '1', 'paquete', '10', 'USD'),
      row(11, '1', 'kg', null, 'USD'),
    ]);
    expect(result.every((entry) => entry.comparison === null)).toBe(true);
    expect(result[4]).toMatchObject({ paid: { amount: '10.00' }, rate: null });
    expect(result[5]).toMatchObject({ paid: null, rate: null });
  });
  it('skips unknown prices when finding the previous comparable observation', () => {
    expect(
      buildPurchasePriceHistory([
        row(15, '1', 'kg', '3000'),
        row(14, '1', 'kg', null),
        row(12, '1', 'kg', '2500'),
      ])[0].comparison
    ).toMatchObject({ previousAt: '2026-12-12T00:00:00.000Z', changePercent: '20.0' });
  });
  it('keeps free purchases and zero denominators explicit', () => {
    expect(
      buildPurchasePriceHistory([row(15, '1', 'kg', '10'), row(14, '1', 'kg', '0')])[0].comparison
    ).toMatchObject({ previousAmount: '0.00', changePercent: null });
    expect(
      buildPurchasePriceHistory([row(15, '1', 'kg', '0'), row(14, '1', 'kg', '10')])[0].comparison
    ).toMatchObject({ changePercent: '-100.0' });
    expect(buildPurchasePriceHistory([row(15, '0', 'kg', '10')])[0].rate).toBeNull();
  });
  it('computes variation before rounding the displayed unit cost', () => {
    expect(
      buildPurchasePriceHistory([
        row(15, '3', 'unidad', '1.01', 'USD'),
        row(14, '3', 'unidad', '1.00', 'USD'),
      ])[0].comparison
    ).toMatchObject({ changePercent: '1.0' });
  });
});
