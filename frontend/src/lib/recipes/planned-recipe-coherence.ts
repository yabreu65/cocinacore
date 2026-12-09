import { normalizeIngredientName } from './ingredient-name';
import type { StructuredRecipeIngredient } from './structured-ingredients';
import { addQuantity, parseExactQuantity, compareQuantity, zeroQuantity } from '@/lib/inventory/exact-quantity';
import { normalizeExplicitUnit, convertExactQuantity } from '@/lib/inventory/quantity-normalization';

export type PlannedIngredient = { name: string; quantity: number | null; unit: string | null };

/** Match rows one-to-one; never silently add, drop or resize a planned ingredient. */
export function matchesPlannedIngredients(
  planned: readonly PlannedIngredient[],
  generated: readonly StructuredRecipeIngredient[],
): boolean {
  if (planned.length !== generated.length) return false;
  const remaining = [...generated];
  for (const expected of planned) {
    const index = remaining.findIndex(row => {
      if (normalizeIngredientName(expected.name) !== normalizeIngredientName(row.name)) return false;
      const expectedUnit = normalizeExplicitUnit(expected.unit);
      const actualUnit = normalizeExplicitUnit(row.unit);
      const sameUnit = expectedUnit !== 'unknown' && expectedUnit === actualUnit ||
        (expected.unit ?? '').trim().toLowerCase() === (row.unit ?? '').trim().toLowerCase();
      if (expected.quantity === null) {
        return row.quantity === null && row.exact_quantity_text === undefined && sameUnit;
      }
      if (row.optional_quantity_text !== null) return false;
      const a = parseExactQuantity(expected.quantity);
      const raw = row.exact_quantity_text ?? row.quantity;
      const b = raw === null ? null : parseExactQuantity(raw);
      if (!a || !b) return false;
      const converted = sameUnit ? b : convertExactQuantity(b, actualUnit, expectedUnit);
      return converted !== null && compareQuantity(a, converted) === 0;
    });
    if (index < 0) return false;
    remaining.splice(index, 1);
  }
  return true;
}

// Bounded lexical check for common ingredients that the generator introduced
// in the observed failures. This is not semantic extraction from free prose.
const COMMON_FOOD_WORDS = /\b(?:agua|sal|aceite|ajo|cebolla|tomate|comino|pimienta|pimiento|morron|azucar|mantequilla|manteca|leche|caldo|harina|arroz|huevo|pollo|carne|queso|vinagre|limon|oregano|perejil|cilantro|canela|paprika)\b/gu;

export function hasUndeclaredCommonIngredient(
  preparation: string,
  declared: readonly Pick<StructuredRecipeIngredient, 'name'>[],
): boolean {
  const words = new Set(declared.flatMap(row => normalizeIngredientName(row.name).match(/\p{L}+/gu) ?? []));
  const text = normalizeIngredientName(preparation);
  return [...text.matchAll(COMMON_FOOD_WORDS)].some(match => !words.has(match[0]));
}

// Check explicit weight/volume/count amounts directly attached to a declared
// name. Smaller portions of an ingredient can legitimately be used per step.
// Do not infer densities or parse arbitrary natural-language quantities.
export function hasExcessiveStepQuantity(
  preparation: string,
  declared: readonly StructuredRecipeIngredient[],
): boolean {
  const text = normalizeIngredientName(preparation);
  const amountPattern = '(\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?)';
  const unitPattern = '(kg|kilogramos?|kilos?|g|gr|gramos?|ml|mililitros?|l|litros?|unidades?|u|tazas?|cucharadas?|cucharaditas?)';
  const groups = new Map<string, StructuredRecipeIngredient[]>();
  for (const ingredient of declared) {
    const name = normalizeIngredientName(ingredient.name);
    groups.set(name, [...(groups.get(name) ?? []), ingredient]);
  }
  for (const [normalized, rows] of groups) {
    const name = normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!name) continue;
    const pattern = new RegExp('(?<![\\p{L}\\p{N}.,/])' + amountPattern + '\\s*' + unitPattern + '\\s+(?:de\\s+)?' + name + '(?![\\p{L}\\p{N}])', 'gu');
    for (const match of text.matchAll(pattern)) {
      const stepAmount = parseExactQuantity(match[1]);
      const stepUnit = normalizeExplicitUnit(match[2]);
      let total = zeroQuantity;
      let complete = true;
      for (const row of rows) {
        const raw = row.exact_quantity_text ?? row.quantity;
        const amount = raw === null ? null : parseExactQuantity(raw);
        const converted = amount && convertExactQuantity(amount, normalizeExplicitUnit(row.unit), stepUnit);
        if (!converted) { complete = false; break; }
        total = addQuantity(total, converted);
      }
      if (complete && stepAmount && compareQuantity(stepAmount, total) > 0) return true;
    }
  }
  return false;
}
