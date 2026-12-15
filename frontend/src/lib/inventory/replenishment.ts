import { ingredientIdentity, expirationCalendarDay } from './normalize-inventory';
import {
  parseExactStoredQuantity,
  convertExactQuantity,
  type NormalizedUnit,
} from './quantity-normalization';
import { parseInventoryDecimal } from './inventory-input';
import {
  parseExactQuantity,
  addQuantity,
  compareQuantity,
  subtractQuantity,
  exactQuantityText,
  zeroQuantity,
  type ExactQuantity,
} from './exact-quantity';
import { exactStorageQuantity } from './stock-precision';

export type ReplenishmentStock = {
  ingredient_name: string;
  quantity: string | null;
  unit: string | null;
  low_stock_threshold: number | string | null;
  expiration_date: string | null;
  archived_at?: string | null;
};
export type ReplenishmentShopping = {
  ingredient_name: string;
  status: string;
  transfer_inventory_item_id: string | null;
  transferred_at: string | null;
};
export type ReplenishmentSuggestion = {
  name: string;
  key: string;
  status: 'buy' | 'review' | 'listed';
  reason: string;
  available: string | null;
  minimum: string | null;
  quantity: string | null;
  unit: NormalizedUnit | null;
};

export function buildReplenishment(
  stock: readonly ReplenishmentStock[],
  shopping: readonly ReplenishmentShopping[],
  today: string
): ReplenishmentSuggestion[] {
  const day = expirationCalendarDay(today);
  if (day === null) throw new Error('Invalid stock date');
  const groups = new Map<string, ReplenishmentStock[]>();
  for (const row of stock) {
    const key = ingredientIdentity(row.ingredient_name);
    if (!key || row.archived_at) continue;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const listed = new Set(
    shopping
      .filter(
        (row) =>
          row.status === 'pending' ||
          (row.status === 'purchased' && !row.transfer_inventory_item_id && !row.transferred_at)
      )
      .map((row) => ingredientIdentity(row.ingredient_name))
  );
  const suggestions: ReplenishmentSuggestion[] = [];
  for (const [key, rows] of groups) {
    const name = rows[0].ingredient_name;
    const review = (reason: string) =>
      suggestions.push({
        name,
        key,
        status: 'review',
        reason,
        available: null,
        minimum: null,
        quantity: null,
        unit: null,
      });
    const hasMinimum = rows.some((row) => row.low_stock_threshold !== null);
    const parsed = rows.map((row) => parseExactStoredQuantity(row));
    const anyZero = parsed.some((row) => row?.quantity.numerator === BigInt(0));
    if (!hasMinimum && !anyZero) continue;
    const first = parsed[0];
    if (!first || parsed.some((row) => !row)) {
      review('Revisá cantidades y unidades de la despensa.');
      continue;
    }
    const unit = first.unit;
    let total = zeroQuantity;
    let minimum: ExactQuantity | null = null;
    let ambiguous = false;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i],
        quantity = parsed[i]!;
      const converted = convertExactQuantity(quantity.quantity, quantity.unit, unit);
      const expiry = row.expiration_date ? expirationCalendarDay(row.expiration_date) : null;
      if (!converted || (row.expiration_date && (expiry === null || expiry < day))) {
        ambiguous = true;
        break;
      }
      total = addQuantity(total, converted);
      if (row.low_stock_threshold !== null) {
        const raw = parseInventoryDecimal(row.low_stock_threshold);
        const exact = raw === null ? null : parseExactQuantity(raw);
        const threshold = exact && convertExactQuantity(exact, quantity.unit, unit);
        if (!threshold || (minimum && compareQuantity(minimum, threshold) !== 0)) {
          ambiguous = true;
          break;
        }
        minimum = threshold;
      }
    }
    if (ambiguous) {
      review('Revisá lotes, vencimientos o mínimos incompatibles.');
      continue;
    }
    if (!minimum) {
      if (total.numerator === BigInt(0))
        review('Producto agotado: definí un mínimo para calcular cuánto reponer.');
      continue;
    }
    const difference = subtractQuantity(minimum, total);
    if (difference.numerator <= BigInt(0)) continue;
    if (
      exactStorageQuantity(difference) === null ||
      ((unit === 'unidad' || unit === 'paquete') && difference.denominator !== BigInt(1))
    ) {
      review('Revisá la precisión de la cantidad a reponer.');
      continue;
    }
    suggestions.push({
      name,
      key,
      status: listed.has(key) ? 'listed' : 'buy',
      reason: listed.has(key)
        ? 'Ya hay una compra pendiente o sin incorporar.'
        : 'Existencias por debajo del mínimo configurado.',
      available: exactQuantityText(total),
      minimum: exactQuantityText(minimum),
      quantity: exactQuantityText(difference),
      unit,
    });
  }
  return suggestions.sort((a, b) => a.status.localeCompare(b.status) || a.key.localeCompare(b.key));
}
