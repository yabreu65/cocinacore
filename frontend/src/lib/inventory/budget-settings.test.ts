import { describe, expect, it } from 'vitest';
import { parseBudgetSettings } from './budget-settings';
const input = {
  weekly: '75000',
  monthly: '300000',
  currency: 'ARS',
  timeZone: 'America/Argentina/Buenos_Aires',
};
describe('persisted household budget settings', () => {
  it('normalizes decimals and retains independent optional limits', () => {
    expect(parseBudgetSettings(input)).toEqual({
      ...input,
      weekly: '75000.00',
      monthly: '300000.00',
    });
    expect(parseBudgetSettings({ ...input, weekly: null, monthly: '0' })).toEqual({
      ...input,
      weekly: null,
      monthly: '0.00',
    });
    expect(parseBudgetSettings({ ...input, weekly: null, monthly: null })).toMatchObject({
      weekly: null,
      monthly: null,
    });
  });
  it('requires a valid paired amount and date for the fourteen-day budget', () => {
    expect(parseBudgetSettings({ ...input, fortnight: '1000', fortnightStart: '2026-12-30' })).toMatchObject({ fortnight: '1000.00', fortnightStart: '2026-12-30' });
    expect(parseBudgetSettings({ ...input, fortnight: null, fortnightStart: null })).not.toBeNull();
    expect(parseBudgetSettings({ ...input, fortnight: '1000', fortnightStart: null })).toBeNull();
    expect(parseBudgetSettings({ ...input, fortnight: null, fortnightStart: '2026-12-30' })).toBeNull();
    expect(parseBudgetSettings({ ...input, fortnight: '1000', fortnightStart: '2026-02-30' })).toBeNull();
    expect(parseBudgetSettings({ ...input, currency: 'CLP', fortnight: '1.50', fortnightStart: '2026-12-30' })).toBeNull();
  });
  it.each([
    null,
    {},
    { ...input, weekly: -1 },
    { ...input, weekly: '-1' },
    { ...input, monthly: '100000000' },
    { ...input, monthly: '1.001' },
    { ...input, currency: 'XYZ' },
    { ...input, timeZone: 'Bad/Zone' },
    { ...input, tenantId: 'other' },
    { ...input, currency: 'CLP', weekly: '1.50' },
  ])('rejects invalid settings %j', (value) => {
    expect(parseBudgetSettings(value)).toBeNull();
  });
});
