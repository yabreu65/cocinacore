import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import { lockInventorySourceTenant } from '@/lib/db/inventory-source-lock';
import type { ShoppingListItemRow } from '@/lib/db/types';
import type { DbTransactionClient } from '@/lib/db/transaction-client';
import {
  buildReplenishment,
  type ReplenishmentStock,
  type ReplenishmentShopping,
} from '@/lib/inventory/replenishment';
import { getLocalDateInTimeZone } from '@/lib/meal-planner/structured-plan';

async function load(client: DbTransactionClient, scope: AuthenticatedDbScope, zone: string) {
  const today = getLocalDateInTimeZone(new Date(), zone);
  if (!today) throw new Error('Invalid date');
  const stock = await client.query<ReplenishmentStock>(
    `select ingredient_name,quantity,unit,low_stock_threshold,expiration_date
    from public.recipe_inventory_items where tenant_id=$1 and archived_at is null and item_kind = 'food' order by id limit 501`,
    [scope.tenantId]
  );
  const shopping = await client.query<ReplenishmentShopping>(
    `select ingredient_name,status,transfer_inventory_item_id,transferred_at from public.shopping_list_items
    where tenant_id=$1 and user_id=$2 and item_kind = 'food' and (status='pending' or (status='purchased' and transfer_inventory_item_id is null and transferred_at is null)) limit 501`,
    [scope.tenantId, scope.userId]
  );
  if (stock.rows.length > 500 || shopping.rows.length > 500)
    throw new Error('Replenishment limit exceeded');
  return buildReplenishment(stock.rows, shopping.rows, today);
}
export async function readReplenishment(scope: AuthenticatedDbScope, zone: string) {
  return scopedTransaction(
    scope,
    async (client) => {
      await lockInventorySourceTenant(client, scope.tenantId);
      return load(client, scope, zone);
    },
    { isolationLevel: 'read committed' }
  );
}
export async function confirmReplenishment(
  scope: AuthenticatedDbScope,
  zone: string,
  key: string,
  quantity: string,
  unit: string
) {
  return scopedTransaction(
    scope,
    async (client) => {
      await lockInventorySourceTenant(client, scope.tenantId);
      const candidate = (await load(client, scope, zone)).find(
        (item) =>
          item.key === key &&
          item.status === 'buy' &&
          item.quantity === quantity &&
          item.unit === unit
      );
      if (!candidate) return null;
      const inserted = await client.query<ShoppingListItemRow>(
        `insert into public.shopping_list_items (tenant_id,user_id,source,ingredient_name,quantity)
      values ($1,$2,'replenishment',$3,$4) returning *`,
        [scope.tenantId, scope.userId, candidate.name, `${candidate.quantity} ${candidate.unit}`]
      );
      const row = inserted.rows[0];
      if (!row) throw new Error('Insert failed');
      return {
        id: row.id,
        source: row.source,
        ingredient_name: row.ingredient_name,
        quantity: row.quantity,
        status: row.status,
        transfer_inventory_item_id: row.transfer_inventory_item_id,
        transferred_at: row.transferred_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    },
    { isolationLevel: 'read committed' }
  );
}
