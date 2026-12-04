import { isInventoryCurrency, type InventoryCurrency } from './inventory-price';

export type PurchasePrice = { amount: string; currency: InventoryCurrency };
export type PurchasePriceDraft = { amount: string; currency: string };
const PREFIX = 'shopping_purchase_v1:';

/** Amount paid for the entire physical purchase, never a unit price. */
export function parsePurchasePrice(input: unknown): PurchasePrice | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const { amount, currency } = input as Partial<PurchasePriceDraft>;
  if (
    Object.keys(input).length !== 2 ||
    typeof amount !== 'string' ||
    !/^\d{1,8}(?:[.,]\d{1,2})?$/.test(amount.trim()) ||
    !isInventoryCurrency(currency)
  )
    return null;
  const [whole, fraction = ''] = amount.trim().replace(',', '.').split('.');
  return { amount: BigInt(whole).toString() + '.' + fraction.padEnd(2, '0'), currency };
}
export function encodePurchasePrice(price: PurchasePrice): string {
  const valid = parsePurchasePrice(price);
  if (!valid) throw new Error('Precio de compra inválido.');
  return PREFIX + JSON.stringify(valid);
}
export function decodePurchasePrice(notes: unknown): PurchasePrice | null {
  if (typeof notes !== 'string' || !notes.startsWith(PREFIX) || notes.length > 160) return null;
  try {
    return parsePurchasePrice(JSON.parse(notes.slice(PREFIX.length)));
  } catch {
    return null;
  }
}
export function purchasePriceDraft(
  draft: PurchasePriceDraft | undefined
): { ok: true; price: PurchasePrice | undefined } | { ok: false; error: string } {
  if (!draft || (!draft.amount.trim() && !draft.currency)) return { ok: true, price: undefined };
  const price = parsePurchasePrice(draft);
  return price
    ? { ok: true, price }
    : { ok: false, error: 'Ingresá el importe total y seleccioná la moneda, o dejá ambos vacíos.' };
}
export function summarizePurchasePrices(prices: readonly (PurchasePrice | null)[]) {
  const totals = new Map<InventoryCurrency, bigint>();
  let covered = 0;
  for (const candidate of prices) {
    const price = parsePurchasePrice(candidate);
    if (!price) continue;
    covered++;
    const cents = BigInt(price.amount.replace('.', ''));
    totals.set(price.currency, (totals.get(price.currency) ?? BigInt(0)) + cents);
  }
  return {
    covered,
    total: prices.length,
    subtotals: [...totals].map(([currency, cents]) => ({
      currency,
      amount:
        (cents / BigInt(100)).toString() + '.' + (cents % BigInt(100)).toString().padStart(2, '0'),
    })),
  };
}
