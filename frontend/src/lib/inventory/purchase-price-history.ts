import {
  calculateInventoryCost,
  roundInventoryCost,
  validatePriceReference,
  type ExactInventoryCost,
} from './inventory-price';
import { normalizeInventoryName } from './normalize-inventory';
import { decodePurchasePrice } from './purchase-price';

export function parseHistoryIngredient(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 200 || /[\u0000-\u001f\u007f]/.test(value))
    return null;
  const normalized = normalizeInventoryName(value);
  return normalized.length > 0 && normalized.length <= 200 ? normalized : null;
}

export type PurchaseHistoryRow = {
  id: string;
  created_at: string;
  quantity: string;
  unit: string;
  notes: string | null;
};

type Basis = 'kg' | 'l' | 'unidad';

function basisFor(unit: string): Basis | null {
  if (unit === 'g' || unit === 'kg') return 'kg';
  if (unit === 'ml' || unit === 'l') return 'l';
  return unit === 'unidad' ? 'unidad' : null;
}

function rateFor(row: PurchaseHistoryRow) {
  const paid = decodePurchasePrice(row.notes);
  const basis = basisFor(row.unit);
  if (!paid || !basis) return { paid, basis, cost: null };
  const price = validatePriceReference({
    amount: paid.amount,
    currency: paid.currency,
    referenceQuantity: row.quantity,
    referenceUnit: row.unit,
  });
  if (!price.ok) return { paid, basis, cost: null };
  const result = calculateInventoryCost({ quantity: '1', unit: basis, price: price.price });
  return { paid, basis, cost: result.status === 'known' ? result.cost : null };
}

/** Compare exact rates before display rounding, rounding percentage to 1 decimal. */
function variation(current: ExactInventoryCost, previous: ExactInventoryCost): string | null {
  if (previous.numerator === BigInt(0)) return null;
  const change =
    current.numerator * previous.denominator - previous.numerator * current.denominator;
  const divisor = previous.numerator * current.denominator;
  const absolute = change < BigInt(0) ? -change : change;
  const tenths = (absolute * BigInt(2000) + divisor) / (divisor * BigInt(2));
  return `${change < BigInt(0) && tenths !== BigInt(0) ? '-' : ''}${tenths / BigInt(10)}.${tenths % BigInt(10)}`;
}

export function buildPurchasePriceHistory(rows: readonly PurchaseHistoryRow[]) {
  // db.ts deliberately preserves timestamptz as text. Parse explicitly rather
  // than assuming the driver returns Date objects.
  const rated = rows.map((row) => {
    const date = new Date(row.created_at);
    if (!Number.isFinite(date.getTime())) throw new Error('Invalid purchase timestamp');
    return { row, date, ...rateFor(row) };
  });
  return rated.map((entry, index) => {
    const { row, date, paid, basis, cost } = entry;
    const previous =
      cost &&
      rated
        .slice(index + 1)
        .find(
          (candidate) =>
            candidate.date.getTime() < date.getTime() &&
            candidate.basis === basis &&
            candidate.cost?.currency === cost.currency
        );
    return {
      id: row.id,
      purchasedAt: date.toISOString(),
      quantity: row.quantity,
      unit: row.unit,
      paid,
      rate:
        cost && basis ? { amount: roundInventoryCost(cost), currency: cost.currency, basis } : null,
      comparison:
        cost && previous && previous.cost
          ? {
              previousAt: previous.date.toISOString(),
              previousAmount: roundInventoryCost(previous.cost),
              changePercent: variation(cost, previous.cost),
            }
          : null,
    };
  });
}

export type PurchasePriceHistory = {
  ingredient: string;
  truncated: boolean;
  entries: ReturnType<typeof buildPurchasePriceHistory>;
};
