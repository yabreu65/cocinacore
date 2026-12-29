import { describe, expect, it } from 'vitest';
import { parsePlanningHorizon, periodHorizon, suggestedPlanningHorizon } from './planning-horizon';
import type { StructuredMealPlan } from './structured-plan';

const month: StructuredMealPlan = {
  period: 'month', dayCount: 30, days: [],
  schedule: { startDate: '2026-12-01', timeZone: 'UTC', confirmedAt: '2026-11-30T12:00:00Z' },
};

describe('planning horizons', () => {
  it('accepts only supported horizons', () => {
    for (const value of [7, 14, 30, '7', '14', '30']) expect(parsePlanningHorizon(value)).toBe(Number(value));
    for (const value of [null, '', '030', 0, 31, 7.5, {}, '14 days']) expect(parsePlanningHorizon(value)).toBeNull();
    expect(['week', 'fortnight', 'month'].map(period =>
      periodHorizon(period as 'week' | 'fortnight' | 'month'))).toEqual([7, 14, 30]);
  });
  it('selects only a horizon covered by the remaining calendar', () => {
    expect(suggestedPlanningHorizon(month, new Date('2026-12-01T12:00:00Z'))).toBe(30);
    expect(suggestedPlanningHorizon(month, new Date('2026-12-10T12:00:00Z'))).toBe(14);
    expect(suggestedPlanningHorizon(month, new Date('2026-12-18T12:00:00Z'))).toBe(7);
  });
});
