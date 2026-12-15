import { describe, expect, it } from 'vitest';
import { validateReceipt } from './receipt-import';

const now = new Date('2026-12-15T16:00:00Z');
const base = {
  merchant: 'Supermercado de prueba',
  number: '0001-00000023',
  date: '2026-12-15',
  currency: 'ARS',
  total: '3500.00',
  imageHash: 'a'.repeat(64),
  timeZone: 'America/Argentina/Buenos_Aires',
  reviewed: true,
  lines: [
    { name: 'Arroz', quantity: '1', unit: 'kg', amount: '2000.00', food: true },
    { name: 'Tomates', quantity: '0,75', unit: 'kg', amount: '1000', food: true },
    { name: 'Jabón', quantity: null, unit: null, amount: '500', food: false },
  ],
};
describe('receipt confirmation', () => {
  it('reconciles the entire receipt but registers only verified food lines', () => {
    const r = validateReceipt(base, now);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.receipt.foodLines).toEqual([
        {
          name: 'Arroz',
          normalizedName: 'arroz',
          quantity: '1',
          unit: 'kg',
          price: { amount: '2000.00', currency: 'ARS' },
        },
        {
          name: 'Tomates',
          normalizedName: 'tomates',
          quantity: '0.75',
          unit: 'kg',
          price: { amount: '1000.00', currency: 'ARS' },
        },
      ]);
    }
  });
  it.each([
    { total: '3499.99' },
    { currency: null },
    { number: null },
    { date: '2026-12-16' },
    { date: '2026-02-30' },
    { reviewed: false },
    { timeZone: 'Bad/Zone' },
    { imageHash: 'not-a-hash' },
    { tenantId: 'spoofed' },
    { lines: [{ ...base.lines[0], quantity: null }] },
    { lines: [{ ...base.lines[0], quantity: '0.5', unit: 'unidad', amount: '3500' }] },
    { lines: [{ ...base.lines[0], quantity: '0', amount: '3500' }] },
    { lines: [{ ...base.lines[0], amount: '3500', food: false }] },
  ])('rejects unsafe or incomplete input: %j', (change) =>
    expect(validateReceipt({ ...base, ...change }, now).ok).toBe(false)
  );
  it('handles zero-priced food without inventing a price', () => {
    const result = validateReceipt(
      { ...base, total: '0.00', lines: [{ ...base.lines[0], amount: '0' }] },
      now
    );
    expect(result.ok).toBe(true);
  });
  it('rejects a receipt one day ahead in the configured family timezone', () => {
    expect(
      validateReceipt({ ...base, date: '2026-12-16' }, new Date('2026-12-16T01:00:00Z')).ok
    ).toBe(false);
  });
});
