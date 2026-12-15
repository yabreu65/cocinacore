import { currentBudgetPeriods } from './household-budget';
import { parsePurchaseMonth, type MonthlyPurchaseSpend } from './monthly-purchase-spend';

export function closedComparisonMonths(timeZone: string, now = new Date()) {
  const periods = currentBudgetPeriods(timeZone, now);
  if (!periods) return null;
  const start = new Date(periods.month.start + 'T00:00:00Z');
  start.setUTCMonth(start.getUTCMonth() - 1);
  const latest = parsePurchaseMonth(start.toISOString().slice(0, 7), timeZone);
  start.setUTCMonth(start.getUTCMonth() - 1);
  const previous = parsePurchaseMonth(start.toISOString().slice(0, 7), timeZone);
  return latest && previous ? { latest, previous } : null;
}
function cents(amount: string) {
  return BigInt(amount.replace('.', ''));
}
function signedMoney(value: bigint) {
  const abs = value < BigInt(0) ? -value : value;
  return (
    (value < BigInt(0) ? '-' : '') +
    (abs / BigInt(100)).toString() +
    '.' +
    (abs % BigInt(100)).toString().padStart(2, '0')
  );
}
export function compareClosedSpending(
  latest: MonthlyPurchaseSpend,
  previous: MonthlyPurchaseSpend
) {
  const currencies = [
    ...new Set([...latest.subtotals, ...previous.subtotals].map((line) => line.currency)),
  ].sort();
  const complete =
    latest.total > 0 &&
    previous.total > 0 &&
    latest.covered === latest.total &&
    previous.covered === previous.total;
  return {
    latest,
    previous,
    comparisons: currencies.map((currency) => {
      const current = latest.subtotals.find((line) => line.currency === currency)?.amount ?? null;
      const prior = previous.subtotals.find((line) => line.currency === currency)?.amount ?? null;
      const difference =
        complete && current !== null && prior !== null ? cents(current) - cents(prior) : null;
      const base = prior === null ? BigInt(0) : cents(prior);
      const abs =
        difference === null ? BigInt(0) : difference < BigInt(0) ? -difference : difference;
      const tenths =
        difference !== null && base > BigInt(0)
          ? (abs * BigInt(2000) + base) / (base * BigInt(2))
          : null;
      return {
        currency,
        current,
        prior,
        difference: difference === null ? null : signedMoney(difference),
        percent:
          tenths === null
            ? null
            : (difference! < BigInt(0) && tenths > BigInt(0) ? '-' : '') +
              (tenths / BigInt(10)).toString() +
              '.' +
              (tenths % BigInt(10)).toString(),
      };
    }),
  };
}
export type SavingsIndicators = ReturnType<typeof compareClosedSpending>;
