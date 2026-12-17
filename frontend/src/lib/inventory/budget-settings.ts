import { isInventoryCurrency, type InventoryCurrency } from './inventory-price';
import { parsePurchaseMonth } from './monthly-purchase-spend';
import { parsePurchasePrice } from './purchase-price';

export type BudgetSettings = {
  weekly: string | null;
  monthly: string | null;
  fortnight?: string | null;
  fortnightStart?: string | null;
  currency: InventoryCurrency;
  timeZone: string;
};
export type HouseholdBudget = { settings: BudgetSettings | null; canManage: boolean };

export function parseBudgetSettings(value: unknown): BudgetSettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  const keys = Object.keys(fields).sort().join(',');
  if (keys !== 'currency,monthly,timeZone,weekly' &&
      keys !== 'currency,fortnight,fortnightStart,monthly,timeZone,weekly') return null;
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
  if (week === undefined || month === undefined) return null;
  if (!('fortnight' in fields)) return { weekly: week, monthly: month, currency, timeZone };
  const fortnight = parseLimit(fields.fortnight);
  const fortnightStart = fields.fortnightStart;
  if (fortnight === undefined || (fortnight === null) !== (fortnightStart === null)) return null;
  if (fortnightStart !== null) {
    if (typeof fortnightStart !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fortnightStart)) return null;
    const date = new Date(fortnightStart + 'T00:00:00.000Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== fortnightStart) return null;
  }
  return { weekly: week, monthly: month, currency, timeZone, fortnight, fortnightStart: fortnightStart as string | null };
}
