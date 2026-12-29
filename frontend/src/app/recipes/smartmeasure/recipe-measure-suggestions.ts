import type { SmartMeasureFood, SmartMeasurePortion } from '@/lib/smartmeasure/catalog';
import { smartMeasureCatalog } from '@/lib/smartmeasure/catalog';
import { convertSmartMeasure, type KitchenProfile } from '@/lib/smartmeasure/convert';
import { parseExactQuantity, quantityNumber } from '@/lib/inventory/exact-quantity';
import { recipeMeasureInput, type RecipeMeasureIngredient } from '@/lib/smartmeasure/recipe-measure';
import type { RecipeMassInput } from '@/lib/smartmeasure/recipe-mass-measure';
import { referenceMeasure, searchFoods, unitLabel } from './presentation';

export function recipeMeasureQuantityLabel(ingredient: RecipeMeasureIngredient): string | null {
  const input = recipeMeasureInput(ingredient);
  const quantity = input ? parseExactQuantity(input.amount) : null;
  if (!input || !quantity) return null;
  const unit = input.unit === 'ml' || input.unit === 'l'
    ? input.unit
    : unitLabel(input.unit, quantity.numerator <= quantity.denominator);
  return input.amount + ' ' + unit;
}

/** Format scaled amounts for the recipe without changing their exact stored value. */
export function recipeDisplayQuantityLabel(ingredient: RecipeMeasureIngredient): string {
  const raw = ingredient.quantity?.trim() ?? '';
  const amount = parseExactQuantity(raw);
  const unit = ingredient.unit?.trim() ?? '';
  if (!amount || !unit) return [raw, unit].filter(Boolean).join(' ');
  const numeric = quantityNumber(amount);
  let text = raw;
  if (raw.includes('/') && /^(g|kg|mg|ml|l)$/i.test(unit) && Number.isFinite(numeric)) {
    const rounded = Math.round(numeric * 100) / 100;
    text = (Math.abs(rounded - numeric) > 1e-10 ? '≈ ' : '') +
      new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(numeric);
  } else if (raw.includes('/') && amount.numerator > amount.denominator) {
    const whole = amount.numerator / amount.denominator;
    const rest = amount.numerator % amount.denominator;
    text = rest === BigInt(0) ? whole.toString() : whole + ' ' + rest + '/' + amount.denominator;
  }
  const volume = recipeMeasureQuantityLabel({ ...ingredient, quantity: text });
  if (volume) return volume;
  const normalized = unit.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const label = /^(unidad|unidades)$/.test(normalized) ? (numeric <= 1 ? 'unidad' : 'unidades')
    : /^(porcion|porciones)$/.test(normalized) ? (numeric <= 1 ? 'porción' : 'porciones') : unit;
  return text + ' ' + label;
}

function normalizedName(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Never guess between different foods with the same or a partial name. */
export function suggestedFoodId(name: string): string {
  const normalized = normalizedName(name);
  if (!normalized) return '';
  const matches = searchFoods(smartMeasureCatalog.foods, name);
  const exact = matches.filter(food => normalizedName(food.nameEs) === normalized);
  if (exact.length === 1) return exact[0].fdcId;
  return matches.length === 1 ? matches[0].fdcId : '';
}

/** One volume reference per preparation, preferring cups when available. */
export function volumeReferenceChoices(food: SmartMeasureFood | undefined): SmartMeasurePortion[] {
  const groups = new Map<string, SmartMeasurePortion>();
  const priority: Record<string, number> = { cup: 0, tablespoon: 1, teaspoon: 2 };
  for (const portion of food?.portions ?? []) {
    if (!Object.hasOwn(priority, portion.unit)) continue;
    const key = (portion.preparation ?? '') + ':' + (portion.size ?? '');
    const previous = groups.get(key);
    if (!previous || priority[portion.unit] < priority[previous.unit]) groups.set(key, portion);
  }
  return Array.from(groups.values());
}

type KitchenUnit = 'cup' | 'tablespoon' | 'teaspoon';

function kitchenNumber(value: number): string {
  const fractions: ReadonlyArray<readonly [number, string]> = [
    [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'],
    [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'],
  ];
  const whole = Math.floor(value);
  const remainder = value - whole;
  if (remainder < 0.000001) return String(whole);
  const fraction = fractions.find(([part]) => Math.abs(part - remainder) <= 0.01
    && Math.abs(part - remainder) / value <= 0.02);
  if (fraction) return (whole ? String(whole) : '') + fraction[1];
  return new Intl.NumberFormat('es-AR', { maximumSignificantDigits: 3 }).format(value);
}

export function massToKitchenMeasures(
  input: RecipeMassInput, food: SmartMeasureFood, portion: SmartMeasurePortion, profile: KitchenProfile,
): { primary: string; alternative?: string } | null {
  const values = (['cup', 'tablespoon', 'teaspoon'] as const).map(unit => {
    const result = convertSmartMeasure({
      amount: input.amount, from: { unit: input.unit }, to: referenceMeasure(portion, unit),
      profile, reference: { foodId: food.fdcId, portionId: portion.id },
    });
    return result.status === 'ok' && Number.isFinite(result.value) && result.value > 0
      ? { unit, value: result.value } : null;
  });
  const [cup, tablespoon, teaspoon] = values;
  if (!cup || !tablespoon || !teaspoon) return null;
  const display = ({ unit, value }: { unit: KitchenUnit; value: number }) =>
    kitchenNumber(value) + ' ' + unitLabel(unit, value <= 1);
  if (cup.value >= 0.25) return { primary: display(cup), alternative: display(tablespoon) };
  if (tablespoon.value >= 1) return { primary: display(tablespoon), alternative: display(teaspoon) };
  return { primary: display(teaspoon) };
}
