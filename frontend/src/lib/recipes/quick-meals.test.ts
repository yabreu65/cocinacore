import { expect, it, describe } from 'vitest';
import { quickIngredientsToCheck } from './quick-meals';
import { parseGeneratedRecipeResponse } from './generated-recipe-contract';
import type { PantryLot } from './substitution';
const tomato = { name: 'tomate', quantity: '200', unit: 'g', quantityNote: null };
function result(estimatedTotalMinutes?: number) {
  const raw = JSON.stringify({
    outcome: 'recipe',
    title: 'Tomates al sartén',
    servings: 2,
    ingredients: [tomato],
    steps: ['Cocina los tomates.'],
    ...(estimatedTotalMinutes === undefined ? {} : { estimatedTotalMinutes }),
  });
  return parseGeneratedRecipeResponse(raw, 2, 15);
}
describe('quick meals', () => {
  it.each([undefined, 0, 16, 1.5])('rejects undeclared or invalid estimate %s', (value) =>
    expect(result(value).success).toBe(false)
  );
  it('requires valid estimates and checks actual compatible pantry quantities', () => {
    const recipe = result(12);
    if (!recipe.success) throw Error(recipe.reason);
    expect(recipe.value.estimatedTotalMinutes).toBe(12);
    const lot: PantryLot = {
      ingredient_name: 'Tomate',
      quantity: '1',
      unit: 'kg',
      expiration_date: null,
    };
    const ingredients = recipe.value.structuredIngredients;
    expect(quickIngredientsToCheck(ingredients, [lot])).toEqual([]);
    expect(quickIngredientsToCheck(ingredients, [{ ...lot, quantity: '100', unit: 'g' }])).toEqual([
      'tomate',
    ]);
    expect(
      quickIngredientsToCheck(ingredients, [{ ...lot, expiration_date: '2000-01-01' }])
    ).toEqual(['tomate']);
    expect(quickIngredientsToCheck(ingredients, [{ ...lot, unit: 'unidad' }])).toEqual(['tomate']);
    expect(quickIngredientsToCheck([...ingredients, ...ingredients], [lot])).toEqual(['tomate']);
  });
});
