import { describe, expect, it } from 'vitest';
import { smartMeasureCatalog } from '@/lib/smartmeasure/catalog';
import { convertSmartMeasure } from '@/lib/smartmeasure/convert';
import { availableUnits, formatMeasureNumber, kitchenProfiles, portionLabel, referenceMeasure, searchFoods } from './presentation';

const food = smartMeasureCatalog.foods.find((entry) => entry.nameEs === 'Aceite de lino, prensado en frío')!;
const portion = food.portions.find((entry) => entry.unit === 'tablespoon')!;

describe('SmartMeasure presentation', () => {
  it('finds Spanish names with or without accents and accepts source terms', () => {
    expect(searchFoods(smartMeasureCatalog.foods, 'aceite lino')).toContain(food);
    expect(searchFoods(smartMeasureCatalog.foods, 'prensado en frio')).toContain(food);
    expect(searchFoods(smartMeasureCatalog.foods, food.sourceName)).toContain(food);
    expect(searchFoods(smartMeasureCatalog.foods, 'zzzz inexistente')).toEqual([]);
    expect(searchFoods(smartMeasureCatalog.foods, '')).toHaveLength(smartMeasureCatalog.foods.length);
  });

  it('offers compatible units and preserves preparation and size', () => {
    expect(availableUnits(portion)).toContain('tablespoon');
    expect(availableUnits(portion)).toContain('cup');
    const prepared = smartMeasureCatalog.foods.flatMap((entry) => entry.portions)
      .find((entry) => entry.preparation && entry.unit === 'cup')!;
    expect(referenceMeasure(prepared, 'tablespoon').preparation).toBe(prepared.preparation);
    const sized = smartMeasureCatalog.foods.flatMap((entry) => entry.portions)
      .find((entry) => entry.unit === 'item')!;
    expect(availableUnits(sized)).toEqual(['item']);
    expect(referenceMeasure(sized, 'item').size).toBe(sized.size);
    expect(portionLabel(portion)).toContain('1 cucharada');
    expect(portionLabel(portion)).toContain('13,6 g');
  });

  it('uses the same selected reference in both directions and changes with profile', () => {
    const measure = referenceMeasure(portion, 'tablespoon');
    const reference = { foodId: food.fdcId, portionId: portion.id };
    const forward = convertSmartMeasure({ amount: '1,5', from: measure, to: { unit: 'g' }, profile: 'us-kitchen', reference });
    expect(forward).toMatchObject({ status: 'ok', kind: 'estimated', value: 20.4, reference: { foodId: food.fdcId } });
    const reverse = convertSmartMeasure({ amount: '20,4', from: { unit: 'g' }, to: measure, profile: 'us-kitchen', reference });
    expect(reverse).toMatchObject({ status: 'ok', value: 1.5, unit: 'tablespoon' });
    expect(convertSmartMeasure({ amount: '1,5', from: measure, to: { unit: 'g' }, profile: 'australian-kitchen', reference }))
      .toMatchObject({ status: 'ok', value: 27.2 });
    expect(convertSmartMeasure({ amount: '1/0', from: measure, to: { unit: 'g' }, profile: 'us-kitchen', reference }).status)
      .toBe('invalid');
  });

  it('labels the nominal profiles and formats estimates in Spanish', () => {
    expect(kitchenProfiles.map((profile) => profile.id)).toEqual(['us-kitchen', 'metric-kitchen', 'australian-kitchen']);
    expect(kitchenProfiles[2].description).toContain('cucharada 20 ml');
    expect(formatMeasureNumber(20.4)).toBe('20,4');
  });
});
