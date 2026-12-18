import { createHash } from 'node:crypto';
import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import { lockInventorySourceTenant } from '@/lib/db/inventory-source-lock';
import { createInventoryItemInTransaction } from './inventoryRepository';
import {
  detectInventoryCategory,
  normalizeInventoryName,
} from '@/lib/inventory/normalize-inventory';
import { encodePurchasePrice } from '@/lib/inventory/purchase-price';
import { validatePriceReference } from '@/lib/inventory/inventory-price';
import type { ConfirmedReceipt } from '@/lib/inventory/receipt-import';

export class DuplicateReceiptError extends Error {}
const receiptPattern = '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$';
export function receiptIdentity(receipt: Pick<ConfirmedReceipt, 'merchant' | 'number' | 'date'>) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        normalizeInventoryName(receipt.merchant),
        receipt.number.normalize('NFKC').toLowerCase().replace(/\s+/g, ''),
        receipt.date,
      ])
    )
    .digest('hex');
}
export async function isReceiptImported(scope: AuthenticatedDbScope, imageHash: string) {
  return scopedTransaction(scope, async (client) => {
    const result = await client.query(
      "select id from public.inventory_movements where tenant_id=$1 and movement_type='purchase' and source ~ $2 and split_part(source,':',3)=$3 limit 1",
      [scope.tenantId, receiptPattern, imageHash]
    );
    return result.rows.length > 0;
  });
}
export async function confirmReceipt(scope: AuthenticatedDbScope, receipt: ConfirmedReceipt) {
  return scopedTransaction(
    scope,
    async (client) => {
      await lockInventorySourceTenant(client, scope.tenantId);
      const identity = receiptIdentity(receipt);
      const existing = await client.query(
        "select id from public.inventory_movements where tenant_id=$1 and movement_type='purchase' and source ~ $2 and (split_part(source,':',2)=$3 or split_part(source,':',3)=$4) limit 1",
        [scope.tenantId, receiptPattern, identity, receipt.imageHash]
      );
      if (existing.rows.length) throw new DuplicateReceiptError('Duplicate receipt');
      const source = 'receipt_v1:' + identity + ':' + receipt.imageHash;
      const lines = [...receipt.foodLines, ...receipt.householdLines];
      for (const line of lines) {
        const reference = validatePriceReference({
          amount: line.price.amount,
          currency: line.price.currency,
          referenceQuantity: line.quantity,
          referenceUnit: line.unit,
        });
        if (!reference.ok) throw new Error('Invalid price');
        const item = await createInventoryItemInTransaction(client, {
          ...scope,
          ingredientName: line.name,
          normalizedName: line.normalizedName,
          itemKind: line.itemKind,
          category:
            line.itemKind === 'household'
              ? 'Hogar e higiene'
              : detectInventoryCategory(line.name),
          quantity: line.quantity,
          unit: line.unit,
          purchaseLocation: receipt.merchant,
          priceReference: reference.price,
        });
        await client.query(
          "insert into public.inventory_movements (tenant_id,user_id,inventory_item_id,movement_type,quantity,unit,normalized_name,source,notes,created_at) values ($1,$2,$3,'purchase',$4,$5,$6,$7,$8,($9::date::timestamp at time zone $10))",
          [
            scope.tenantId,
            scope.userId,
            item.id,
            line.quantity,
            line.unit,
            line.normalizedName,
            source,
            encodePurchasePrice(line.price),
            receipt.date,
            receipt.timeZone,
          ]
        );
        await client.query(
          "insert into public.shopping_list_items (tenant_id,user_id,source,ingredient_name,quantity,status,transfer_inventory_item_id,transferred_at,item_kind) values ($1,$2,'receipt',$3,$4,'purchased',$5,now(),$6)",
          [
            scope.tenantId,
            scope.userId,
            line.name,
            line.quantity + ' ' + line.unit,
            item.id,
            line.itemKind,
          ]
        );
      }
      return { count: lines.length };
    },
    { isolationLevel: 'read committed' }
  );
}
