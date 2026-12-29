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
  let amount = ingredient.quantity?.trim();
  const rawUnit = ingredient.unit?.trim().toLocaleLowerCase('es').replace(/\.$/, '');
  let unit = rawUnit && Object.hasOwn(massUnits, rawUnit) ? massUnits[rawUnit] : null;
  let quantity = amount ? parseExactQuantity(amount) : null;
  if (amount && !quantity) {
    const embedded = /^(.+?)\s*([a-zA-Z]+)\.?$/.exec(amount);
    const token = embedded?.[2].toLocaleLowerCase('es');
    const embeddedUnit = token && Object.hasOwn(massUnits, token) ? massUnits[token] : null;
    if (embedded && embeddedUnit && (!rawUnit || unit === embeddedUnit)) {
      amount = embedded[1].trim();
      quantity = parseExactQuantity(amount);
      unit = embeddedUnit;
    }
  }
  if (!ingredient.name.trim() || !amount || !unit || !quantity || quantity.numerator <= BigInt(0)) return null;
  return { amount, unit };
}
