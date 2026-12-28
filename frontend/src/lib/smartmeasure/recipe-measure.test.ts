import { describe, expect, it } from 'vitest';
import { scaleIngredients } from '@/app/recipes/recipe-ui';
import { recipeMeasureInput } from './recipe-measure';

describe('recipe SmartMeasure input', () => {
  it('accepts explicit volume units and exact fractions', () => {
    expect(recipeMeasureInput({ name: 'Harina', quantity: '1 1/2', unit: 'tazas' }))
      .toEqual({ amount: '1 1/2', unit: 'cup' });
    expect(recipeMeasureInput({ name: 'Aceite', quantity: '15', unit: 'ml' }))
      .toEqual({ amount: '15', unit: 'ml' });
    expect(recipeMeasureInput({ name: 'Azúcar', quantity: '1/3', unit: 'tsp' }))
      .toEqual({ amount: '1/3', unit: 'teaspoon' });
  });

  it('uses the existing portion scaling and leaves original ingredients unchanged', () => {
    const original = [{ name: 'Harina', quantity: '1', unit: 'taza' }, { name: 'Sal', quantity: null, unit: null }];
    const scaled = scaleIngredients(original, 4, 6);
    expect(scaled.partial).toBe(true);
    expect(recipeMeasureInput(scaled.ingredients[0])).toEqual({ amount: '1.5', unit: 'cup' });
    expect(recipeMeasureInput(scaled.ingredients[1])).toBeNull();
    expect(original[0]).toEqual({ name: 'Harina', quantity: '1', unit: 'taza' });
    expect(recipeMeasureInput(scaleIngredients(original, 4, 2).ingredients[0]))
      .toEqual({ amount: '0.5', unit: 'cup' });
  });

  it('rejects ambiguous, unsupported, nonpositive and invalid quantities', () => {
    for (const quantity of [null, '', 'al gusto', '1/0', '-1', '0', 'Infinity', '1 taza colmada']) {
      expect(recipeMeasureInput({ name: 'Harina', quantity, unit: 'taza' })).toBeNull();
    }
    for (const unit of [null, 'unidad', 'pizca', 'cucharada colmada', 'g', '__proto__']) {
      expect(recipeMeasureInput({ name: 'Harina', quantity: '1', unit })).toBeNull();
    }
    expect(recipeMeasureInput({ name: '', quantity: '1', unit: 'taza' })).toBeNull();
  });
});
