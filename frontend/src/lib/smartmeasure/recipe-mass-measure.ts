import { parseExactQuantity } from '../inventory/exact-quantity';
import type { RecipeMeasureIngredient } from './recipe-measure';

export type RecipeMassInput = { amount: string; unit: 'g' | 'kg' };

const massUnits: Record<string, RecipeMassInput['unit']> = {
  g: 'g', gr: 'g', grs: 'g', gramo: 'g', gramos: 'g', gram: 'g', grams: 'g',
  kg: 'kg', kilo: 'kg', kilos: 'kg', kilogramo: 'kg', kilogramos: 'kg',
  kilogram: 'kg', kilograms: 'kg',
};

/** Only explicit, positive mass quantities can be converted to kitchen measures. */
export function recipeMassInput(ingredient: RecipeMeasureIngredient): RecipeMassInput | null {
  const amount = ingredient.quantity?.trim();
  const rawUnit = ingredient.unit?.trim().toLocaleLowerCase('es');
  const unit = rawUnit && Object.hasOwn(massUnits, rawUnit) ? massUnits[rawUnit] : null;
  const quantity = amount ? parseExactQuantity(amount) : null;
  if (!ingredient.name.trim() || !amount || !unit || !quantity || quantity.numerator <= BigInt(0)) return null;
  return { amount, unit };
}
