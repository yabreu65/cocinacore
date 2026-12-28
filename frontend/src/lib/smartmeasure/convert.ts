import {
  divideQuantity, multiplyQuantity, parseExactQuantity, quantityNumber, rational,
  type ExactQuantity,
} from '../inventory/exact-quantity';
import {
  getSmartMeasureFood, smartMeasureCatalog,
  type SmartMeasurePortion, type SmartMeasurePreparation, type SmartMeasureSize, type SmartMeasureUnit,
} from './catalog';

export type KitchenProfile = 'us-kitchen' | 'metric-kitchen' | 'australian-kitchen';
export type SmartMeasureConversionUnit = SmartMeasureUnit | 'g' | 'kg' | 'ml' | 'l';

export interface ConversionMeasure {
  readonly unit: SmartMeasureConversionUnit;
  readonly preparation?: SmartMeasurePreparation;
  readonly size?: SmartMeasureSize;
  readonly fill?: 'level' | 'rounded' | 'heaped';
}

export interface SmartMeasureConversionRequest {
  readonly amount: string | number;
  readonly from: ConversionMeasure;
  readonly to: ConversionMeasure;
  readonly profile?: KitchenProfile;
  readonly reference?: { readonly foodId: string; readonly portionId: string };
}

export interface ConversionReference {
  readonly foodId: string;
  readonly foodName: string;
  readonly portionId: string;
  readonly source: string;
  readonly release: string;
  readonly sourceProfile: 'us-kitchen';
  readonly portion: SmartMeasurePortion;
}

export type SmartMeasureConversionResult =
  | {
      readonly status: 'ok';
      readonly kind: 'exact' | 'estimated';
      readonly unit: SmartMeasureConversionUnit;
      readonly value: number;
      readonly basis: { readonly numerator: string; readonly denominator: string };
      readonly reference?: ConversionReference;
      readonly profile?: KitchenProfile;
    }
  | { readonly status: 'invalid'; readonly reason: 'amount' | 'measure' | 'profile' | 'range' }
  | {
      readonly status: 'unavailable';
      readonly reason: 'profile-required' | 'reference-required' | 'reference-not-found'
        | 'reference-mismatch' | 'incompatible-preparation' | 'unsupported-measure' | 'unsupported-fill';
    };

type VolumeUnit = 'ml' | 'l' | 'cup' | 'tablespoon' | 'teaspoon';
type MassUnit = 'g' | 'kg';

const massUnits = new Set<string>(['g', 'kg']);
const volumeUnits = new Set<string>(['ml', 'l', 'cup', 'tablespoon', 'teaspoon']);
const countUnits = new Set<string>(['item', 'piece', 'slice', 'clove', 'fillet', 'breast', 'thigh', 'drumstick', 'steak']);
const preparations = new Set<string>([
  'chopped', 'diced', 'sliced', 'shredded', 'cooked', 'mashed', 'grated', 'whole-kernels',
  'pieces', 'chopped-or-sliced',
]);
const sizes = new Set<string>(['small', 'medium', 'large', 'extra-large', 'jumbo']);

// Nominal kitchen conventions in mL, not exact customary SI definitions.
// USDA household portions use the US kitchen
// convention here. These values do not describe the actual volume of cutlery.
const profiles: Record<KitchenProfile, Record<'cup' | 'tablespoon' | 'teaspoon', number>> = {
  'us-kitchen': { cup: 240, tablespoon: 15, teaspoon: 5 },
  'metric-kitchen': { cup: 250, tablespoon: 15, teaspoon: 5 },
  'australian-kitchen': { cup: 250, tablespoon: 20, teaspoon: 5 },
};

function isMass(unit: SmartMeasureConversionUnit): unit is MassUnit {
  return massUnits.has(unit);
}
function isVolume(unit: SmartMeasureConversionUnit): unit is VolumeUnit {
  return volumeUnits.has(unit);
}
function isHousehold(unit: SmartMeasureConversionUnit): boolean {
  return unit === 'cup' || unit === 'tablespoon' || unit === 'teaspoon';
}
function validMeasure(measure: ConversionMeasure): boolean {
  if (!measure || typeof measure !== 'object' || typeof measure.unit !== 'string') return false;
  const { unit, preparation, size, fill } = measure;
  if (!massUnits.has(unit) && !volumeUnits.has(unit) && !countUnits.has(unit)) return false;
  if (preparation !== undefined && (typeof preparation !== 'string' || !preparations.has(preparation) || isMass(unit))) return false;
  if (size !== undefined && (typeof size !== 'string' || !sizes.has(size) || unit !== 'item')) return false;
  if (unit === 'item' && size === undefined) return false;
  if (fill !== undefined && (!['level', 'rounded', 'heaped'].includes(fill) || !isHousehold(unit))) return false;
  return true;
}

function massFactor(unit: MassUnit): ExactQuantity {
  return rational(BigInt(unit === 'kg' ? 1000 : 1));
}
function volumeFactor(unit: VolumeUnit, profile: KitchenProfile): ExactQuantity {
  const ml = unit === 'ml' ? 1 : unit === 'l' ? 1000 : profiles[profile][unit];
  return rational(BigInt(ml));
}
function samePreparation(a: ConversionMeasure, b: ConversionMeasure): boolean {
  return (a.preparation ?? null) === (b.preparation ?? null) && (a.size ?? null) === (b.size ?? null);
}
function matchesPortion(measure: ConversionMeasure, portion: SmartMeasurePortion): boolean {
  if ((measure.preparation ?? null) !== portion.preparation || (measure.size ?? null) !== portion.size) return false;
  return isVolume(measure.unit) ? isVolume(portion.unit) : measure.unit === portion.unit;
}
function success(value: ExactQuantity, unit: SmartMeasureConversionUnit, reference?: ConversionReference, profile?: KitchenProfile): SmartMeasureConversionResult {
  const numeric = quantityNumber(value);
  if (!Number.isFinite(numeric) || (numeric === 0 && value.numerator !== BigInt(0))) {
    return { status: 'invalid', reason: 'range' };
  }
  return {
    status: 'ok', kind: reference ? 'estimated' : 'exact', unit, value: numeric,
    basis: { numerator: value.numerator.toString(), denominator: value.denominator.toString() },
    ...(reference ? { reference } : {}),
    ...(profile ? { profile } : {}),
  };
}

export function convertSmartMeasure(request: SmartMeasureConversionRequest): SmartMeasureConversionResult {
  if (!request || (typeof request.amount !== 'string' && typeof request.amount !== 'number')) {
    return { status: 'invalid', reason: 'amount' };
  }
  const amount = parseExactQuantity(request.amount);
  if (!amount || amount.numerator < BigInt(0)) return { status: 'invalid', reason: 'amount' };
  const { from, to, profile } = request;
  if (!validMeasure(from) || !validMeasure(to)) return { status: 'invalid', reason: 'measure' };
  if (profile !== undefined && (typeof profile !== 'string' || !Object.hasOwn(profiles, profile))) return { status: 'invalid', reason: 'profile' };
  if ((isHousehold(from.unit) || isHousehold(to.unit)) && !profile) {
    return { status: 'unavailable', reason: 'profile-required' };
  }
  // The reference catalog does not distinguish level, rounded or heaped measures.
  if (from.fill !== undefined || to.fill !== undefined) return { status: 'unavailable', reason: 'unsupported-fill' };
  const chosenProfile = profile ?? 'us-kitchen';

  if (isMass(from.unit) && isMass(to.unit)) {
    return success(multiplyQuantity(amount, divideQuantity(massFactor(from.unit), massFactor(to.unit))), to.unit);
  }
  if (!isMass(from.unit) && !isMass(to.unit)) {
    if (!samePreparation(from, to)) return { status: 'unavailable', reason: 'incompatible-preparation' };
    if (isVolume(from.unit) && isVolume(to.unit)) {
      return success(multiplyQuantity(amount, divideQuantity(
        volumeFactor(from.unit, chosenProfile), volumeFactor(to.unit, chosenProfile)
      )), to.unit, undefined, profile);
    }
    if (from.unit === to.unit) return success(amount, to.unit);
    return { status: 'unavailable', reason: 'unsupported-measure' };
  }

  const foodMeasure = isMass(from.unit) ? to : from;
  const selected = request.reference;
  if (!selected || typeof selected.foodId !== 'string' || typeof selected.portionId !== 'string') {
    return { status: 'unavailable', reason: 'reference-required' };
  }
  const food = getSmartMeasureFood(selected.foodId);
  const portion = food?.portions.find((p) => p.id === selected.portionId);
  if (!food || !portion) return { status: 'unavailable', reason: 'reference-not-found' };
  if (!matchesPortion(foodMeasure, portion)) return { status: 'unavailable', reason: 'reference-mismatch' };

  const referenceAmount = parseExactQuantity(portion.amount);
  const referenceGrams = parseExactQuantity(portion.grams);
  if (!referenceAmount || !referenceGrams || referenceAmount.numerator <= BigInt(0) || referenceGrams.numerator <= BigInt(0)) {
    return { status: 'unavailable', reason: 'reference-not-found' };
  }
  // Express the USDA portion in mL for volumes, or in its named count unit.
  const referenceUnits = isVolume(portion.unit)
    ? multiplyQuantity(referenceAmount, volumeFactor(portion.unit, 'us-kitchen')) : referenceAmount;
  const measureUnits = isVolume(foodMeasure.unit) ? volumeFactor(foodMeasure.unit, chosenProfile) : rational(BigInt(1));
  let result: ExactQuantity;
  if (isMass(from.unit)) {
    const grams = multiplyQuantity(amount, massFactor(from.unit));
    result = divideQuantity(multiplyQuantity(divideQuantity(grams, referenceGrams), referenceUnits), measureUnits);
  } else if (isMass(to.unit)) {
    const units = multiplyQuantity(amount, measureUnits);
    const grams = multiplyQuantity(divideQuantity(units, referenceUnits), referenceGrams);
    result = divideQuantity(grams, massFactor(to.unit));
  } else {
    return { status: 'unavailable', reason: 'unsupported-measure' };
  }
  return success(result, to.unit, {
    foodId: food.fdcId, foodName: food.nameEs, portionId: portion.id,
    source: smartMeasureCatalog.source.name, release: smartMeasureCatalog.source.release, sourceProfile: 'us-kitchen', portion,
  }, profile);
}
