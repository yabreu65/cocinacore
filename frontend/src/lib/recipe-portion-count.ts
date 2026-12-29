import { parseExactQuantity, type ExactQuantity } from './inventory/exact-quantity';

type IngredientAmount = { quantity?: string | number | null; unit?: string | null };

/** A declared portion count is scalable for display, but is not an inventory unit. */
export function declaredPortionCount(item: IngredientAmount): ExactQuantity | null {
  const raw = String(item.quantity ?? '').trim();
  const unit = (item.unit ?? '').trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const isPortion = (value: string) => /^porcion(?:es)?$/.test(value);
  const embedded = /^(.+?)\s+(porci[oó]n(?:es)?)$/i.exec(raw);
  if (unit && !isPortion(unit)) return null;
  if (!isPortion(unit) && !embedded) return null;
  const amount = parseExactQuantity(embedded ? embedded[1] : raw);
  return amount && amount.numerator > BigInt(0) ? amount : null;
}
