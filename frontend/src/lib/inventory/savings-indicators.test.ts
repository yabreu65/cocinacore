import { describe, expect, it } from 'vitest';
import { closedComparisonMonths, compareClosedSpending } from './savings-indicators';
import type { MonthlyPurchaseSpend } from './monthly-purchase-spend';
const month = (month: string, amount: string): MonthlyPurchaseSpend => ({
  month,
  timeZone: 'UTC',
  total: 1,
  covered: 1,
  subtotals: [{ currency: 'ARS', amount }],
});
describe('recorded spending trends', () => {
  it('compares two closed months in household time zone, including year rollover', () => {
    const now = new Date('2027-01-01T01:00:00Z');
    expect(closedComparisonMonths('UTC', now)).toMatchObject({
      latest: { month: '2026-12' },
      previous: { month: '2026-11' },
    });
    expect(closedComparisonMonths('America/Argentina/Buenos_Aires', now)).toMatchObject({
      latest: { month: '2026-11' },
      previous: { month: '2026-10' },
    });
    expect(closedComparisonMonths('Bad/Zone', now)).toBeNull();
  });
  it('calculates signed exact changes and percentage without assuming savings', () => {
    expect(
      compareClosedSpending(month('2026-11', '80.10'), month('2026-10', '100.00')).comparisons
    ).toEqual([
      {
        currency: 'ARS',
        current: '80.10',
        prior: '100.00',
        difference: '-19.90',
        percent: '-19.9',
      },
    ]);
    expect(
      compareClosedSpending(month('2026-11', '125.00'), month('2026-10', '100.00')).comparisons[0]
    ).toMatchObject({ difference: '25.00', percent: '25.0' });
  });
  it('does not claim a comparison if purchases or prices are missing', () => {
    const latest = month('2026-11', '80.00'),
      previous = month('2026-10', '100.00');
    expect(
      compareClosedSpending({ ...latest, total: 2 }, previous).comparisons[0].difference
    ).toBeNull();
    expect(
      compareClosedSpending({ ...latest, total: 0, covered: 0, subtotals: [] }, previous)
        .comparisons[0]
    ).toMatchObject({ current: null, difference: null });
  });
  it('keeps currencies separate and zero denominator explicit', () => {
    const result = compareClosedSpending(
      { ...month('2026-11', '100.00'), subtotals: [{ currency: 'USD', amount: '5.00' }] },
      month('2026-10', '100.00')
    );
    expect(result.comparisons.every((line) => line.difference === null)).toBe(true);
    expect(
      compareClosedSpending(month('2026-11', '1.00'), month('2026-10', '0.00')).comparisons[0]
    ).toMatchObject({ difference: '1.00', percent: null });
  });
});
