import { describe, expect, it } from 'vitest';
import { currentFortnightPeriod } from './household-budget';

describe('budget periods of 14 days anchored to a chosen local date', () => {
  it('includes the starting date and the thirteenth day, then advances exactly 14 days', () => {
    expect(currentFortnightPeriod('UTC', '2026-12-17', new Date('2026-12-17T12:00:00Z')))
      .toEqual({ start: '2026-12-17', end: '2026-12-31' });
    expect(currentFortnightPeriod('UTC', '2026-12-17', new Date('2026-12-30T23:59:59Z')))
      .toEqual({ start: '2026-12-17', end: '2026-12-31' });
    expect(currentFortnightPeriod('UTC', '2026-12-17', new Date('2026-12-31T00:00:00Z')))
      .toEqual({ start: '2026-12-31', end: '2027-01-14' });
  });

  it('uses the family timezone and calendar days through daylight saving', () => {
    expect(currentFortnightPeriod('America/New_York', '2026-03-01', new Date('2026-03-15T03:30:00Z')))
      .toEqual({ start: '2026-03-01', end: '2026-03-15' });
    expect(currentFortnightPeriod('America/New_York', '2026-03-01', new Date('2026-03-15T04:30:00Z')))
      .toEqual({ start: '2026-03-15', end: '2026-03-29' });
  });

  it('handles leap day and rejects invalid dates, timezones, and dates before the anchor', () => {
    expect(currentFortnightPeriod('UTC', '2028-02-22', new Date('2028-02-29T12:00:00Z')))
      .toEqual({ start: '2028-02-22', end: '2028-03-07' });
    expect(currentFortnightPeriod('UTC', '2026-02-30', new Date('2026-03-02T12:00:00Z'))).toBeNull();
    expect(currentFortnightPeriod('Bad/Zone', '2026-03-01', new Date('2026-03-02T12:00:00Z'))).toBeNull();
    expect(currentFortnightPeriod('UTC', '2026-03-01', new Date('2026-02-28T12:00:00Z'))).toBeNull();
    expect(currentFortnightPeriod('UTC', '2026-03-01', new Date('invalid'))).toBeNull();
  });
});
