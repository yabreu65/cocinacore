import { parseExactQuantity } from '../inventory/exact-quantity';

export type RecipeVolumeUnit = 'cup' | 'tablespoon' | 'teaspoon' | 'ml' | 'l';
export type RecipeMeasureInput = { amount: string; unit: RecipeVolumeUnit };
export type RecipeMeasureIngredient = { name: string; quantity?: string | null; unit?: string | null };

const volumeUnits: Record<string, RecipeVolumeUnit> = {
  taza: 'cup', tazas: 'cup', cup: 'cup', cups: 'cup',
  cucharada: 'tablespoon', cucharadas: 'tablespoon', tbsp: 'tablespoon',
  cucharadita: 'teaspoon', cucharaditas: 'teaspoon', tsp: 'teaspoon',
  ml: 'ml', mililitro: 'ml', mililitros: 'ml', l: 'l', litro: 'l', litros: 'l',
};

/** Accept only an explicit volume in the already scaled ingredient. */
export function recipeMeasureInput(ingredient: RecipeMeasureIngredient): RecipeMeasureInput | null {
  const amount = ingredient.quantity?.trim();
  const rawUnit = ingredient.unit?.trim().toLocaleLowerCase('es');
  const unit = rawUnit && Object.hasOwn(volumeUnits, rawUnit) ? volumeUnits[rawUnit] : null;
  const quantity = amount ? parseExactQuantity(amount) : null;
  if (!ingredient.name.trim() || !amount || !unit || !quantity || quantity.numerator <= BigInt(0)) return null;
  return { amount, unit };
}
