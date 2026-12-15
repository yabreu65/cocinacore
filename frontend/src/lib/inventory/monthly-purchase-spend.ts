import { decodePurchasePrice, summarizePurchasePrices } from './purchase-price';

export type PurchaseMonth = Readonly<{
  month: string;
  start: string;
  end: string;
  timeZone: string;
}>;

export function parsePurchaseMonth(month: unknown, timeZone: unknown): PurchaseMonth | null {
  if (typeof month !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return null;
  if (
    typeof timeZone !== 'string' ||
    timeZone.length > 80 ||
    !/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)+)$/.test(timeZone)
  )
    return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone });
  } catch {
    return null;
  }
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5));
  const end =
    index === 12 ? `${year + 1}-01-01` : `${year}-${String(index + 1).padStart(2, '0')}-01`;
  return { month, start: month + '-01', end, timeZone };
}

/** The caller reads unique physical purchase movement rows, never shopping-list projections. */
export function summarizeRecordedPurchases(rows: readonly { notes: string | null }[]) {
  return summarizePurchasePrices(rows.map((row) => decodePurchasePrice(row.notes)));
}

export type MonthlyPurchaseSpend = ReturnType<typeof summarizeRecordedPurchases> & {
  month: string;
  timeZone: string;
};
