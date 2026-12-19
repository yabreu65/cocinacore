import { describe, it, expect } from 'vitest';
import {
  offlineShoppingScope,
  offlineShoppingSnapshot,
  offlineSyncSchema,
  matchesOfflineReplay,
  OFFLINE_LIST_TTL_MS,
} from './offline-shopping';
import type { ShoppingListItemRow } from '@/lib/db/types';
import { encodePurchasePrice } from './purchase-price';
const id = '00000000-0000-4000-8000-000000000001';
const row: ShoppingListItemRow = {
  id,
  tenant_id: 'tenant',
  user_id: 'user',
  source: 'manual',
  premium_recipe_id: null,
  ingredient_name: 'Arroz',
  quantity: '500 g',
  status: 'pending',
  transfer_inventory_item_id: null,
  transferred_at: null,
  created_at: '2026-12-15T00:00:00Z',
  updated_at: '2026-12-15T00:00:00Z',
};
const scope = offlineShoppingScope('tenant', 'user');
const purchase = {
  groupKey: 'pending:arroz',
  rows: [{ id, ingredientName: 'Arroz', quantity: '500 g' }],
  actualQuantity: '1 kg',
  purchasePrice: { amount: '2000.00', currency: 'ARS' as const },
};
const input = { ...purchase, tenantId: 'tenant', userId: 'user' };
const registered: ShoppingListItemRow = {
  ...row,
  status: 'purchased',
  transfer_inventory_item_id: 'lot',
  transferred_at: '2026-12-15T00:00:00Z',
  purchased_quantity: '1000',
  purchased_unit: 'g',
  purchase_notes: encodePurchasePrice(purchase.purchasePrice),
};
describe('offline shopping', () => {
  it('scopes each user and family', () => {
    expect(scope).toMatch(/^[a-f0-9]{64}$/);
    expect(offlineShoppingScope('tenant', 'other')).not.toBe(scope);
    expect(offlineShoppingScope('other', 'user')).not.toBe(scope);
  });
  it('minimizes stored rows and expires after 24 hours', () => {
    const s = offlineShoppingSnapshot([row], [], scope, 10);
    expect(s.expiresAt).toBe(10 + OFFLINE_LIST_TTL_MS);
    expect(s.products[0]).toMatchObject({
      key: 'pending:arroz',
      suggested: { amount: '1', unit: 'kg' },
      rows: purchase.rows,
    });
    expect(JSON.stringify(s)).not.toContain('tenant_id');
    expect(JSON.stringify(s)).not.toContain('user_id');
  });
  it('keeps household items separate in the offline list and preserves replay identity', () => {
    const household = { ...row, id: '00000000-0000-4000-8000-000000000002', item_kind: 'household' as const, ingredient_name: 'Arroz', quantity: '1 unidad' };
    const snapshot = offlineShoppingSnapshot([row, household], [], scope);
    expect(snapshot.products).toHaveLength(2);
    expect(snapshot.products[1].category).toBe('Hogar e higiene');
    expect(snapshot.products[1].key).not.toBe(snapshot.products[0].key);
    const householdPurchase = { groupKey: snapshot.products[1].key, rows: snapshot.products[1].rows, actualQuantity: '1 unidad' };
    expect(offlineSyncSchema.safeParse({ scope, purchase: householdPurchase }).success).toBe(true);
    expect(matchesOfflineReplay({ ...householdPurchase, tenantId: 'tenant', userId: 'user' }, [{ ...household, status: 'purchased', transfer_inventory_item_id: 'home-lot', transferred_at: '2026-12-15T00:00:00Z', purchased_quantity: '1', purchased_unit: 'unidad', purchase_notes: null }])).toBe(true);
  });
  it('does not invent ambiguous quantities', () =>
    expect(
      offlineShoppingSnapshot([{ ...row, quantity: null }], [], scope).products[0].suggested
    ).toBeNull());
  it('bounds snapshot size', () =>
    expect(() =>
      offlineShoppingSnapshot(Array<ShoppingListItemRow>(501).fill(row), [], scope)
    ).toThrow());
  it('validates a strict authenticated-scope payload', () => {
    expect(offlineSyncSchema.safeParse({ scope, purchase }).success).toBe(true);
    expect(offlineSyncSchema.safeParse({ scope, purchase, tenantId: 'another' }).success).toBe(
      false
    );
  });
  it('recognizes an exact already-registered purchase', () =>
    expect(matchesOfflineReplay(input, [registered])).toBe(true));
  it.each([
    { purchased_quantity: '900' },
    { purchased_unit: 'kg' },
    { purchase_notes: encodePurchasePrice({ amount: '1000', currency: 'ARS' }) },
    { quantity: '800 g' },
    { transfer_inventory_item_id: null },
    { status: 'pending' as const },
  ])('rejects changed or unverifiable purchase %j', (change) =>
    expect(matchesOfflineReplay(input, [{ ...registered, ...change }])).toBe(false)
  );
  it('rejects partial or duplicate groups', () => {
    expect(matchesOfflineReplay(input, [])).toBe(false);
    expect(matchesOfflineReplay(input, [registered, registered])).toBe(false);
  });
});
