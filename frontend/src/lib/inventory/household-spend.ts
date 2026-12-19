import { currentBudgetPeriods, type BudgetPeriod, type BudgetSpend } from './household-budget';
import {
  parsePurchaseMonth,
  summarizeRecordedPurchases,
  type PurchaseMonth,
} from './monthly-purchase-spend';

export type RecordedSpend = ReturnType<typeof summarizeRecordedPurchases>;

export type HouseholdSpend = BudgetSpend & {
  year: BudgetPeriod;
  yearlySpend: RecordedSpend;
};

/** Calendar year containing the household's current local month. */
export function currentYearPeriod(timeZone: unknown, now = new Date()): BudgetPeriod | null {
  const periods = currentBudgetPeriods(timeZone, now);
  if (!periods) return null;
  const year = Number(periods.month.start.slice(0, 4));
  if (!Number.isInteger(year)) return null;
  return { start: `${year}-01-01`, end: `${year + 1}-01-01` };
}

/** Recent local calendar months, newest first, for per-kind spend history. */
export function recentMonths(
  timeZone: unknown,
  count: number,
  now = new Date()
): PurchaseMonth[] | null {
  if (!Number.isInteger(count) || count < 1 || count > 12) return null;
  const periods = currentBudgetPeriods(timeZone, now);
  if (!periods || typeof timeZone !== 'string') return null;
  const cursor = new Date(periods.month.start + 'T00:00:00.000Z');
  if (!Number.isFinite(cursor.getTime())) return null;
  const months: PurchaseMonth[] = [];
  for (let index = 0; index < count; index += 1) {
    const period = parsePurchaseMonth(cursor.toISOString().slice(0, 7), timeZone);
    if (!period) return null;
    months.push(period);
    cursor.setUTCMonth(cursor.getUTCMonth() - 1);
  }
  return months;
}

function cents(amount: string): bigint {
  return BigInt(amount.replace('.', ''));
}

function formatCents(value: bigint): string {
  const negative = value < BigInt(0);
  const absolute = negative ? -value : value;
  return (
    (negative ? '-' : '') +
    (absolute / BigInt(100)).toString() +
    '.' +
    (absolute % BigInt(100)).toString().padStart(2, '0')
  );
}

/**
 * Historical food spend is the general supermarket total minus explicit household
 * purchases. The general total stays the single source for supermarket spending.
 */
export function subtractRecordedSpend(total: RecordedSpend, part: RecordedSpend): RecordedSpend {
  const partByCurrency = new Map(part.subtotals.map((line) => [line.currency, line.amount]));
  const currencies = [
    ...new Set([...total.subtotals, ...part.subtotals].map((line) => line.currency)),
  ];
  const subtotals = currencies
    .map((currency) => ({
      currency,
      amount: formatCents(
        cents(total.subtotals.find((line) => line.currency === currency)?.amount ?? '0.00') -
          cents(partByCurrency.get(currency) ?? '0.00')
      ),
    }))
    .filter((line) => cents(line.amount) !== BigInt(0));
  return {
    total: Math.max(total.total - part.total, 0),
    covered: Math.max(total.covered - part.covered, 0),
    subtotals,
  };
}
