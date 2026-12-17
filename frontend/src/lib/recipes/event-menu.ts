import { z } from 'zod';
import { LibraryScopeSchema } from './library-scope';
import { ingredientIdentity } from '@/lib/inventory/normalize-inventory';
import {
  addQuantity,
  compareQuantity,
  exactQuantityText,
  parseExactQuantity,
  rational,
  subtractQuantity,
  zeroQuantity,
  type ExactQuantity,
} from '@/lib/inventory/exact-quantity';
import {
  convertExactQuantity,
  parseExactStoredQuantity,
  quantityBaseUnit,
  type NormalizedUnit,
} from '@/lib/inventory/quantity-normalization';
import {
  generatedRecipeResponseJsonSchema,
  parseGeneratedRecipeResponse,
  type GeneratedRecipeResult,
} from './generated-recipe-contract';
import { assessIngredientRestrictions } from './structured-ingredients';
import {
  hasExcessiveStepQuantity,
  hasUndeclaredCommonIngredient,
} from './planned-recipe-coherence';
import { stockFor, type PantryLot } from './substitution';

export const EVENT_OPTIONS = [
  {
    id: 'meal',
    label: 'Almuerzo o cena',
    subtitle: 'Entrada, plato principal y postre',
    courses: ['Entrada', 'Plato principal', 'Postre'],
  },
  {
    id: 'buffet',
    label: 'Buffet o fiesta',
    subtitle: 'Dos salados y un dulce',
    courses: ['Salado 1', 'Salado 2', 'Dulce'],
  },
  {
    id: 'snack',
    label: 'Merienda',
    subtitle: 'Un salado y dos dulces',
    courses: ['Salado', 'Dulce 1', 'Dulce 2'],
  },
] as const;

export const eventMenuRequestSchema = z
  .object({
    occasion: z.enum(['meal', 'buffet', 'snack']),
    guests: z.number().int().min(2).max(50),
    libraryScope: LibraryScopeSchema.optional(),
    restrictions: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(100)
          .refine((s) => !/[\u0000-\u001f\u007f]/u.test(s))
      )
      .max(10)
      .default([]),
  })
  .strict();
export type EventMenuRequest = z.infer<typeof eventMenuRequestSchema>;

export const eventMenuResponseJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outcome', 'dishes'],
  properties: {
    outcome: { type: 'string', enum: ['menu', 'unavailable'] },
    dishes: { type: 'array', items: generatedRecipeResponseJsonSchema },
  },
} as const;

const eventProviderSchema = z
  .object({
    outcome: z.enum(['menu', 'unavailable']),
    dishes: z.array(z.unknown()).max(3),
  })
  .strict();
export type EventDish = {
  course: string;
  title: string;
  servings: number;
  preparation: string;
  ingredients: { name: string; amount: string }[];
};
export type EventShoppingItem = {
  name: string;
  required: string;
  status: 'covered' | 'short' | 'review';
  missing?: string;
  note?: string;
};
export type EventMenu = {
  occasion: EventMenuRequest['occasion'];
  guests: number;
  dishes: EventDish[];
  shopping: EventShoppingItem[];
};

function formatAmount(value: ExactQuantity, unit: NormalizedUnit): string {
  const target =
    unit === 'g' && compareQuantity(value, rational(BigInt(1000))) >= 0
      ? 'kg'
      : unit === 'ml' && compareQuantity(value, rational(BigInt(1000))) >= 0
        ? 'l'
        : unit;
  return exactQuantityText(convertExactQuantity(value, unit, target) ?? value) + ' ' + target;
}
function displayIngredient(i: GeneratedRecipeResult['structuredIngredients'][number]) {
  if (i.optional_quantity_text) return i.optional_quantity_text;
  const amount = i.exact_quantity_text ?? (i.quantity == null ? null : String(i.quantity));
  return amount ? [amount, i.unit].filter(Boolean).join(' ') : 'Cantidad por revisar';
}
export function consolidateEventShopping(
  dishes: readonly GeneratedRecipeResult[],
  lots: readonly PantryLot[]
): EventShoppingItem[] {
  const groups = new Map<
    string,
    { name: string; amounts: Map<NormalizedUnit, ExactQuantity>; uncertain: string[] }
  >();
  for (const dish of dishes)
    for (const ingredient of dish.structuredIngredients) {
      const key = ingredientIdentity(ingredient.name);
      const group = groups.get(key) ?? {
        name: ingredient.name,
        amounts: new Map<NormalizedUnit, ExactQuantity>(),
        uncertain: [],
      };
      groups.set(key, group);
      const exact = parseExactStoredQuantity({
        quantity:
          ingredient.exact_quantity_text ??
          (ingredient.quantity === null ? null : String(ingredient.quantity)),
        unit: ingredient.unit,
      });
      if (!exact || exact.quantity.numerator <= BigInt(0) || ingredient.optional_quantity_text) {
        group.uncertain.push(displayIngredient(ingredient));
        continue;
      }
      const unit = quantityBaseUnit(exact.unit);
      const value = convertExactQuantity(exact.quantity, exact.unit, unit);
      if (!value) {
        group.uncertain.push(displayIngredient(ingredient));
        continue;
      }
      group.amounts.set(unit, addQuantity(group.amounts.get(unit) ?? zeroQuantity, value));
    }
  return [...groups.values()].map((group) => {
    const amounts = [...group.amounts];
    const required = [
      ...amounts.map(([unit, value]) => formatAmount(value, unit)),
      ...group.uncertain,
    ].join(' + ');
    if (amounts.length !== 1 || group.uncertain.length)
      return {
        name: group.name,
        required,
        status: 'review',
        note: 'Revisar cantidades o unidades antes de comprar.',
      };
    const [unit, quantity] = amounts[0];
    const stock = stockFor(group.name, exactQuantityText(quantity), unit, lots);
    if (stock.status === 'enough') return { name: group.name, required, status: 'covered' };
    if (stock.status === 'insufficient' && stock.quantity !== null) {
      const available = parseExactQuantity(stock.quantity);
      if (available && compareQuantity(available, quantity) < 0)
        return {
          name: group.name,
          required,
          status: 'short',
          missing: formatAmount(subtractQuantity(quantity, available), unit),
        };
    }
    return {
      name: group.name,
      required,
      status: 'review',
      note: 'Sin saldo compatible confirmado; comprueba tu despensa.',
    };
  });
}

export function parseEventMenu(
  raw: string,
  input: EventMenuRequest,
  restrictions: readonly string[],
  lots: readonly PantryLot[]
): EventMenu | null {
  if (raw.length > 100000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  const envelope = eventProviderSchema.safeParse(parsed);
  if (!envelope.success || envelope.data.outcome !== 'menu' || envelope.data.dishes.length !== 3)
    return null;
  // Keep the original restriction and also match common user phrasing: "sin maní".
  const effectiveRestrictions = [
    ...new Set(
      restrictions.flatMap((value) => {
        const bare = value.replace(/^sin\s+/iu, '').trim();
        return bare && bare !== value ? [value, bare] : [value];
      })
    ),
  ];
  const dishes: GeneratedRecipeResult[] = [];
  const titles = new Set<string>();
  for (const candidate of envelope.data.dishes) {
    const result = parseGeneratedRecipeResponse(JSON.stringify(candidate), input.guests);
    if (!result.success || result.value.structuredIngredients.length > 20) return null;
    const dish = result.value;
    const title = ingredientIdentity(dish.title);
    if (titles.has(title)) return null;
    titles.add(title);
    if (
      assessIngredientRestrictions(
        dish.structuredIngredients.map((i) => i.name),
        effectiveRestrictions
      ).status !== 'clear' ||
      assessIngredientRestrictions(
        [dish.title, dish.recipe, dish.preparation],
        effectiveRestrictions
      ).status !== 'clear' ||
      hasUndeclaredCommonIngredient(dish.preparation, dish.structuredIngredients) ||
      hasExcessiveStepQuantity(dish.preparation, dish.structuredIngredients)
    )
      return null;
    dishes.push(dish);
  }
  const courses = EVENT_OPTIONS.find((o) => o.id === input.occasion)?.courses;
  if (!courses) return null;
  return {
    occasion: input.occasion,
    guests: input.guests,
    dishes: dishes.map((d, i) => ({
      course: courses[i],
      title: d.title,
      servings: d.servings,
      preparation: d.preparation,
      ingredients: d.structuredIngredients.map((ingredient) => ({
        name: ingredient.name,
        amount: displayIngredient(ingredient),
      })),
    })),
    shopping: consolidateEventShopping(dishes, lots),
  };
}

export function eventMenuText(menu: EventMenu): string {
  return [
    'CocinaCore · Menú para ' + menu.guests + ' personas',
    ...menu.dishes.map(
      (d) =>
        d.course +
        ': ' +
        d.title +
        '\n' +
        d.ingredients.map((i) => '- ' + i.name + ' · ' + i.amount).join('\n') +
        '\n' +
        d.preparation
    ),
    'Compras por revisar (según despensa al generar):',
    ...menu.shopping
      .filter((i) => i.status !== 'covered')
      .map(
        (i) =>
          '- ' +
          i.name +
          ' · ' +
          (i.missing ?? i.required) +
          (i.status === 'review' ? ' (comprobar)' : '')
      ),
    'Verifica restricciones de los invitados, cantidades y conservación antes de cocinar.',
  ].join('\n\n');
}
