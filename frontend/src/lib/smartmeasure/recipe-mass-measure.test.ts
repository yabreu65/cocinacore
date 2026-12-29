import { describe, expect, it } from 'vitest';
import { scaleIngredients } from '@/app/recipes/recipe-ui';
import { recipeMassInput } from './recipe-mass-measure';

describe('recipe mass measurements', () => {
  it('accepts explicit scaled grams and kilograms', () => {
    const original = [{ name: 'Harina', quantity: '125', unit: 'g' }];
    expect(recipeMassInput(scaleIngredients(original, 2, 3).ingredients[0]))
      .toEqual({ amount: '187.5', unit: 'g' });
    expect(recipeMassInput({ name: 'Arroz', quantity: '1/2', unit: 'kilos' }))
      .toEqual({ amount: '1/2', unit: 'kg' });
    expect(original[0].quantity).toBe('125');
  });

  it('recognizes explicit imported mass without accepting conflicting units', () => {
    expect(recipeMassInput({ name: 'Harina', quantity: '250g' })).toEqual({ amount: '250', unit: 'g' });
    expect(recipeMassInput({ name: 'Arroz', quantity: '1/2 kg', unit: 'kg' }))
      .toEqual({ amount: '1/2', unit: 'kg' });
    expect(recipeMassInput({ name: 'Harina', quantity: '250g', unit: 'kg' })).toBeNull();
  });

  it('does not convert ambiguous or invalid quantities', () => {
    for (const quantity of [null, '', 'al gusto', '0', '-1', '1/0']) {
      expect(recipeMassInput({ name: 'Harina', quantity, unit: 'g' })).toBeNull();
    }
    for (const unit of ['taza', 'pizca', 'unidad', '__proto__']) {
      expect(recipeMassInput({ name: 'Harina', quantity: '1', unit })).toBeNull();
    }
  });
});
