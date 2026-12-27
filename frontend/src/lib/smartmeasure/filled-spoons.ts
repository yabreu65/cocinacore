import {
  divideQuantity, multiplyQuantity, parseExactQuantity, quantityNumber,
  type ExactQuantity,
} from '../inventory/exact-quantity';

export type Spoon = 'teaspoon' | 'tablespoon';
export type SpoonFill = 'level' | 'rounded' | 'heaped';
export type SpoonDirection = 'spoons-to-grams' | 'grams-to-spoons';

export const spoonSource = {
  name: 'NEFF Cookery Book 2015, p. 17',
  url: 'https://media3.neff-international.com/Documents/MCDOC02046151_Neff_Cookery_Book_2015.pdf#page=19',
} as const;

export const coffeeSource = {
  name: 'NESCAFÉ, receta Cappuccino (Nueva Zelanda)',
  url: 'https://www.nescafe.com/nz/recipes/cappuccino-recipe',
} as const;

// Published approximate spoon weights. The source does not specify spoon capacity.
// These are direct spoon references and must not be treated as mL densities.
export const publishedSpoonFoods = [
  { id: 'flour', label: 'Harina (tipo no indicado)', teaspoon: { level: '3', heaped: '5' }, tablespoon: { level: '7', heaped: '15' } },
  { id: 'sugar', label: 'Azúcar (tipo no indicado)', teaspoon: { level: '3', heaped: '6' }, tablespoon: { level: '9', heaped: '17' } },
  { id: 'butter', label: 'Mantequilla', teaspoon: { level: '3', heaped: '10' }, tablespoon: { level: '8', heaped: '18' } },
  { id: 'honey', label: 'Miel', teaspoon: { level: '6', heaped: '12' }, tablespoon: { level: '13', heaped: '26' } },
  { id: 'salt', label: 'Sal (tipo no indicado)', teaspoon: { level: '5', heaped: '8' }, tablespoon: { level: '13', heaped: '24' } },
  { id: 'nescafe-gold', label: 'Café instantáneo NESCAFÉ Gold', teaspoon: { rounded: '3' }, tablespoon: {} },
] as const;

export type PublishedSpoonFoodId = typeof publishedSpoonFoods[number]['id'];

export function publishedSpoonGrams(foodId: string, spoon: Spoon, fill: SpoonFill): string | null {
  const food = publishedSpoonFoods.find((entry) => entry.id === foodId);
  if (!food || (spoon !== 'teaspoon' && spoon !== 'tablespoon') || (fill !== 'level' && fill !== 'rounded' && fill !== 'heaped')) return null;
  const weights: Partial<Record<SpoonFill, string>> = food[spoon];
  return weights[fill] ?? null;
}

export function publishedSpoonSource(foodId: string): typeof spoonSource | typeof coffeeSource | null {
  if (!publishedSpoonFoods.some((food) => food.id === foodId)) return null;
  return foodId === 'nescafe-gold' ? coffeeSource : spoonSource;
}

export type SpoonReference =
  | { kind: 'published'; foodId: string }
  | { kind: 'personal'; gramsPerSpoon: string };

export type FilledSpoonRequest = {
  amount: string;
  spoon: Spoon;
  fill: SpoonFill;
  direction: SpoonDirection;
  reference: SpoonReference;
};

export type FilledSpoonResult =
  | { status: 'ok'; value: number; basis: { numerator: string; denominator: string }; gramsPerSpoon: string; source: 'published' | 'personal' }
  | { status: 'invalid'; reason: 'amount' | 'measure' | 'reference' | 'range' }
  | { status: 'unavailable' };

function nonnegative(value: string): ExactQuantity | null {
  const parsed = typeof value === 'string' ? parseExactQuantity(value) : null;
  return parsed && parsed.numerator >= BigInt(0) ? parsed : null;
}

export function convertFilledSpoon(request: FilledSpoonRequest): FilledSpoonResult {
  if (!request || !['teaspoon', 'tablespoon'].includes(request.spoon)
    || !['level', 'rounded', 'heaped'].includes(request.fill)
    || !['spoons-to-grams', 'grams-to-spoons'].includes(request.direction)) {
    return { status: 'invalid', reason: 'measure' };
  }
  const amount = nonnegative(request.amount);
  if (!amount) return { status: 'invalid', reason: 'amount' };
  if (!request.reference || !['published', 'personal'].includes(request.reference.kind)) {
    return { status: 'invalid', reason: 'reference' };
  }
  const gramsText = request.reference.kind === 'published'
    ? publishedSpoonGrams(request.reference.foodId, request.spoon, request.fill)
    : request.reference.gramsPerSpoon;
  if (gramsText === null) return { status: 'unavailable' };
  const grams = nonnegative(gramsText);
  if (!grams || grams.numerator === BigInt(0)) return { status: 'invalid', reason: 'reference' };
  const result = request.direction === 'spoons-to-grams' ? multiplyQuantity(amount, grams) : divideQuantity(amount, grams);
  const value = quantityNumber(result);
  if (!Number.isFinite(value) || (value === 0 && result.numerator !== BigInt(0))) return { status: 'invalid', reason: 'range' };
  return {
    status: 'ok', value, gramsPerSpoon: gramsText, source: request.reference.kind,
    basis: { numerator: result.numerator.toString(), denominator: result.denominator.toString() },
  };
}
