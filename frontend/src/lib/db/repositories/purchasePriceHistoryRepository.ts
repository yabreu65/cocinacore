import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import {
  buildPurchasePriceHistory,
  parseHistoryIngredient,
  type PurchaseHistoryRow,
  type PurchasePriceHistory,
} from '@/lib/inventory/purchase-price-history';

const HISTORY_LIMIT = 50;

export async function readPurchasePriceHistory(
  scope: AuthenticatedDbScope,
  ingredient: string
): Promise<PurchasePriceHistory> {
  const normalized = parseHistoryIngredient(ingredient);
  if (!normalized) throw new Error('Invalid history ingredient');
  return scopedTransaction(scope, async (client) => {
    const result = await client.query<PurchaseHistoryRow>(
      `select m.id, m.created_at, trim_scale(m.quantity)::text as quantity, m.unit, m.notes
       from public.inventory_movements m
       where m.tenant_id = $1 and m.normalized_name = $2
         and m.movement_type = 'purchase' and (m.source = 'shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')
       order by m.created_at desc, m.id desc
       limit $3`,
      [scope.tenantId, normalized, HISTORY_LIMIT + 1]
    );
    return {
      ingredient: normalized,
      truncated: result.rows.length > HISTORY_LIMIT,
      entries: buildPurchasePriceHistory(result.rows.slice(0, HISTORY_LIMIT)),
    };
  });
}
