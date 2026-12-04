import {
  displayInventoryCategory,
  normalizeInventoryName,
  HOUSEHOLD_CATEGORIES,
} from './normalize-inventory';
import { validateInventoryFields } from './inventory-input';
import { expiryState, type OverviewItem } from './inventory-overview';
import {
  addQuantity,
  compareQuantity,
  divideQuantity,
  exactQuantityText,
  multiplyQuantity,
  parseExactQuantity,
  rational,
  type ExactQuantity,
} from './exact-quantity';

type Amount = { quantity: ExactQuantity; unit: string };
const thousand = rational(BigInt(1000));
function knownAmount(row: Pick<OverviewItem, 'quantity' | 'unit'>): Amount | null {
  const parsed = validateInventoryFields(row);
  if (!parsed.ok || parsed.quantity === null || parsed.unit === null) return null;
  const exact = parseExactQuantity(parsed.quantity);
  if (!exact) return null;
  const unit = parsed.unit;
  return unit === 'kg' || unit === 'l'
    ? { quantity: multiplyQuantity(exact, thousand), unit: unit === 'kg' ? 'g' : 'ml' }
    : { quantity: exact, unit };
}
function formatAmount(amount: Amount): string {
  let { quantity, unit } = amount;
  if ((unit === 'g' || unit === 'ml') && compareQuantity(quantity, thousand) >= 0) {
    quantity = divideQuantity(quantity, thousand);
    unit = unit === 'g' ? 'kg' : 'L';
  }
  return exactQuantityText(quantity).replace('.', ',') + ' ' + (unit === 'unidad' ? 'unid.' : unit);
}
export function friendlyInventoryQuantity(row: Pick<OverviewItem, 'quantity' | 'unit'>): string {
  const amount = knownAmount(row);
  return amount
    ? formatAmount(amount)
    : !row.quantity?.trim()
      ? 'Sin cantidad'
      : 'Cantidad por revisar';
}
export function pantryCategory(row: Pick<OverviewItem, 'ingredient_name' | 'category'>): string {
  return displayInventoryCategory(row.ingredient_name, row.category);
}
export function pantryGroups<T extends OverviewItem>(rows: readonly T[]) {
  const byCategory = new Map<string, Map<string, T[]>>();
  for (const row of rows) {
    const category = pantryCategory(row);
    const key = normalizeInventoryName(row.ingredient_name);
    const byName = byCategory.get(category) ?? new Map<string, T[]>();
    const lots = byName.get(key) ?? [];
    lots.push(row);
    byName.set(key, lots);
    byCategory.set(category, byName);
  }
  const order = (value: string) => {
    const i = HOUSEHOLD_CATEGORIES.findIndex((c) => c === value);
    return i < 0 ? HOUSEHOLD_CATEGORIES.length : i;
  };
  return [...byCategory]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b, 'es'))
    .map(([category, names]) => ({
      category,
      ingredients: [...names]
        .map(([name, lots]) => ({
          key: JSON.stringify([category, name]),
          name: lots[0].ingredient_name,
          lots,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    }));
}
export function pantryStockSummary(rows: readonly OverviewItem[], today: Date) {
  const amounts = new Map<string, ExactQuantity>();
  let expired = 0,
    unknown = 0,
    undated = 0,
    soon = 0;
  for (const row of rows) {
    const expiry = expiryState(row.expiration_date, today);
    if (expiry === 'expired') {
      expired++;
      continue;
    }
    const amount = knownAmount(row);
    if (expiry === 'soon') soon++;
    if (expiry === 'missing') undated++;
    if (!amount || expiry === 'invalid') {
      unknown++;
      continue;
    }
    const previous = amounts.get(amount.unit);
    amounts.set(amount.unit, previous ? addQuantity(previous, amount.quantity) : amount.quantity);
  }
  return {
    text:
      [...amounts].map(([unit, quantity]) => formatAmount({ unit, quantity })).join(' + ') ||
      'Sin cantidad verificada',
    expired,
    unknown,
    undated,
    soon,
  };
}
