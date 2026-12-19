import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { getPool } from '@/lib/db';
import { listInventoryItemsByTenant, listInventoryItemsScoped, listTodayInventoryContextByTenant, listWastePreventionInventoryByTenant } from './inventoryRepository';

const enabled = process.env.COCINACORE_LIBRARY_SELECTION_TEST === '1';
const scope = { tenantId: randomUUID(), userId: randomUUID() };
let admin: Pool;
describe.skipIf(!enabled)('household market isolation on disposable PostgreSQL', () => {
  beforeAll(async () => {
    const owner = new URL(process.env.SIGNUP_TEST_ADMIN_URL ?? '');
    const runtime = new URL(process.env.DATABASE_URL ?? '');
    if (owner.hostname !== '127.0.0.1' || owner.pathname !== '/signup_real_disposable' || owner.username !== 'cocinacore' || runtime.host !== owner.host || runtime.pathname !== owner.pathname || runtime.username !== 'cocinacore_runtime_rls') throw new Error('Disposable PostgreSQL required');
    admin = new Pool({ connectionString: owner.toString() });
    const marker = await admin.query<{ marker: string }>("select shobj_description(oid,'pg_database') marker from pg_database where datname=current_database()");
    if (marker.rows[0]?.marker !== 'cocinacore-signup-real-disposable') throw new Error('Disposable marker required');
    await admin.query("insert into tenants(id,name) values($1,'Household isolation')", [scope.tenantId]);
    await admin.query("insert into users(id,tenant_id,email,password_hash) values($1,$2,$3,'fixture')", [scope.userId, scope.tenantId, scope.userId + '@example.test']);
    await admin.query("insert into tenant_memberships(tenant_id,user_id,role) values($1,$2,'owner')", [scope.tenantId, scope.userId]);
    await admin.query("insert into recipe_inventory_items(tenant_id,user_id,ingredient_name,quantity,unit,item_kind) values($1,$2,'Arroz','1','kg','food'),($1,$2,'Lavandina (cloro)','1','unidad','household')", [scope.tenantId, scope.userId]);
  });
  afterAll(async () => { await admin?.end(); await getPool().end(); });
  it('excludes non-food from every culinary inventory projection', async () => {
    const all = await listInventoryItemsByTenant(scope.tenantId, undefined, undefined, {}, scope);
    const today = await listTodayInventoryContextByTenant(scope.tenantId, '2026-12-17', 50, scope);
    const waste = await listWastePreventionInventoryByTenant(scope.tenantId, 100, scope);
    const food = await listInventoryItemsScoped(scope);
    for (const rows of [all, today, waste, food]) expect(rows.map((row) => row.ingredient_name)).toEqual(['Arroz']);
    expect((await listInventoryItemsScoped(scope, 'household')).map((row) => row.ingredient_name)).toEqual(['Lavandina (cloro)']);
  });
});
