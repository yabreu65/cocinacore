import { z } from 'zod';
import { INVENTORY_CURRENCIES } from './inventory-price';
import { parseInventoryDecimal, isValidInventoryExpirationDate } from './inventory-input';
import { currentBudgetPeriods } from './household-budget';
import { parsePurchasePrice } from './purchase-price';
import { normalizeInventoryName } from './normalize-inventory';

export const RECEIPT_MAX_BYTES = 1800000;
export const RECEIPT_UNITS = ['g', 'kg', 'ml', 'l', 'unidad', 'paquete'] as const;
export const RECEIPT_MAX_LINES = 60;
export const receiptLineSchema = z
  .object({
    name: z.string().max(200),
    quantity: z.string().max(20).nullable(),
    unit: z.enum(RECEIPT_UNITS).nullable(),
    amount: z.string().max(16).nullable(),
    food: z.boolean(),
  })
  .strict();
export const receiptDraftSchema = z
  .object({
    merchant: z.string().max(200).nullable(),
    number: z.string().max(100).nullable(),
    date: z.string().max(10).nullable(),
    currency: z.enum(INVENTORY_CURRENCIES).nullable(),
    total: z.string().max(16).nullable(),
    lines: z.array(receiptLineSchema).min(1).max(RECEIPT_MAX_LINES),
  })
  .strict();
export type ReceiptDraft = z.infer<typeof receiptDraftSchema>;
export const receiptConfirmSchema = receiptDraftSchema
  .extend({
    imageHash: z.string().regex(/^[a-f0-9]{64}$/),
    timeZone: z.string().max(80),
    reviewed: z.literal(true),
  })
  .strict();

export function validateReceipt(raw: unknown, now = new Date()) {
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
  const foodLines = [];
  for (const line of d.lines) {
    const name = line.name.trim(),
      normalizedName = normalizeInventoryName(name);
    const price = parsePurchasePrice({ amount: line.amount, currency: d.currency });
    if (!name || /[\u0000-\u001f\u007f]/.test(name) || !normalizedName || !price)
      return {
        ok: false as const,
        error: 'Cada línea necesita descripción e importe final, incluso las excluidas.',
      };
    sum += BigInt(price.amount.replace('.', ''));
    if (!line.food) continue;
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
          'Confirma la cantidad y unidad de cada alimento. No se permiten cantidades estimadas.',
      };
    foodLines.push({ name, normalizedName, quantity: String(qty), unit: line.unit, price });
  }
  if (!foodLines.length) return { ok: false as const, error: 'Selecciona al menos un alimento.' };
  if (sum !== BigInt(total.amount.replace('.', '')))
    return {
      ok: false as const,
      error:
        'Los importes no coinciden con el total. Distribuye los descuentos y revisa las líneas excluidas.',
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
      total,
    },
  };
}
export type ConfirmedReceipt = Extract<ReturnType<typeof validateReceipt>, { ok: true }>['receipt'];
