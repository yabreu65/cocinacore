import { describe, expect, it } from 'vitest';
import { parsePurchaseMonth, summarizeRecordedPurchases } from './monthly-purchase-spend';
import { encodePurchasePrice } from './purchase-price';

describe('monthly registered purchases', () => {
  it('uses a calendar month with exclusive next-month boundary', () => {
    expect(parsePurchaseMonth('2026-12', 'America/Argentina/Buenos_Aires')).toEqual({
      month: '2026-12',
      start: '2026-12-01',
      end: '2027-01-01',
      timeZone: 'America/Argentina/Buenos_Aires',
    });
    expect(parsePurchaseMonth('2028-02', 'UTC')?.end).toBe('2028-03-01');
  });
  it.each(['2026-00', '2026-13', '2026-1', '2026-01-01', '1999-12', '2100-01', null])(
    'rejects invalid month %s',
    (month) => {
      expect(parsePurchaseMonth(month, 'UTC')).toBeNull();
    }
  );
  it.each(['GMT+3', 'Not/A_Zone', 'UTC; select 1', '', null])(
    'rejects invalid time zone %s',
    (zone) => {
      expect(parsePurchaseMonth('2026-12', zone)).toBeNull();
    }
  );
  it('counts each physical record once, with exact cents and separate currencies', () => {
    const notes = (amount: string, currency: 'ARS' | 'USD') =>
      encodePurchasePrice({ amount, currency });
    expect(
      summarizeRecordedPurchases([
        { notes: notes('100.10', 'ARS') },
        { notes: notes('100.10', 'ARS') },
        { notes: notes('0.20', 'ARS') },
        { notes: notes('1.50', 'USD') },
        { notes: null },
        { notes: 'unrecognized legacy note' },
      ])
    ).toEqual({
      total: 6,
      covered: 4,
      subtotals: [
        { currency: 'ARS', amount: '200.40' },
        { currency: 'USD', amount: '1.50' },
      ],
    });
  });
  it('distinguishes explicit zero from unknown and empty', () => {
    expect(
      summarizeRecordedPurchases([
        { notes: null },
        { notes: encodePurchasePrice({ amount: '0', currency: 'ARS' }) },
      ])
    ).toEqual({
      total: 2,
      covered: 1,
      subtotals: [{ currency: 'ARS', amount: '0.00' }],
    });
    expect(summarizeRecordedPurchases([])).toEqual({ total: 0, covered: 0, subtotals: [] });
  });
});
