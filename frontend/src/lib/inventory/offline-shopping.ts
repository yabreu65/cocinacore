import { createHash } from 'node:crypto';
import { z } from 'zod';
import { shoppingPurchaseSchema } from './shopping-purchase-schema';
import {
  baseShoppingAmount,
  consolidateShoppingItems,
} from '@/app/shopping-list/consolidate-shopping';
import { suggestedPurchaseDraft } from '@/app/shopping-list/purchase-quantity';
import { estimateSupermarket } from '@/app/shopping-list/supermarket';
import { detectInventoryCategory } from './normalize-inventory';
import { parseExplicitQuantity } from './quantity-normalization';
import { decodePurchasePrice, parsePurchasePrice } from './purchase-price';
import type { ShoppingListItemRow, RecipeInventoryItemRow } from '@/lib/db/types';
import type { ConfirmShoppingProductInput } from '@/lib/db/repositories/shoppingListRepository';

export const OFFLINE_LIST_TTL_MS = 24 * 60 * 60 * 1000;
export function offlineShoppingScope(tenantId: string, userId: string) {
  return createHash('sha256')
    .update(JSON.stringify(['shopping-offline-v1', tenantId, userId]))
    .digest('hex');
}
export const offlineSyncSchema = z
  .object({
    scope: z.string().regex(/^[a-f0-9]{64}$/),
    purchase: shoppingPurchaseSchema,
  })
  .strict();

export function offlineShoppingSnapshot(
  rows: ShoppingListItemRow[],
  references: RecipeInventoryItemRow[],
  scope: string,
  now = Date.now()
) {
  if (rows.length > 500) throw new Error('offline_list_too_large');
  return {
    version: 1,
    scope,
    savedAt: now,
    expiresAt: now + OFFLINE_LIST_TTL_MS,
    products: consolidateShoppingItems(rows).map((p) => ({
      key: p.key,
      name: p.name,
      category: detectInventoryCategory(p.name),
      required: p.required,
      purchase: p.purchase,
      minimum: p.requiredAmount,
      unit: p.unit,
      suggested: p.rows.length <= 250 && p.key.length <= 240 ? suggestedPurchaseDraft(p) : null,
      estimate: estimateSupermarket([p], references).subtotals[0] ?? null,
      rows: p.rows.map((r) => ({
        id: r.id,
        ingredientName: r.ingredient_name,
        quantity: r.quantity,
      })),
    })),
  };
}

// If a response was lost after commit, accept only the exact same complete
// group, linked to one persisted physical purchase with the same amount/price.
// Anything else is a conflict, never a second write or a guessed success.
export function matchesOfflineReplay(
  input: ConfirmShoppingProductInput,
  rows: ShoppingListItemRow[]
): boolean {
  const expected = new Map(input.rows.map((r) => [r.id, r]));
  if (!rows.length || rows.length !== input.rows.length || expected.size !== rows.length)
    return false;
  const lot = rows[0].transfer_inventory_item_id;
  if (
    !lot ||
    rows.some(
      (r) =>
        r.status !== 'purchased' ||
        r.transfer_inventory_item_id !== lot ||
        !r.transferred_at ||
        expected.get(r.id)?.ingredientName !== r.ingredient_name ||
        expected.get(r.id)?.quantity !== r.quantity
    )
  )
    return false;
  const grouped = consolidateShoppingItems(
    rows.map((row) => ({ ...row, status: 'pending' as const }))
  );
  if (grouped.length !== 1 || grouped[0].key !== input.groupKey) return false;
  const actual = parseExplicitQuantity(input.actualQuantity);
  const normalized = actual ? baseShoppingAmount(actual.unit, actual.value) : null;
  if (!normalized) return false;
  const expectedPrice =
    input.purchasePrice === undefined ? null : parsePurchasePrice(input.purchasePrice);
  if (input.purchasePrice !== undefined && !expectedPrice) return false;
  return rows.every(
    (r) =>
      r.purchased_quantity != null &&
      Number(r.purchased_quantity) === normalized.amount &&
      r.purchased_unit === normalized.unit &&
      JSON.stringify(decodePurchasePrice(r.purchase_notes)) === JSON.stringify(expectedPrice)
  );
}
