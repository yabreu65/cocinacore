import { ingredientIdentity } from '@/lib/inventory/normalize-inventory';
import { stockFor, type PantryLot } from './substitution';
import type { StructuredRecipeIngredient } from './structured-ingredients';

export const quickTimes = [10, 15, 20, 30] as const;

export function quickIngredientsToCheck(
  ingredients: readonly StructuredRecipeIngredient[],
  lots: readonly PantryLot[]
) {
  return ingredients
    .filter((ingredient) => {
      const identity = ingredientIdentity(ingredient.name);
      // Repeated ingredients need a consolidated quantity check; never report separate balances as sufficient.
      if (ingredients.filter((other) => ingredientIdentity(other.name) === identity).length > 1)
        return true;
      const quantity =
        ingredient.exact_quantity_text ??
        (ingredient.quantity != null ? String(ingredient.quantity) : null);
      return stockFor(ingredient.name, quantity, ingredient.unit, lots).status !== 'enough';
    })
    .map((ingredient) => ingredient.name)
    .filter((name, index, names) => names.indexOf(name) === index);
}
