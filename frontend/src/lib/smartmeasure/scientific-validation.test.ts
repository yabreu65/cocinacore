import { describe, expect, it } from 'vitest';
import { smartMeasureCatalog } from './catalog';
import {
  convertSmartMeasure,
  type KitchenProfile,
  type SmartMeasureConversionRequest,
} from './convert';

// Independent integer arithmetic, using the published decimal strings and nominal
// kitchen conventions. Comparing fractions avoids accepting rounded coincidences.
function decimal(text: string): [bigint, bigint] {
  const [whole, fraction = ''] = text.split('.');
  return [BigInt(whole + fraction), BigInt(10) ** BigInt(fraction.length)];
}

const volumes = {
  'us-kitchen': { cup: 240, tablespoon: 15, teaspoon: 5, ml: 1, l: 1000 },
  'metric-kitchen': { cup: 250, tablespoon: 15, teaspoon: 5, ml: 1, l: 1000 },
  'australian-kitchen': { cup: 250, tablespoon: 20, teaspoon: 5, ml: 1, l: 1000 },
} as const;
type Volume = keyof (typeof volumes)['us-kitchen'];
function isVolume(unit: string): unit is Volume {
  return Object.hasOwn(volumes['us-kitchen'], unit);
}

function expectBasis(result: ReturnType<typeof convertSmartMeasure>, n: bigint, d: bigint) {
  if (result.status !== 'ok') throw new Error('Expected a successful conversion');
  expect(BigInt(result.basis.numerator) * d).toBe(n * BigInt(result.basis.denominator));
}

describe('SmartMeasure scientific validation', () => {
  it('matches independent proportional calculations for every source portion and profile', () => {
    const profiles = Object.keys(volumes) as KitchenProfile[];
    for (const food of smartMeasureCatalog.foods)
      for (const p of food.portions) {
        const [amountN, amountD] = decimal(p.amount);
        const [gramsN, gramsD] = decimal(p.grams);
        const sourceFactor = BigInt(isVolume(p.unit) ? volumes['us-kitchen'][p.unit] : 1);
        const units: Array<typeof p.unit | Volume> = isVolume(p.unit)
          ? ['cup', 'tablespoon', 'teaspoon', 'ml', 'l']
          : [p.unit];
        for (const profile of profiles)
          for (const unit of units) {
            const factor = BigInt(isVolume(unit) ? volumes[profile][unit] : 1);
            const measure = {
              unit,
              ...(p.preparation ? { preparation: p.preparation } : {}),
              ...(p.size ? { size: p.size } : {}),
            };
            const reference = { foodId: food.fdcId, portionId: p.id };
            // 1.5 requested units * requested mL/unit / source mL * source grams.
            expectBasis(
              convertSmartMeasure({
                amount: '1.5',
                from: measure,
                to: { unit: 'g' },
                profile,
                reference,
              }),
              BigInt(3) * factor * amountD * gramsN,
              BigInt(2) * amountN * sourceFactor * gramsD
            );
            // 100 g expressed in the requested measure.
            expectBasis(
              convertSmartMeasure({
                amount: 100,
                from: { unit: 'g' },
                to: measure,
                profile,
                reference,
              }),
              BigInt(100) * amountN * sourceFactor * gramsD,
              amountD * gramsN * factor
            );
          }
      }
  }, 60000);

  it('rejects malformed JSON profiles and measures without guessing', () => {
    const base = { amount: 1, from: { unit: 'cup' }, to: { unit: 'ml' } } as const;
    for (const profile of [null, ['us-kitchen'], {}, '__proto__', 'constructor', 0]) {
      const request = { ...base, profile } as unknown as SmartMeasureConversionRequest;
      expect(convertSmartMeasure(request)).toEqual({ status: 'invalid', reason: 'profile' });
    }
    for (const from of [
      null,
      [],
      {},
      { unit: '__proto__' },
      { unit: 'item', size: 'unknown' },
      { unit: 'g', preparation: 'cooked' },
      { unit: 'ml', fill: 'heaped' },
    ]) {
      expect(
        convertSmartMeasure({ ...base, from } as unknown as SmartMeasureConversionRequest)
      ).toEqual({ status: 'invalid', reason: 'measure' });
    }
    for (const amount of ['9'.repeat(101), '1/0', '-1', '1e999', Infinity, NaN]) {
      expect(convertSmartMeasure({ ...base, amount, profile: 'us-kitchen' })).toEqual({
        status: 'invalid',
        reason: 'amount',
      });
    }
  });
});
