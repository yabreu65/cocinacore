import { parsePurchaseMonth, summarizeRecordedPurchases } from './monthly-purchase-spend';
import { parsePurchasePrice } from './purchase-price';
import type { InventoryCurrency } from './inventory-price';

export type BudgetPeriod = { start: string; end: string };
export type BudgetPeriods = { timeZone: string; week: BudgetPeriod; month: BudgetPeriod };
type RecordedSpend = ReturnType<typeof summarizeRecordedPurchases>;
export type BudgetSpend = BudgetPeriods & {
  weeklySpend: RecordedSpend;
  monthlySpend: RecordedSpend;
  fortnight?: BudgetPeriod | null;
  fortnightSpend?: RecordedSpend | null;
};

const dateText = (date: Date) => date.toISOString().slice(0, 10);
function shiftDate(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86400000);
}

/** UTC is used only to manipulate calendar labels, never to define local midnight. */
export function currentBudgetPeriods(timeZone: unknown, now = new Date()): BudgetPeriods | null {
  if (
    !Number.isFinite(now.getTime()) ||
    !parsePurchaseMonth('2026-01', timeZone) ||
    typeof timeZone !== 'string'
  )
    return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const field = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  const year = field('year');
  const month = field('month');
  const day = field('day');
  if (!year || !month || !day) return null;
  const monthly = parsePurchaseMonth(`${year}-${month}`, timeZone);
  if (!monthly) return null;
  const localDate = new Date(`${year}-${month}-${day}T00:00:00.000Z`);
  const monday = shiftDate(localDate, -((localDate.getUTCDay() + 6) % 7));
  return {
    timeZone,
    week: { start: dateText(monday), end: dateText(shiftDate(monday, 7)) },
    month: { start: monthly.start, end: monthly.end },
  };
}

function centsText(value: bigint): string {
  const negative = value < BigInt(0);
  const abs = negative ? -value : value;
  return (
    (negative ? '-' : '') +
    (abs / BigInt(100)).toString() +
    '.' +
    (abs % BigInt(100)).toString().padStart(2, '0')
  );
}

/** Limits are draft values; absence is not a zero budget. Never combine currencies. */
export function compareBudget(amount: string, currency: InventoryCurrency, spend: RecordedSpend) {
  const limit = parsePurchasePrice({ amount, currency });
  if (!limit || (currency === 'CLP' && !limit.amount.endsWith('.00'))) return null;
  const recorded = spend.subtotals.find((line) => line.currency === currency)?.amount ?? '0.00';
  const remainder = BigInt(limit.amount.replace('.', '')) - BigInt(recorded.replace('.', ''));
  return {
    limit: limit.amount,
    spent: recorded,
    remaining: centsText(remainder),
    exceeded: remainder < BigInt(0),
    unknownCount: spend.total - spend.covered,
    otherCurrencies: spend.subtotals.filter((line) => line.currency !== currency),
  };
}

export function hasIncompleteBudgetSpend(comparison: {
  unknownCount: number;
  otherCurrencies: readonly unknown[];
}): boolean {
  return comparison.unknownCount > 0 || comparison.otherCurrencies.length > 0;
}

/**
 * A family chooses the first local calendar day. Each period is exactly
 * fourteen calendar days; end is exclusive. Dates before the anchor have
 * no period, so purchases are not assigned to an unconfigured interval.
 */
export function currentFortnightPeriod(
  timeZone: unknown,
  anchor: unknown,
  now = new Date()
): BudgetPeriod | null {
  if (
    typeof timeZone !== 'string' ||
    typeof anchor !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(anchor) ||
    !currentBudgetPeriods(timeZone, now)
  ) return null;

  const anchorDate = new Date(anchor + 'T00:00:00.000Z');
  if (!Number.isFinite(anchorDate.getTime()) || dateText(anchorDate) !== anchor) return null;

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  const year = value('year');
  const month = value('month');
  const day = value('day');
  if (!year || !month || !day) return null;
  const today = new Date(`${year}-${month}-${day}T00:00:00.000Z`);
  const elapsed = Math.floor((today.getTime() - anchorDate.getTime()) / 86400000);
  if (!Number.isFinite(elapsed) || elapsed < 0) return null;
  const start = shiftDate(anchorDate, Math.floor(elapsed / 14) * 14);
  const end = shiftDate(start, 14);
  if (!Number.isFinite(end.getTime())) return null;
  const startText = dateText(start);
  const endText = dateText(end);
  return /^\d{4}-\d{2}-\d{2}$/.test(startText) && /^\d{4}-\d{2}-\d{2}$/.test(endText)
    ? { start: startText, end: endText }
    : null;
}
