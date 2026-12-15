import { isInventoryCurrency, type InventoryCurrency } from './inventory-price';
import { parsePurchaseMonth } from './monthly-purchase-spend';
import { parsePurchasePrice } from './purchase-price';

export type BudgetSettings = {
  weekly: string | null;
  monthly: string | null;
  currency: InventoryCurrency;
  timeZone: string;
};
export type HouseholdBudget = { settings: BudgetSettings | null; canManage: boolean };

export function parseBudgetSettings(value: unknown): BudgetSettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).sort().join(',') !== 'currency,monthly,timeZone,weekly') return null;
  const { currency, timeZone, weekly, monthly } = fields;
  if (
    !isInventoryCurrency(currency) ||
    typeof timeZone !== 'string' ||
    !parsePurchaseMonth('2026-01', timeZone)
  )
    return null;
  function parseLimit(raw: unknown): string | null | undefined {
    if (raw === null) return null;
    const price = parsePurchasePrice({ amount: raw, currency });
    if (!price || (currency === 'CLP' && !price.amount.endsWith('.00'))) return undefined;
    return price.amount;
  }
  const week = parseLimit(weekly);
  const month = parseLimit(monthly);
  return week === undefined || month === undefined
    ? null
    : { weekly: week, monthly: month, currency, timeZone };
}
