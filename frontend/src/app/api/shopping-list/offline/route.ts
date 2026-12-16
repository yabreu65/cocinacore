import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import {
  listShoppingListItems,
  confirmShoppingProductPurchase,
  ShoppingGroupPurchaseError,
} from '@/lib/db/repositories/shoppingListRepository';
import { listInventoryItemsScoped } from '@/lib/db/repositories/inventoryRepository';
import {
  offlineShoppingScope,
  offlineShoppingSnapshot,
  offlineSyncSchema,
  matchesOfflineReplay,
} from '@/lib/inventory/offline-shopping';
import { parsePurchasePrice } from '@/lib/inventory/purchase-price';
import { serverLogger } from '@/lib/serverLogger';

const headers = { 'Cache-Control': 'private, no-store' };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });
async function scopeFor(request: NextRequest) {
  const user = await requireUser(request, 'Unauthorized');
  if (!user.tenant) throw new Error('Unauthorized');
  return { tenantId: user.tenant.tenantId, userId: user.id };
}
export async function GET(request: NextRequest) {
  try {
    const scope = await scopeFor(request);
    const rows = await listShoppingListItems(
      scope.tenantId,
      scope.userId,
      { status: 'pending' },
      501,
      scope
    );
    if (rows.length > 500)
      return json(
        {
          error:
            'La lista supera 500 artículos. Reduce los pendientes antes de preparar el modo sin conexión.',
        },
        422
      );
    const references = await listInventoryItemsScoped(scope);
    return json(
      offlineShoppingSnapshot(rows, references, offlineShoppingScope(scope.tenantId, scope.userId))
    );
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized')
      return json({ error: 'Inicia sesión para preparar tus compras.' }, 401);
    serverLogger.warn('offline_shopping_snapshot_failed', { code: 'internal_error' });
    return json({ error: 'No se pudo preparar la lista sin conexión.' }, 503);
  }
}
export async function POST(request: NextRequest) {
  try {
    const scope = await scopeFor(request);
    const parsed = offlineSyncSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Compra sin conexión inválida.' }, 400);
    if (parsed.data.scope !== offlineShoppingScope(scope.tenantId, scope.userId))
      return json({ error: 'La lista pertenece a otra sesión o familia.' }, 403);
    const { purchasePrice, ...purchase } = parsed.data.purchase;
    const price = purchasePrice === undefined ? undefined : parsePurchasePrice(purchasePrice);
    if (purchasePrice !== undefined && !price)
      return json({ error: 'Revisa el precio y la moneda.' }, 400);
    const input = { ...scope, ...purchase, ...(price ? { purchasePrice: price } : {}) };
    try {
      await confirmShoppingProductPurchase(input);
      return json({ status: 'confirmed' });
    } catch (error) {
      if (!(error instanceof ShoppingGroupPurchaseError)) throw error;
      if (error.code === 'stale') {
        const purchased = await listShoppingListItems(
          scope.tenantId,
          scope.userId,
          { status: 'purchased' },
          undefined,
          scope
        );
        const first = purchased.find((r) => r.id === input.rows[0].id);
        if (
          first?.transfer_inventory_item_id &&
          matchesOfflineReplay(
            input,
            purchased.filter(
              (r) => r.transfer_inventory_item_id === first.transfer_inventory_item_id
            )
          )
        )
          return json({ status: 'already_confirmed' });
      }
      return json(
        {
          error:
            'La lista cambió o la cantidad no es válida. Revisa la compra en la lista en línea antes de registrarla nuevamente.',
          code: error.code,
        },
        409
      );
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized')
      return json({ error: 'Vuelve a iniciar sesión.' }, 401);
    serverLogger.warn('offline_shopping_sync_failed', { code: 'internal_error' });
    return json({ error: 'No se pudo verificar la compra. Se conservará para reintentar.' }, 503);
  }
}
