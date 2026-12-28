import { describe, expect, it } from 'vitest';
import { estimateMeasureCost } from './budget-estimate';

describe('SmartMeasure budget estimate', () => {
  const grams = { numerator: '225', denominator: '2' };
  it('uses the exact gram basis and the price per kilogram', () => {
    expect(estimateMeasureCost(grams, '2400')).toBe(270);
    expect(estimateMeasureCost(grams, '2,4')).toBe(0.27);
  });
  it('rejects missing, negative, invalid or nonfinite input', () => {
    for (const price of ['', '-1', '0', 'Infinity', '1e5']) {
      expect(estimateMeasureCost(grams, price)).toBeNull();
    }
    expect(estimateMeasureCost({ numerator: '1', denominator: '0' }, '100')).toBeNull();
    expect(estimateMeasureCost({ numerator: '-1', denominator: '2' }, '100')).toBeNull();
  });
  it('allows zero grams without inventing a price', () => {
    expect(estimateMeasureCost({ numerator: '0', denominator: '1' }, '100')).toBe(0);
  });
});
