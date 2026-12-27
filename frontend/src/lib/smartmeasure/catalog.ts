import rawCatalog from './data/usda-sr-legacy-2018.json';

export type SmartMeasureUnit = 'cup' | 'tablespoon' | 'teaspoon' | 'item' | 'piece' | 'slice' | 'clove' | 'fillet' | 'breast' | 'thigh' | 'drumstick' | 'steak';
export type SmartMeasurePreparation = 'chopped' | 'diced' | 'sliced' | 'shredded' | 'cooked'
  | 'mashed' | 'grated' | 'whole-kernels' | 'pieces' | 'chopped-or-sliced';
export type SmartMeasureSize = 'small' | 'medium' | 'large' | 'extra-large' | 'jumbo';

export interface SmartMeasurePortion {
  readonly id: string;
  readonly amount: string;
  readonly unit: SmartMeasureUnit;
  readonly preparation: SmartMeasurePreparation | null;
  readonly size: SmartMeasureSize | null;
  readonly grams: string;
  readonly sourceDescription: string;
}

export interface SmartMeasureFood {
  readonly fdcId: string;
  readonly nameEs: string;
  readonly sourceName: string;
  readonly categoryId: string;
  readonly portions: readonly SmartMeasurePortion[];
}

export interface SmartMeasureCatalog {
  readonly schemaVersion: 1;
  readonly source: {
    readonly name: string;
    readonly release: string;
    readonly url: string;
    readonly sha256: string;
    readonly license: string;
    readonly attribution: string;
    readonly measureProfile: string;
  };
  readonly eligibleBeforeSelection: number;
  readonly foods: readonly SmartMeasureFood[];
}

const units = new Set<string>(['cup', 'tablespoon', 'teaspoon', 'item', 'piece', 'slice', 'clove', 'fillet', 'breast', 'thigh', 'drumstick', 'steak']);
const preparations = new Set<string>([
  'chopped', 'diced', 'sliced', 'shredded', 'cooked', 'mashed', 'grated', 'whole-kernels',
  'pieces', 'chopped-or-sliced',
]);
const sizes = new Set<string>(['small', 'medium', 'large', 'extra-large', 'jumbo']);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function positiveDecimal(value: unknown): boolean {
  return typeof value === 'string' && /^\d+(\.\d+)?$/.test(value)
    && Number.isFinite(Number(value)) && Number(value) > 0;
}

function numericId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value);
}

function invalid(): never {
  throw new Error('Invalid SmartMeasure catalog');
}

// Validate the generated data at its boundary. Amounts and weights retain USDA decimal text.
export function parseSmartMeasureCatalog(input: unknown): SmartMeasureCatalog {
  if (!record(input) || input.schemaVersion !== 1 || !record(input.source)
    || !Number.isInteger(input.eligibleBeforeSelection) || Number(input.eligibleBeforeSelection) < 0
    || !Array.isArray(input.foods)) invalid();
  const source = input.source;
  if (!['name', 'release', 'url', 'sha256', 'license', 'attribution', 'measureProfile']
    .every((key) => nonempty(source[key]))
    || typeof source.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(source.sha256)) invalid();

  const foodIds = new Set<string>();
  const names = new Set<string>();
  const portionIds = new Set<string>();
  for (const food of input.foods) {
    if (!record(food) || !numericId(food.fdcId) || foodIds.has(food.fdcId)
      || !nonempty(food.nameEs) || !nonempty(food.sourceName) || !numericId(food.categoryId)
      || !Array.isArray(food.portions) || food.portions.length === 0) invalid();
    const name = food.nameEs.trim().toLocaleLowerCase('es');
    if (names.has(name)) invalid();
    names.add(name);
    foodIds.add(food.fdcId);
    for (const portion of food.portions) {
      if (!record(portion) || !numericId(portion.id) || portionIds.has(portion.id)
        || !positiveDecimal(portion.amount) || !positiveDecimal(portion.grams)
        || typeof portion.unit !== 'string' || !units.has(portion.unit)
        || !nonempty(portion.sourceDescription)) invalid();
      if (portion.preparation !== null
        && (typeof portion.preparation !== 'string' || !preparations.has(portion.preparation)
          || !['cup', 'tablespoon'].includes(portion.unit))) invalid();
      if (portion.size !== null
        && (typeof portion.size !== 'string' || !sizes.has(portion.size) || portion.unit !== 'item')) invalid();
      if (portion.unit === 'item' && portion.size === null) invalid();
      portionIds.add(portion.id);
    }
  }
  if (foodIds.size > Number(input.eligibleBeforeSelection)) invalid();
  return input as unknown as SmartMeasureCatalog;
}

export const smartMeasureCatalog = parseSmartMeasureCatalog(rawCatalog);
const foodsByFdcId = new Map(smartMeasureCatalog.foods.map((food) => [food.fdcId, food]));

// Only exact USDA identifiers are accepted. Name matching needs a separate review.
export function getSmartMeasureFood(fdcId: string): SmartMeasureFood | undefined {
  return foodsByFdcId.get(fdcId);
}
