import { parseExplicitQuantity } from '@/lib/inventory/quantity-normalization';
import { baseShoppingAmount, type BaseUnit, type ConsolidatedShoppingProduct } from './consolidate-shopping';

export function validateActualPurchaseQuantity(
  text: string,
  unit: BaseUnit | null,
  minimum: number | null
): string | null {
  if (!text.trim()) return 'Ingresá la cantidad que compraste realmente, con su unidad.';
  const parsed = parseExplicitQuantity(text.trim());
  if (!parsed) return 'Escribí una cantidad positiva y su unidad (por ejemplo, 1.5 kg).';
  const normalized = baseShoppingAmount(parsed.unit, parsed.value);
  if (!normalized || normalized.unit !== unit) {
    return 'La unidad no es compatible con la cantidad necesaria de este producto.';
  }
  if (
    !Number.isFinite(normalized.amount) ||
    normalized.amount <= 0 ||
    normalized.amount > 10_000_000 ||
    ((unit === 'unidad' || unit === 'paquete') && !Number.isInteger(normalized.amount))
  ) {
    return 'Revisá que la cantidad sea válida y, si corresponde, un número entero.';
  }
  if (minimum !== null && normalized.amount < minimum)
    return 'La cantidad comprada no cubre lo necesario. Revisá el valor.';
  return null;
}

/** A draft for the user to accept explicitly; this function never persists a purchase. */
export function suggestedPurchaseDraft(
  product: Pick<ConsolidatedShoppingProduct, 'purchaseQuantity' | 'unit' | 'requiredAmount' | 'needsReview' | 'status'>
): { amount: string; unit: string } | null {
  if (product.status !== 'pending' || product.needsReview || !product.purchaseQuantity || product.requiredAmount === null) return null;
  const parsed = parseExplicitQuantity(product.purchaseQuantity);
  if (!parsed || validateActualPurchaseQuantity(product.purchaseQuantity, product.unit, product.requiredAmount)) return null;
  const base = baseShoppingAmount(parsed.unit, parsed.value);
  if (!base) return null;
  const largerUnit = base.unit === 'g' ? 'kg' : base.unit === 'ml' ? 'l' : null;
  if (largerUnit && base.amount >= 1000) {
    const largerAmount = String(base.amount / 1000);
    const normalized = parseExplicitQuantity(largerAmount + ' ' + largerUnit);
    const converted = normalized && baseShoppingAmount(normalized.unit, normalized.value);
    if (converted?.amount === base.amount && !validateActualPurchaseQuantity(largerAmount + ' ' + largerUnit, product.unit, product.requiredAmount)) {
      return { amount: largerAmount, unit: largerUnit };
    }
  }
  return { amount: String(base.amount), unit: base.unit };
}
