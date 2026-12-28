import { parseExactQuantity } from '../inventory/exact-quantity';

export type RecipeVolumeUnit = 'cup' | 'tablespoon' | 'teaspoon' | 'ml' | 'l';
export type RecipeMeasureInput = { amount: string; unit: RecipeVolumeUnit };
export type RecipeMeasureIngredient = { name: string; quantity?: string | null; unit?: string | null };

const volumeUnits: Record<string, RecipeVolumeUnit> = {
  taza: 'cup', tazas: 'cup', cup: 'cup', cups: 'cup',
  cucharada: 'tablespoon', cucharadas: 'tablespoon', tbsp: 'tablespoon', cda: 'tablespoon',
  cucharadita: 'teaspoon', cucharaditas: 'teaspoon', tsp: 'teaspoon', cdta: 'teaspoon', cdita: 'teaspoon',
  ml: 'ml', mililitro: 'ml', mililitros: 'ml', l: 'l', litro: 'l', litros: 'l',
};

/** Accept only an explicit volume in the already scaled ingredient. */
export function recipeMeasureInput(ingredient: RecipeMeasureIngredient): RecipeMeasureInput | null {
  let amount = ingredient.quantity?.trim();
  const rawUnit = ingredient.unit?.trim().toLocaleLowerCase('es').replace(/\.$/, '');
  let unit = rawUnit && Object.hasOwn(volumeUnits, rawUnit) ? volumeUnits[rawUnit] : null;
  let quantity = amount ? parseExactQuantity(amount) : null;
  // Some imported recipes store the explicit unit inside the quantity field.
  if (amount && !quantity) {
    const embedded = /^(.+?)\s*([a-zA-Z]+)\.?$/.exec(amount);
    const token = embedded?.[2].toLocaleLowerCase('es');
    const embeddedUnit = token && Object.hasOwn(volumeUnits, token) ? volumeUnits[token] : null;
    if (embedded && embeddedUnit && (!rawUnit || unit === embeddedUnit)) {
      amount = embedded[1].trim();
      quantity = parseExactQuantity(amount);
      unit = embeddedUnit;
    }
  }
  if (!ingredient.name.trim() || !amount || !unit || !quantity || quantity.numerator <= BigInt(0)) return null;
  return { amount, unit };
}
