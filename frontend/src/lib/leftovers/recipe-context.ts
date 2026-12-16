import { normalizeIngredientName } from '@/lib/recipes/ingredient-name';
import { priority, type Leftover } from './leftover-draft';

export function leftoverRecipeAllowed(
  item: Leftover | null,
  profileConfigured: boolean,
  restrictions: readonly string[],
  reviewed: boolean,
  now = Date.now()
): boolean {
  // Prepared mixed dishes have no verified ingredient composition in C01.
  return (
    !!item &&
    item.portions > 0 &&
    priority(item, now) === 'today' &&
    profileConfigured &&
    restrictions.length === 0 &&
    reviewed
  );
}
export function usesConfirmedLeftover(
  item: Leftover,
  rows: readonly {
    name: string;
    quantity: number | null;
    unit: string | null;
    optional_quantity_text?: string | null;
  }[]
): boolean {
  const matching = rows.filter(
    (r) => normalizeIngredientName(r.name) === normalizeIngredientName(item.name)
  );
  return (
    matching.length === 1 &&
    matching[0].quantity !== null &&
    Number.isInteger(matching[0].quantity) &&
    matching[0].quantity > 0 &&
    matching[0].quantity <= item.portions &&
    /^porciones?$|^porci[oó]n$/iu.test(matching[0].unit ?? '') &&
    !matching[0].optional_quantity_text
  );
}
