import { describe, expect, it } from 'vitest';
import { convertFilledSpoon, publishedSpoonFoods, publishedSpoonGrams, type FilledSpoonRequest } from './filled-spoons';

const base: FilledSpoonRequest = {
  amount: '1,5', spoon: 'tablespoon', fill: 'level', direction: 'spoons-to-grams',
  reference: { kind: 'published', foodId: 'flour' },
};

describe('filled spoon references', () => {
  it('uses the published ingredient, spoon and fill independently', () => {
    expect(publishedSpoonGrams('flour', 'tablespoon', 'level')).toBe('7');
    expect(publishedSpoonGrams('flour', 'tablespoon', 'heaped')).toBe('15');
    expect(publishedSpoonGrams('sugar', 'teaspoon', 'heaped')).toBe('6');
    for (const food of publishedSpoonFoods.filter((entry) => entry.id !== 'nescafe-gold')) {
      for (const spoon of ['teaspoon', 'tablespoon'] as const) {
        expect(publishedSpoonGrams(food.id, spoon, 'level')).toBeTruthy();
        expect(publishedSpoonGrams(food.id, spoon, 'heaped')).toBeTruthy();
        expect(publishedSpoonGrams(food.id, spoon, 'rounded')).toBeNull();
      }
    }
    expect(publishedSpoonGrams('nescafe-gold', 'teaspoon', 'rounded')).toBe('3');
    expect(publishedSpoonGrams('nescafe-gold', 'tablespoon', 'rounded')).toBeNull();
    expect(publishedSpoonGrams('unknown', 'tablespoon', 'level')).toBeNull();
  });

  it('converts fractions and reverses with the same reference', () => {
    expect(convertFilledSpoon(base)).toMatchObject({
      status: 'ok', value: 10.5, source: 'published', basis: { numerator: '21', denominator: '2' },
    });
    expect(convertFilledSpoon({ ...base, amount: '10,5', direction: 'grams-to-spoons' }))
      .toMatchObject({ status: 'ok', value: 1.5 });
    expect(convertFilledSpoon({ ...base, amount: '1 1/2', fill: 'heaped' }))
      .toMatchObject({ status: 'ok', value: 22.5 });
    expect(convertFilledSpoon({ ...base, amount: '0' })).toMatchObject({ status: 'ok', value: 0 });
  });

  it('requires a personal weight for rounded or unknown foods', () => {
    expect(convertFilledSpoon({ ...base, fill: 'rounded' })).toEqual({ status: 'unavailable' });
    expect(convertFilledSpoon({ ...base, reference: { kind: 'published', foodId: 'unknown' } }))
      .toEqual({ status: 'unavailable' });
    const personal = { kind: 'personal', gramsPerSpoon: '8,5' } as const;
    expect(convertFilledSpoon({ ...base, fill: 'rounded', reference: personal }))
      .toMatchObject({ status: 'ok', value: 12.75, source: 'personal' });
    expect(convertFilledSpoon({ ...base, amount: '12,75', direction: 'grams-to-spoons', fill: 'rounded', reference: personal }))
      .toMatchObject({ status: 'ok', value: 1.5 });
  });

  it('rejects invalid amounts and zero or invalid personal weights', () => {
    for (const amount of ['-1', '1/0', 'NaN', 'Infinity', '']) {
      expect(convertFilledSpoon({ ...base, amount })).toEqual({ status: 'invalid', reason: 'amount' });
    }
    for (const gramsPerSpoon of ['0', '-2', '1/0', '']) {
      expect(convertFilledSpoon({ ...base, reference: { kind: 'personal', gramsPerSpoon } }))
        .toEqual({ status: 'invalid', reason: 'reference' });
    }
    expect(convertFilledSpoon({ ...base, spoon: 'cup' as never })).toEqual({ status: 'invalid', reason: 'measure' });
  });
});
