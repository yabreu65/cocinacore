import { purchasePriceDraft, type PurchasePrice, type PurchasePriceDraft } from '@/lib/inventory/purchase-price';
import { INVENTORY_CATEGORIES } from '@/lib/inventory/inventory-input';
import { detectInventoryCategory, normalizeInventoryName } from '@/lib/inventory/normalize-inventory';
import { calculateInventoryCost, readInventoryPrice, roundInventoryCost, type ExactInventoryCost, type InventoryCurrency, type StoredInventoryPrice } from '@/lib/inventory/inventory-price';
import { addCost } from '@/lib/inventory/exact-inventory-cost';
import { parseExplicitQuantity } from '@/lib/inventory/quantity-normalization';
import type { ConsolidatedShoppingProduct } from './consolidate-shopping';
import { validateActualPurchaseQuantity } from './purchase-quantity';

export type PurchaseDraft = { amount: string; unit: string; paid?:PurchasePriceDraft };
export type BatchPurchase = { product: ConsolidatedShoppingProduct; actualQuantity: string; purchasePrice?:PurchasePrice };
export const MAX_BATCH_PRODUCTS = 100;

export function shoppingProductCategory(product: ConsolidatedShoppingProduct): string {
  return product.itemKind === 'household' ? 'Hogar e higiene' : detectInventoryCategory(product.name);
}

export function supermarketGroups(products: readonly ConsolidatedShoppingProduct[]) {
  return [...INVENTORY_CATEGORIES, 'Hogar e higiene'].map((category) => ({
    category, products: products.filter((product) => shoppingProductCategory(product) === category),
  })).filter((group) => group.products.length > 0);
}

export function buildSupermarketBatch(products: readonly ConsolidatedShoppingProduct[], drafts: Readonly<Record<string, PurchaseDraft>>) {
  const entries: BatchPurchase[] = [];
  for (const product of products) {
    const draft = drafts[product.key];
    if (!draft) continue;
    const actualQuantity = draft.amount.trim() + ' ' + draft.unit;
    if (product.status !== 'pending' || product.needsReview || !product.purchaseQuantity || product.rows.length > 250 ||
        validateActualPurchaseQuantity(actualQuantity, product.unit, product.requiredAmount)) {
      return { ok: false as const, error: 'Revisá la cantidad de ' + product.name + '.' };
    }
    const paid=purchasePriceDraft(draft.paid);
    if(!paid.ok)return {ok:false as const,error:product.name+": "+paid.error};
    entries.push({ product, actualQuantity, ...(paid.price?{purchasePrice:paid.price}:{}) });
  }
  if (!entries.length || entries.length !== Object.keys(drafts).length || entries.length > MAX_BATCH_PRODUCTS)
    return { ok: false as const, error: 'Elegí entre 1 y ' + MAX_BATCH_PRODUCTS + ' productos pendientes con cantidades revisadas.' };
  return { ok: true as const, entries };
}

export function estimateSupermarket(products: readonly ConsolidatedShoppingProduct[], references: readonly (StoredInventoryPrice & { ingredient_name: string })[]) {
  const totals = new Map<InventoryCurrency, ExactInventoryCost>();
  let covered = 0;
  for (const product of products) {
    if (product.needsReview || !product.purchaseQuantity) continue;
    const amount = parseExplicitQuantity(product.purchaseQuantity);
    if (!amount) continue;
    // Exact name only; no guessing equivalent products, price basis or currency.
    const matches = references.filter((row) => normalizeInventoryName(row.ingredient_name) === normalizeInventoryName(product.name) &&
      (('item_kind' in row && row.item_kind === 'household') ? 'household' : 'food') === product.itemKind);
    if (matches.length !== 1) continue;
    const price = readInventoryPrice(matches[0]);
    if (price.status !== 'known') continue;
    const estimate = calculateInventoryCost({ quantity: amount.value, unit: amount.unit, price: price.price });
    if (estimate.status !== 'known') continue;
    const previous = totals.get(estimate.cost.currency);
    totals.set(estimate.cost.currency, previous ? addCost(previous, estimate.cost) : estimate.cost);
    covered++;
  }
  return { covered, total: products.length, subtotals: [...totals].map(([currency, cost]) => ({ currency, amount: roundInventoryCost(cost) })) };
}
