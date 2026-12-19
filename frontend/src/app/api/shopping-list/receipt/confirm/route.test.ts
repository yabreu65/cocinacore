import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { requireUser } from '@/lib/auth/server';
import {
  listInventoryItemsByTenant,
  listInventoryItemsScoped,
  listTodayInventoryContextByTenant,
  listWastePreventionInventoryByTenant,
} from '@/lib/db/repositories/inventoryRepository';

interface StoredItem {
  id: string;
  tenant_id: string;
  user_id: string;
  ingredient_name: string;
  quantity: string | null;
  unit: string | null;
  category: string | null;
  normalized_name: string | null;
  item_kind: 'food' | 'household';
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}
interface StoredMovement {
  id: string;
  inventory_item_id: string;
  source: string;
  notes: string | null;
}
interface StoredShoppingItem {
  ingredient_name: string;
  quantity: string;
  item_kind: string;
}

const mocks = vi.hoisted(() => {
  interface StoredItemHoisted {
    id: string;
    tenant_id: string;
    user_id: string;
    ingredient_name: string;
    quantity: string | null;
    unit: string | null;
    category: string | null;
    normalized_name: string | null;
    item_kind: 'food' | 'household';
    archived_at: string | null;
    created_at: string;
    updated_at: string;
  }
  interface StoredMovementHoisted {
    id: string;
    inventory_item_id: string;
    source: string;
    notes: string | null;
  }
  interface StoredShoppingItemHoisted {
    ingredient_name: string;
    quantity: string;
    item_kind: string;
  }
  const state = {
    items: [] as StoredItemHoisted[],
    movements: [] as StoredMovementHoisted[],
    shopping: [] as StoredShoppingItemHoisted[],
    queries: [] as { sql: string; params: unknown[] }[],
  };
  const query = async (sql: string, params: unknown[] = []) => {
    state.queries.push({ sql, params });
    if (sql.includes('pg_advisory_xact_lock')) return { rows: [] };
    if (sql.startsWith('select id from public.inventory_movements where tenant_id=$1')) {
      const identity = params[2];
      const imageHash = params[3];
      const matches = state.movements.filter((movement) => {
        const parts = movement.source.split(':');
        return parts[1] === identity || parts[2] === imageHash;
      });
      return { rows: matches.slice(0, 1).map((movement) => ({ id: movement.id })) };
    }
    if (sql.includes('insert into public.recipe_inventory_items')) {
      const household = sql.includes(', item_kind');
      const item: StoredItemHoisted = {
        id: `item-${state.items.length + 1}`,
        tenant_id: params[0] as string,
        user_id: params[1] as string,
        ingredient_name: params[2] as string,
        quantity: params[3] as string | null,
        unit: params[4] as string | null,
        category: params[5] as string | null,
        normalized_name: params[10] as string | null,
        item_kind: household ? 'household' : 'food',
        archived_at: null,
        created_at: '2026-12-15T00:00:00Z',
        updated_at: '2026-12-15T00:00:00Z',
      };
      state.items.push(item);
      return { rows: [item] };
    }
    if (sql.includes('insert into public.inventory_movements')) {
      state.movements.push({
        id: `movement-${state.movements.length + 1}`,
        inventory_item_id: params[2] as string,
        source: params[6] as string,
        notes: params[7] as string | null,
      });
      return { rows: [] };
    }
    if (sql.includes('insert into public.shopping_list_items')) {
      state.shopping.push({
        ingredient_name: params[2] as string,
        quantity: params[3] as string,
        item_kind: params[5] as string,
      });
      return { rows: [] };
    }
    if (sql.includes('from public.recipe_inventory_items') && sql.includes('item_kind = $2')) {
      return {
        rows: state.items.filter(
          (item) => item.tenant_id === params[0] && item.item_kind === params[1]
        ),
      };
    }
    if (sql.includes('from public.recipe_inventory_items') && sql.includes("item_kind = 'food'")) {
      return {
        rows: state.items.filter(
          (item) => item.tenant_id === params[0] && item.item_kind === 'food'
        ),
      };
    }
    throw new Error('Unexpected query: ' + sql);
  };
  const scopedTransaction = async (
    _scope: unknown,
    work: (client: { query: typeof query }) => Promise<unknown>
  ) => work({ query });
  return { state, query, scopedTransaction };
});

vi.mock('@/lib/auth/server', () => ({ requireUser: vi.fn() }));
vi.mock('@/lib/db', () => ({
  scopedTransaction: mocks.scopedTransaction,
  mapSingleRow: (result: { rows: unknown[] }) => result.rows[0] ?? null,
}));

const tenantId = '00000000-0000-4000-8000-000000000001';
const user = {
  id: '00000000-0000-4000-8000-0000000000aa',
  tenant: { tenantId },
} as Awaited<ReturnType<typeof requireUser>>;
const scope = { tenantId, userId: user.id };
const valid = {
  merchant: 'Prueba',
  number: '123',
  date: '2020-01-01',
  currency: 'ARS',
  total: '300',
  imageHash: 'a'.repeat(64),
  timeZone: 'UTC',
  reviewed: true,
  lines: [
    { name: 'Arroz', quantity: '1', unit: 'kg', amount: '100', itemKind: 'food' },
    { name: 'Lavandina', quantity: '2', unit: 'unidad', amount: '200', itemKind: 'household' },
  ],
};
const req = (body: unknown) =>
  new NextRequest('http://localhost/confirm', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const items: StoredItem[] = mocks.state.items;
const movements: StoredMovement[] = mocks.state.movements;
const shopping: StoredShoppingItem[] = mocks.state.shopping;
describe('receipt confirm route', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireUser).mockResolvedValue(user);
    items.length = 0;
    movements.length = 0;
    shopping.length = 0;
    mocks.state.queries.length = 0;
  });
  it('never accepts tenant or user identifiers from the body', async () => {
    expect((await POST(req({ ...valid, tenantId: 'other' }))).status).toBe(400);
    expect(mocks.state.queries).toHaveLength(0);
  });
  it('does not write until review and totals pass', async () => {
    expect((await POST(req({ ...valid, reviewed: false }))).status).toBe(400);
    expect((await POST(req({ ...valid, total: '301' }))).status).toBe(400);
    expect(mocks.state.queries).toHaveLength(0);
  });
  it('requires an explicit classification for ambiguous lines before writing', async () => {
    const response = await POST(
      req({
        ...valid,
        total: '100',
        lines: [
          {
            name: 'Producto dudoso',
            quantity: '1',
            unit: 'unidad',
            amount: '100',
            itemKind: null,
          },
        ],
      })
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/clasificación/i);
    expect(mocks.state.queries).toHaveLength(0);
  });
  it('derives scope from authentication and routes food and household to separate pantries', async () => {
    const response = await POST(req(valid));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ count: 2 });
    expect(items).toHaveLength(2);
    expect(
      items.map((item) => ({
        tenant: item.tenant_id,
        user: item.user_id,
        name: item.ingredient_name,
        kind: item.item_kind,
        category: item.category,
      }))
    ).toEqual([
      {
        tenant: scope.tenantId,
        user: scope.userId,
        name: 'Arroz',
        kind: 'food',
        category: 'Cereales y derivados',
      },
      {
        tenant: scope.tenantId,
        user: scope.userId,
        name: 'Lavandina',
        kind: 'household',
        category: 'Hogar e higiene',
      },
    ]);
    expect(movements).toHaveLength(2);
    expect(movements.map((movement) => movement.inventory_item_id)).toEqual(
      items.map((item) => item.id)
    );
    expect(shopping).toEqual([
      { ingredient_name: 'Arroz', quantity: '1 kg', item_kind: 'food' },
      { ingredient_name: 'Lavandina', quantity: '2 unidad', item_kind: 'household' },
    ]);
  });
  it('is idempotent: confirming the same purchase again reports a conflict without duplicating rows', async () => {
    expect((await POST(req(valid))).status).toBe(201);
    expect((await POST(req(valid))).status).toBe(409);
    expect(
      (await POST(req({ ...valid, imageHash: 'b'.repeat(64) }))).status
    ).toBe(409);
    expect(items).toHaveLength(2);
    expect(movements).toHaveLength(2);
    expect(shopping).toHaveLength(2);
  });
  it('never lets confirmed household products enter culinary projections', async () => {
    expect((await POST(req(valid))).status).toBe(201);
    const all = await listInventoryItemsByTenant(
      scope.tenantId,
      undefined,
      undefined,
      {},
      scope
    );
    const today = await listTodayInventoryContextByTenant(
      scope.tenantId,
      '2026-12-17',
      50,
      scope
    );
    const waste = await listWastePreventionInventoryByTenant(scope.tenantId, 100, scope);
    const food = await listInventoryItemsScoped(scope);
    const household = await listInventoryItemsScoped(scope, 'household');
    for (const rows of [all, today, waste, food]) {
      expect(rows.map((row) => row.ingredient_name)).toEqual(['Arroz']);
    }
    expect(household.map((row) => row.ingredient_name)).toEqual(['Lavandina']);
  });
});
