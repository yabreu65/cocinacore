import {
  parsePurchasePrice,
  summarizePurchasePrices,
  type PurchasePrice,
} from '@/lib/inventory/purchase-price';
import { consolidateShoppingItems, type ConsolidatedShoppingProduct } from './consolidate-shopping';
import type { ShoppingItem } from './ShoppingTransferControls';
import { shoppingProductCategory } from './supermarket';
import {
  normalizeInventoryName,
} from '@/lib/inventory/normalize-inventory';

export const isTransferred = (row: ShoppingItem) =>
  Boolean(row.transfer_inventory_item_id || row.transferred_at);
export function shoppingSections(items: readonly ShoppingItem[]) {
  return {
    pending: consolidateShoppingItems(items.filter((row) => row.status === 'pending')),
    purchased: consolidateShoppingItems(
      items.filter((row) => row.status === 'purchased' && !isTransferred(row))
    ),
    transferred: consolidateShoppingItems(
      items.filter((row) => row.status === 'purchased' && isTransferred(row))
    ),
  };
}
export function filterShoppingProducts(
  products: readonly ConsolidatedShoppingProduct[],
  query: string,
  category: string,
  review: boolean
) {
  const term = normalizeInventoryName(query);
  return products.filter(
    (product) =>
      (!term ||
        normalizeInventoryName(product.name).includes(term) ||
        product.rows.some((row) => normalizeInventoryName(row.ingredient_name).includes(term))) &&
      (!category || shoppingProductCategory(product) === category) &&
      (!review || product.needsReview || !product.purchaseQuantity)
  );
}

export function confirmedPurchaseSpend(items: readonly ShoppingItem[]) {
  const receipts = new Map<string, PurchasePrice | null>();
  for (const row of items) {
    if (row.status !== 'purchased' || !isTransferred(row) || !row.transfer_inventory_item_id)
      continue;
    const price = parsePurchasePrice(row.purchase_price);
    const id = row.transfer_inventory_item_id;
    if (!receipts.has(id)) receipts.set(id, price);
    else if (JSON.stringify(receipts.get(id)) !== JSON.stringify(price)) receipts.set(id, null);
  }
  return summarizePurchasePrices([...receipts.values()]);
}
