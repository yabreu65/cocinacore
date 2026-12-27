import { describe, expect, it } from 'vitest';
import { getSmartMeasureFood, smartMeasureCatalog, type SmartMeasurePortion } from './catalog';
import { convertSmartMeasure, type SmartMeasureConversionRequest } from './convert';

function reference(foodId: string, match: (p: SmartMeasurePortion) => boolean) {
  const portion = getSmartMeasureFood(foodId)?.portions.find(match);
  if (!portion) throw new Error('Missing USDA test fixture');
  return { foodId, portionId: portion.id };
}

const olive = reference('171413', (p) => p.unit === 'tablespoon');
const onion = reference('170000', (p) => p.unit === 'cup' && p.preparation === 'chopped');
const egg = reference('171287', (p) => p.unit === 'item' && p.size === 'large');

describe('SmartMeasure conversion', () => {
  it('converts mass and volume exactly, retaining rational precision', () => {
    expect(convertSmartMeasure({ amount: '1 1/2', from: { unit: 'kg' }, to: { unit: 'g' } }))
      .toMatchObject({ status: 'ok', kind: 'exact', value: 1500, basis: { numerator: '1500', denominator: '1' } });
    expect(convertSmartMeasure({ amount: '1/3', from: { unit: 'l' }, to: { unit: 'ml' } }))
      .toMatchObject({ status: 'ok', kind: 'exact', basis: { numerator: '1000', denominator: '3' } });
    expect(convertSmartMeasure({ amount: '0,125', from: { unit: 'kg' }, to: { unit: 'g' } }))
      .toMatchObject({ status: 'ok', value: 125 });
    expect(convertSmartMeasure({ amount: 0, from: { unit: 'l' }, to: { unit: 'ml' } }))
      .toMatchObject({ status: 'ok', value: 0, basis: { numerator: '0', denominator: '1' } });
  });

  it('uses explicit kitchen profiles for household measures', () => {
    const request = { amount: 1, from: { unit: 'tablespoon' }, to: { unit: 'teaspoon' } } as const;
    expect(convertSmartMeasure({ ...request, profile: 'us-kitchen' })).toMatchObject({ status: 'ok', value: 3 });
    expect(convertSmartMeasure({ ...request, profile: 'australian-kitchen' })).toMatchObject({ status: 'ok', value: 4 });
    expect(convertSmartMeasure({ amount: 1, from: { unit: 'cup' }, to: { unit: 'tablespoon' }, profile: 'metric-kitchen' }))
      .toMatchObject({ status: 'ok', basis: { numerator: '50', denominator: '3' } });
    expect(convertSmartMeasure(request)).toEqual({ status: 'unavailable', reason: 'profile-required' });
  });

  it('estimates weight from the selected USDA portion and reverses it', () => {
    const forward = convertSmartMeasure({
      amount: '1 1/2', from: { unit: 'tablespoon' }, to: { unit: 'g' }, profile: 'us-kitchen', reference: olive,
    });
    expect(forward).toMatchObject({
      status: 'ok', kind: 'estimated', value: 20.25, basis: { numerator: '81', denominator: '4' },
      reference: { foodId: '171413', portionId: olive.portionId, release: '2018-04' },
    });
    expect(convertSmartMeasure({
      amount: '20.25', from: { unit: 'g' }, to: { unit: 'tablespoon' }, profile: 'us-kitchen', reference: olive,
    })).toMatchObject({ status: 'ok', kind: 'estimated', value: 1.5 });
    expect(convertSmartMeasure({
      amount: '1.5', from: { unit: 'tablespoon' }, to: { unit: 'g' }, profile: 'australian-kitchen', reference: olive,
    })).toMatchObject({ status: 'ok', kind: 'estimated', value: 27 });
  });

  it('converts only the selected preparation and named size', () => {
    expect(convertSmartMeasure({
      amount: 0.5, from: { unit: 'cup', preparation: 'chopped' }, to: { unit: 'g' },
      profile: 'us-kitchen', reference: onion,
    })).toMatchObject({ status: 'ok', kind: 'estimated', value: 80 });
    expect(convertSmartMeasure({
      amount: 1, from: { unit: 'item', size: 'large' }, to: { unit: 'g' }, reference: egg,
    })).toMatchObject({ status: 'ok', kind: 'estimated', value: 50 });
    expect(convertSmartMeasure({
      amount: 100, from: { unit: 'g' }, to: { unit: 'item', size: 'large' }, reference: egg,
    })).toMatchObject({ status: 'ok', kind: 'estimated', value: 2 });
    expect(convertSmartMeasure({
      amount: 1, from: { unit: 'cup', preparation: 'sliced' }, to: { unit: 'g' },
      profile: 'us-kitchen', reference: onion,
    })).toEqual({ status: 'unavailable', reason: 'reference-mismatch' });
    expect(convertSmartMeasure({
      amount: 1, from: { unit: 'item', size: 'small' }, to: { unit: 'g' }, reference: egg,
    })).toEqual({ status: 'unavailable', reason: 'reference-mismatch' });
  });

  it('uses volume ratios with the source convention even when the input profile differs', () => {
    expect(convertSmartMeasure({
      amount: 120, from: { unit: 'ml', preparation: 'chopped' }, to: { unit: 'g' }, reference: onion,
    })).toMatchObject({ status: 'ok', kind: 'estimated', value: 80 });
    expect(convertSmartMeasure({
      amount: 80, from: { unit: 'g' }, to: { unit: 'cup', preparation: 'chopped' },
      profile: 'metric-kitchen', reference: onion,
    })).toMatchObject({ status: 'ok', kind: 'estimated', value: 0.48 });
  });

  it('never invents a density, size, preparation or spoon fill', () => {
    expect(convertSmartMeasure({ amount: 1, from: { unit: 'ml' }, to: { unit: 'g' } }))
      .toEqual({ status: 'unavailable', reason: 'reference-required' });
    expect(convertSmartMeasure({
      amount: 1, from: { unit: 'tablespoon' }, to: { unit: 'g' }, profile: 'us-kitchen',
      reference: { foodId: '169640', portionId: olive.portionId },
    })).toEqual({ status: 'unavailable', reason: 'reference-not-found' });
    expect(convertSmartMeasure({
      amount: 1, from: { unit: 'tablespoon', fill: 'heaped' }, to: { unit: 'g' },
      profile: 'us-kitchen', reference: olive,
    })).toEqual({ status: 'unavailable', reason: 'unsupported-fill' });
    expect(convertSmartMeasure({ amount: 1, from: { unit: 'piece' }, to: { unit: 'slice' } }))
      .toEqual({ status: 'unavailable', reason: 'unsupported-measure' });
    expect(convertSmartMeasure({
      amount: 1, from: { unit: 'cup', preparation: 'chopped' }, to: { unit: 'ml', preparation: 'sliced' }, profile: 'us-kitchen',
    })).toEqual({ status: 'unavailable', reason: 'incompatible-preparation' });
  });

  it('round-trips every published portion without changing its reference', () => {
    for (const food of smartMeasureCatalog.foods) {
      for (const portion of food.portions) {
        const measure = {
          unit: portion.unit,
          preparation: portion.preparation ?? undefined,
          size: portion.size ?? undefined,
        };
        const ref = { foodId: food.fdcId, portionId: portion.id };
        const grams = convertSmartMeasure({
          amount: portion.amount, from: measure, to: { unit: 'g' }, profile: 'us-kitchen', reference: ref,
        });
        expect(grams).toMatchObject({ status: 'ok', kind: 'estimated', value: Number(portion.grams) });
        const original = convertSmartMeasure({
          amount: portion.grams, from: { unit: 'g' }, to: measure, profile: 'us-kitchen', reference: ref,
        });
        expect(original).toMatchObject({ status: 'ok', kind: 'estimated', value: Number(portion.amount) });
      }
    }
  });

  it('rejects invalid input without throwing or returning a guessed result', () => {
    const request = { from: { unit: 'g' }, to: { unit: 'kg' } } as const;
    for (const amount of [-1, NaN, Infinity, '1/0', 'al gusto', '', '1e999']) {
      expect(convertSmartMeasure({ ...request, amount })).toEqual({ status: 'invalid', reason: 'amount' });
    }
    expect(convertSmartMeasure({ ...request, amount: 1, from: { unit: 'item' } }))
      .toEqual({ status: 'invalid', reason: 'measure' });
    expect(convertSmartMeasure({ ...request, amount: 1, profile: 'unknown' } as unknown as SmartMeasureConversionRequest))
      .toEqual({ status: 'invalid', reason: 'profile' });
  });
});
