import { describe, expect, it } from 'vitest';
import { getSmartMeasureFood } from '@/lib/smartmeasure/catalog';
import { massToKitchenMeasures, recipeDisplayQuantityLabel, recipeMeasureQuantityLabel, suggestedFoodId, volumeReferenceChoices } from './recipe-measure-suggestions';

describe('recipe measure suggestions', () => {
  it('uses the correct culinary unit label after scaling', () => {
    expect(recipeMeasureQuantityLabel({ name: 'Aceite', quantity: '4', unit: 'cucharada' })).toBe('4 cucharadas');
    expect(recipeMeasureQuantityLabel({ name: 'Aceite', quantity: '1/2', unit: 'cucharadas' })).toBe('1/2 cucharada');
    expect(recipeMeasureQuantityLabel({ name: 'Vinagre', quantity: '60', unit: 'ml' })).toBe('60 ml');
    expect(recipeMeasureQuantityLabel({ name: 'Sal', quantity: 'al gusto' })).toBeNull();
  });
  it('suggests exact names and leaves ambiguous names for the user', () => {
    expect(suggestedFoodId('Miel')).toBe('169640');
    expect(suggestedFoodId('  MIEL  ')).toBe('169640');
    expect(suggestedFoodId('Harina de trigo')).toBe('');
    expect(suggestedFoodId('producto inexistente')).toBe('');
  });

  it('groups equivalent volume references by preparation', () => {
    const food = getSmartMeasureFood('171413');
    const choices = volumeReferenceChoices(food);
    expect(choices).toHaveLength(1);
    expect(choices[0].unit).toBe('cup');
    expect(volumeReferenceChoices(undefined)).toEqual([]);
  });

  it('converts scaled mass to household measures using the selected reference', () => {
    const food = getSmartMeasureFood('168936')!;
    const portion = volumeReferenceChoices(food)[0];
    expect(massToKitchenMeasures({ amount: '187.5', unit: 'g' }, food, portion, 'us-kitchen'))
      .toEqual({ primary: '1½ tazas', alternative: '24 cucharadas' });
    expect(massToKitchenMeasures({ amount: '0.125', unit: 'kg' }, food, portion, 'us-kitchen')?.primary)
      .toBe('1 taza');
  });
});

describe('scaled ingredient labels', () => {
  it('shows readable amounts without changing the exact calculation', () => {
    expect(recipeDisplayQuantityLabel({ name: 'pan', quantity: '100/3', unit: 'g' })).toBe('≈ 33,33 g');
    expect(recipeDisplayQuantityLabel({ name: 'aceite', quantity: '4/3', unit: 'cucharadas' })).toBe('1 1/3 cucharadas');
    expect(recipeDisplayQuantityLabel({ name: 'huevo', quantity: '2', unit: 'unidad' })).toBe('2 unidades');
    expect(recipeDisplayQuantityLabel({ name: 'arroz', quantity: '1', unit: 'porciones' })).toBe('1 porción');
  });
});
