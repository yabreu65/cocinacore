import { describe, expect, it } from 'vitest';
import { getSmartMeasureFood, parseSmartMeasureCatalog, smartMeasureCatalog } from './catalog';

describe('SmartMeasure USDA reference catalog', () => {
  it('contains 500 distinct foods with traceable positive portions', () => {
    expect(smartMeasureCatalog.foods).toHaveLength(500);
    expect(new Set(smartMeasureCatalog.foods.map((food) => food.fdcId)).size).toBe(500);
    expect(smartMeasureCatalog.source.license).toBe('CC0-1.0');
    expect(smartMeasureCatalog.source.release).toBe('2018-04');
    expect(smartMeasureCatalog.foods.reduce((n, food) => n + food.portions.length, 0)).toBe(653);
    expect(parseSmartMeasureCatalog(smartMeasureCatalog)).toBe(smartMeasureCatalog);
  });

  it('preserves the original reference weights and preparation', () => {
    const olive = getSmartMeasureFood('171413');
    expect(olive?.portions).toEqual(expect.arrayContaining([
      expect.objectContaining({ unit: 'tablespoon', grams: '13.5', amount: '1' }),
    ]));
    const onion = getSmartMeasureFood('170000');
    expect(onion?.portions).toEqual(expect.arrayContaining([
      expect.objectContaining({ unit: 'cup', preparation: 'chopped', grams: '160' }),
      expect.objectContaining({ unit: 'cup', preparation: 'sliced', grams: '115' }),
    ]));
    expect(getSmartMeasureFood('171287')?.portions).toEqual(expect.arrayContaining([
      expect.objectContaining({ unit: 'item', size: 'large', grams: '50' }),
    ]));
  });

  it('keeps multiple source portions and never guesses a match by name', () => {
    const radish = getSmartMeasureFood('169276');
    expect(radish?.portions.filter((p) => p.unit === 'cup' && p.preparation === 'sliced'))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ amount: '1', grams: '116' }),
        expect.objectContaining({ amount: '0.5', grams: '58' }),
      ]));
    expect(getSmartMeasureFood('cebolla')).toBeUndefined();
  });

  it('rejects malformed weights, duplicate identifiers and incompatible sizes', () => {
    const sample = structuredClone(smartMeasureCatalog);
    const food = sample.foods[0];
    const portion = food.portions[0];
    const make = (changes: Record<string, unknown>) => ({
      ...sample, foods: [{ ...food, portions: [{ ...portion, ...changes }] }],
    });
    for (const grams of ['0', '-2', 'NaN', 'Infinity', '1e999', '']) {
      expect(() => parseSmartMeasureCatalog(make({ grams }))).toThrow();
    }
    expect(() => parseSmartMeasureCatalog(make({ unit: 'item', size: null }))).toThrow();
    expect(() => parseSmartMeasureCatalog(make({ unit: 'cup', size: 'large' }))).toThrow();
    expect(() => parseSmartMeasureCatalog({ ...sample, foods: [food, food] })).toThrow();
    expect(() => parseSmartMeasureCatalog(make({ unit: 'heaped' }))).toThrow();
  });
});
