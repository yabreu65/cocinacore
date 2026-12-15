import { describe, expect, it } from 'vitest';
import { compareBudget, currentBudgetPeriods } from './household-budget';

describe('household budget periods', () => {
  it('uses local Monday and the calendar month, independently', () => {
    const now = new Date('2026-12-15T13:00:00Z');
    expect(currentBudgetPeriods('America/Argentina/Buenos_Aires', now)).toEqual({
      timeZone: 'America/Argentina/Buenos_Aires',
      week: { start: '2026-12-14', end: '2026-12-21' },
      month: { start: '2026-12-01', end: '2027-01-01' },
    });
  });
  it('honors local month boundary and weeks that cross months', () => {
    const now = new Date('2027-01-01T01:00:00Z');
    expect(currentBudgetPeriods('America/Argentina/Buenos_Aires', now)).toMatchObject({
      week: { start: '2026-12-28', end: '2027-01-04' },
      month: { start: '2026-12-01', end: '2027-01-01' },
    });
    expect(currentBudgetPeriods('UTC', now)?.month.start).toBe('2027-01-01');
  });
  it('keeps calendar dates during DST and leap years', () => {
    expect(
      currentBudgetPeriods('America/New_York', new Date('2026-03-08T18:00:00Z'))?.week
    ).toEqual({ start: '2026-03-02', end: '2026-03-09' });
    expect(currentBudgetPeriods('UTC', new Date('2028-02-29T12:00:00Z'))?.month.end).toBe(
      '2028-03-01'
    );
  });
  it('rejects malformed zones and dates', () => {
    expect(currentBudgetPeriods('Invalid/Zone')).toBeNull();
    expect(currentBudgetPeriods('UTC', new Date('invalid'))).toBeNull();
  });
});
describe('budget comparison', () => {
  const spend = {
    total: 3,
    covered: 2,
    subtotals: [
      { currency: 'ARS' as const, amount: '125.35' },
      { currency: 'USD' as const, amount: '10.00' },
    ],
  };
  it('uses exact cents and discloses unknown and foreign currency purchases', () => {
    expect(compareBudget('200,10', 'ARS', spend)).toEqual({
      limit: '200.10',
      spent: '125.35',
      remaining: '74.75',
      exceeded: false,
      unknownCount: 1,
      otherCurrencies: [{ currency: 'USD', amount: '10.00' }],
    });
  });
  it('reports overspending without clamping or calling the balance savings', () => {
    expect(compareBudget('100', 'ARS', spend)).toMatchObject({
      remaining: '-25.35',
      exceeded: true,
    });
    expect(compareBudget('0', 'ARS', spend)).toMatchObject({
      remaining: '-125.35',
      exceeded: true,
    });
  });
  it('does not count spending in another currency as zero unknown purchases', () => {
    expect(compareBudget('200', 'EUR', spend)).toMatchObject({
      spent: '0.00',
      remaining: '200.00',
      unknownCount: 1,
      otherCurrencies: spend.subtotals,
    });
  });
  it('accepts zero and rejects blank, negative, fractional minor amounts and CLP fractional pesos', () => {
    expect(compareBudget('0', 'ARS', { total: 0, covered: 0, subtotals: [] })?.remaining).toBe(
      '0.00'
    );
    for (const invalid of ['', '-1', '1e3', '1.123', '100000000'])
      expect(compareBudget(invalid, 'ARS', spend)).toBeNull();
    expect(compareBudget('10.50', 'CLP', spend)).toBeNull();
  });
});
