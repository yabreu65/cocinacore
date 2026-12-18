import { z } from 'zod';
import { INVENTORY_CURRENCIES, type InventoryCurrency } from './inventory-price';
import { parseInventoryDecimal, isValidInventoryExpirationDate } from './inventory-input';
import { currentBudgetPeriods } from './household-budget';
import { parsePurchasePrice, type PurchasePrice } from './purchase-price';
import { normalizeInventoryName } from './normalize-inventory';

export const RECEIPT_MAX_BYTES = 1800000;
export const RECEIPT_UNITS = ['g', 'kg', 'ml', 'l', 'unidad', 'paquete'] as const;
export type ReceiptUnit = (typeof RECEIPT_UNITS)[number];
export const RECEIPT_MAX_LINES = 60;
export const RECEIPT_ITEM_KINDS = ['food', 'household'] as const;
export type ReceiptItemKind = (typeof RECEIPT_ITEM_KINDS)[number];
export function isReceiptItemKind(value: unknown): value is ReceiptItemKind {
  return typeof value === 'string' && (RECEIPT_ITEM_KINDS as readonly string[]).includes(value);
}

/** Explicit classification payload: null means the user must choose a pantry. */
export interface ReceiptLineClassification {
  itemKind: ReceiptItemKind | null;
}
/** Explicit line payload shared by scan drafts, review UI and confirmation. */
export interface ReceiptLine extends ReceiptLineClassification {
  name: string;
  quantity: string | null;
  unit: ReceiptUnit | null;
  amount: string | null;
  /** Accepted only for legacy drafts; never used as the authoritative pantry. */
  food?: boolean;
}
/** Explicit confirmed line payload written to the selected pantry. */
export interface ConfirmedReceiptLine {
  name: string;
  normalizedName: string;
  itemKind: ReceiptItemKind;
  quantity: string;
  unit: ReceiptUnit;
  price: PurchasePrice;
}
export interface ReceiptDraft {
  merchant: string | null;
  number: string | null;
  date: string | null;
  currency: InventoryCurrency | null;
  total: string | null;
  lines: ReceiptLine[];
}
export interface ConfirmedReceipt {
  merchant: string;
  number: string;
  date: string;
  timeZone: string;
  imageHash: string;
  foodLines: ConfirmedReceiptLine[];
  householdLines: ConfirmedReceiptLine[];
  total: PurchasePrice;
}

export const receiptLineSchema = z
  .object({
    name: z.string().max(200),
    quantity: z.string().max(20).nullable(),
    unit: z.enum(RECEIPT_UNITS).nullable(),
    amount: z.string().max(16).nullable(),
    itemKind: z.enum(RECEIPT_ITEM_KINDS).nullable(),
    food: z.boolean().optional(),
  })
  .strict();
const receiptDraftObjectSchema = z
  .object({
    merchant: z.string().max(200).nullable(),
    number: z.string().max(100).nullable(),
    date: z.string().max(10).nullable(),
    currency: z.enum(INVENTORY_CURRENCIES).nullable(),
    total: z.string().max(16).nullable(),
    lines: z.array(receiptLineSchema).min(1).max(RECEIPT_MAX_LINES),
  })
  .strict();
export const receiptDraftSchema = receiptDraftObjectSchema;
export const receiptConfirmSchema = receiptDraftObjectSchema
  .extend({
    imageHash: z.string().regex(/^[a-f0-9]{64}$/),
    timeZone: z.string().max(80),
    reviewed: z.literal(true),
  })
  .strict();

export function validateReceipt(
  raw: unknown,
  now = new Date()
): { ok: true; receipt: ConfirmedReceipt } | { ok: false; error: string } {
  const parsed = receiptConfirmSchema.safeParse(raw);
  if (!parsed.success)
    return { ok: false as const, error: 'Revisa todos los campos de la factura.' };
  const d = parsed.data;
  const merchant = d.merchant?.trim(),
    number = d.number?.trim(),
    date = d.date;
  const zone = currentBudgetPeriods(d.timeZone, now);
  const today = zone
    ? new Intl.DateTimeFormat('en-CA', {
        timeZone: d.timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now)
    : '';
  if (
    !merchant ||
    !normalizeInventoryName(merchant) ||
    !number ||
    /[\u0000-\u001f\u007f]/.test(merchant + number) ||
    !date ||
    !isValidInventoryExpirationDate(date) ||
    date < '2000-01-01' ||
    date > today ||
    !zone ||
    !d.currency
  )
    return {
      ok: false as const,
      error:
        'Confirma comercio, número completo, fecha de compra y moneda. No se admiten fechas futuras.',
    };
  const total = parsePurchasePrice({ amount: d.total, currency: d.currency });
  if (!total) return { ok: false as const, error: 'Confirma el total pagado.' };
  let sum = BigInt(0);
  const foodLines: ConfirmedReceiptLine[] = [];
  const householdLines: ConfirmedReceiptLine[] = [];
  for (const line of d.lines) {
    const name = line.name.trim(),
      normalizedName = normalizeInventoryName(name);
    const price = parsePurchasePrice({ amount: line.amount, currency: d.currency });
    if (!name || /[\u0000-\u001f\u007f]/.test(name) || !normalizedName || !price)
      return {
        ok: false as const,
        error: 'Cada línea necesita descripción e importe final.',
      };
    sum += BigInt(price.amount.replace('.', ''));
    if (line.itemKind === null)
      return {
        ok: false as const,
        error:
          'Confirma la clasificación de cada producto como alimento o producto del hogar antes de continuar.',
      };
    const qty = parseInventoryDecimal(line.quantity);
    if (
      qty === null ||
      qty <= 0 ||
      !line.unit ||
      ((line.unit === 'unidad' || line.unit === 'paquete') && !Number.isInteger(qty))
    )
      return {
        ok: false as const,
        error:
          'Confirma la cantidad y unidad de cada producto. No se permiten cantidades estimadas.',
      };
    const confirmedLine: ConfirmedReceiptLine = {
      name,
      normalizedName,
      itemKind: line.itemKind,
      quantity: String(qty),
      unit: line.unit,
      price,
    };
    if (line.itemKind === 'household') householdLines.push(confirmedLine);
    else foodLines.push(confirmedLine);
  }
  if (!foodLines.length && !householdLines.length)
    return { ok: false as const, error: 'Agrega al menos un producto.' };
  if (sum !== BigInt(total.amount.replace('.', '')))
    return {
      ok: false as const,
      error:
        'Los importes no coinciden con el total. Distribuye los descuentos y revisa cada línea.',
    };
  return {
    ok: true as const,
    receipt: {
      merchant,
      number,
      date,
      timeZone: d.timeZone,
      imageHash: d.imageHash,
      foodLines,
      householdLines,
      total,
    },
  };
}
export type ConfirmedReceiptResult = Extract<
  ReturnType<typeof validateReceipt>,
  { ok: true }
>['receipt'];
