import {
  divideQuantity, multiplyQuantity, parseExactQuantity, quantityNumber, rational, type ExactQuantity,
} from '../inventory/exact-quantity';
import { kitchenVolumeMl, type KitchenProfile, type KitchenVolumeUnit } from './kitchen-volume';
import type { RecipeMeasureInput } from './recipe-measure';

type DisplayUnit = 'tablespoon' | 'teaspoon' | 'cup' | 'ml';

const fractions: Record<string, string> = {
  '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾',
  '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞', '1/6': '⅙', '5/6': '⅚',
};

function quantityText(value: ExactQuantity): { text: string; fractionOnly: boolean; approximate: boolean } | null {
  const numeric = quantityNumber(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const whole = value.numerator / value.denominator;
  const remainder = value.numerator % value.denominator;
  if (remainder === BigInt(0)) return { text: whole.toString(), fractionOnly: false, approximate: false };
  const key = remainder.toString() + '/' + value.denominator.toString();
  const glyph = fractions[key];
  if (glyph) return { text: (whole ? whole.toString() : '') + glyph, fractionOnly: whole === BigInt(0), approximate: false };
  if (value.denominator <= BigInt(16)) {
    return { text: (whole ? whole.toString() + ' ' : '') + key, fractionOnly: whole === BigInt(0), approximate: false };
  }
  return {
    text: new Intl.NumberFormat('es-AR', { maximumSignificantDigits: 3 }).format(numeric),
    fractionOnly: false, approximate: true,
  };
}

function display(value: ExactQuantity, unit: DisplayUnit): string | null {
  const amount = quantityText(value);
  if (!amount) return null;
  const singular = value.numerator <= value.denominator;
  const label = unit === 'ml' ? 'ml' : unit === 'cup' ? (singular ? 'taza' : 'tazas')
    : unit === 'tablespoon' ? (singular ? 'cucharada' : 'cucharadas')
    : (singular ? 'cucharadita' : 'cucharaditas');
  return (amount.approximate ? '≈ ' : '') + amount.text + (unit === 'cup' && amount.fractionOnly ? ' de ' : ' ') + label;
}

/** Volume-only conversions need no food density or catalog reference. */
export function volumeEquivalents(input: RecipeMeasureInput, profile: KitchenProfile): string[] {
  const amount = parseExactQuantity(input.amount);
  if (!amount || amount.numerator <= BigInt(0)) return [];
  const ml = multiplyQuantity(amount, rational(BigInt(kitchenVolumeMl(input.unit, profile))));
  const targets: readonly DisplayUnit[] = input.unit === 'ml' || input.unit === 'l'
    ? ['tablespoon', 'teaspoon', 'cup'] : ['ml', 'tablespoon', 'teaspoon', 'cup'];
  return targets.filter(unit => unit !== input.unit).flatMap(unit => {
    const value = divideQuantity(ml, rational(BigInt(kitchenVolumeMl(unit as KitchenVolumeUnit, profile))));
    const label = display(value, unit);
    return label ? [label] : [];
  });
}
