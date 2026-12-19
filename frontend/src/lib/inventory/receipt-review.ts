import { currentBudgetPeriods } from './household-budget';
import { isValidInventoryExpirationDate, parseInventoryDecimal } from './inventory-input';
import { normalizeInventoryName } from './normalize-inventory';
import { parsePurchasePrice } from './purchase-price';
import type { ReceiptDraft, ReceiptLine } from './receipt-import';

const validText = (text: string | null) => !!text?.trim() && !/[\u0000-\u001f\u007f]/.test(text);
export function receiptLineIssues(line: ReceiptLine) {
  const qty = parseInventoryDecimal(line.quantity);
  const classified = line.itemKind !== null;
  return {
    name: !validText(line.name) || !normalizeInventoryName(line.name),
    classification: line.itemKind === null,
    quantity:
      classified &&
      (qty === null ||
        qty <= 0 ||
        ((line.unit === 'unidad' || line.unit === 'paquete') && !Number.isInteger(qty))),
    unit: classified && !line.unit,
    amount: !parsePurchasePrice({ amount: line.amount, currency: 'ARS' }),
  };
}
export function receiptReviewIssues(draft: ReceiptDraft, zone: string, now = new Date()) {
  const today = currentBudgetPeriods(zone, now)
    ? new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now)
    : '';
  const fields = {
    merchant: !validText(draft.merchant) || !normalizeInventoryName(draft.merchant ?? ''),
    number: !validText(draft.number),
    date:
      !draft.date ||
      !isValidInventoryExpirationDate(draft.date) ||
      draft.date < '2000-01-01' ||
      draft.date > today ||
      !today,
    currency: !draft.currency,
    total: !parsePurchasePrice({ amount: draft.total, currency: 'ARS' }),
  };
  const lines = draft.lines.map(receiptLineIssues);
  const prices = draft.lines.map((line) =>
    parsePurchasePrice({ amount: line.amount, currency: 'ARS' })
  );
  const total = parsePurchasePrice({ amount: draft.total, currency: 'ARS' });
  const mismatch =
    !!total &&
    prices.every((price) => price !== null) &&
    prices.reduce((sum, price) => sum + BigInt(price!.amount.replace('.', '')), BigInt(0)) !==
      BigInt(total.amount.replace('.', ''));
  const count =
    Object.values(fields).filter(Boolean).length +
    lines.reduce((sum, line) => sum + Object.values(line).filter(Boolean).length, 0);
  return { fields, lines, mismatch, count };
}
