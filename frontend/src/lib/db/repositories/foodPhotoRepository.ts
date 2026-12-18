import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import { lockInventorySourceTenant } from '@/lib/db/inventory-source-lock';
import { createInventoryItemInTransaction } from './inventoryRepository';
import { ingredientIdentity } from '@/lib/inventory/normalize-inventory';
import type { ConfirmedFoodPhoto } from '@/lib/inventory/food-photo';

export class FoodPhotoConflict extends Error {
  constructor(readonly code: 'duplicate_photo' | 'existing_ingredient') {
    super(code);
  }
}
export async function confirmFoodPhoto(scope: AuthenticatedDbScope, draft: ConfirmedFoodPhoto) {
  return scopedTransaction(
    scope,
    async (client) => {
      await lockInventorySourceTenant(client, scope.tenantId);
      const source = 'food_photo_v1:' + draft.imageHash;
      const prior = await client.query(
        'select id from public.inventory_movements where tenant_id=$1 and source=$2 limit 1',
        [scope.tenantId, source]
      );
      if (prior.rows.length) throw new FoodPhotoConflict('duplicate_photo');
      const existing = await client.query<{ ingredient_name: string }>(
        "select ingredient_name from public.recipe_inventory_items where tenant_id=$1 and archived_at is null and item_kind = 'food'",
        [scope.tenantId]
      );
      const identities = new Set(
        existing.rows.map((row) => ingredientIdentity(row.ingredient_name))
      );
      if (draft.lines.some((row) => identities.has(row.identity) && !row.separateLot))
        throw new FoodPhotoConflict('existing_ingredient');
      for (const row of draft.lines) {
        const item = await createInventoryItemInTransaction(client, {
          ...scope,
          ingredientName: row.name,
          normalizedName: row.normalizedName,
          category: row.category,
          quantity: row.quantity,
          unit: row.unit,
        });
        await client.query(
          "insert into public.inventory_movements (tenant_id,user_id,inventory_item_id,movement_type,quantity,unit,normalized_name,source,notes) values ($1,$2,$3,'manual_adjustment',$4,$5,$6,$7,$8)",
          [
            scope.tenantId,
            scope.userId,
            item.id,
            row.quantity,
            row.unit,
            row.normalizedName,
            source,
            'Ingreso confirmado desde fotografía',
          ]
        );
      }
      return { count: draft.lines.length };
    },
    { isolationLevel: 'read committed' }
  );
}
