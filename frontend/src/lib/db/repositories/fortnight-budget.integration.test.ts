import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { getPool } from '@/lib/db';
import { encodePurchasePrice } from '@/lib/inventory/purchase-price';
import { readBudgetSpend } from './budgetSpendRepository';

const enabled = process.env.COCINACORE_LIBRARY_SELECTION_TEST === '1';
const a = { tenantId: randomUUID(), userId: randomUUID() };
const b = { tenantId: randomUUID(), userId: randomUUID() };
let admin: Pool;

describe.skipIf(!enabled)('fourteen-day spending on disposable PostgreSQL', () => {
  beforeAll(async () => {
    const owner = new URL(process.env.SIGNUP_TEST_ADMIN_URL ?? '');
    const runtime = new URL(process.env.DATABASE_URL ?? '');
    if (owner.hostname !== '127.0.0.1' || owner.pathname !== '/signup_real_disposable' ||
        owner.username !== 'cocinacore' || runtime.host !== owner.host ||
        runtime.pathname !== owner.pathname || runtime.username !== 'cocinacore_runtime_rls')
      throw new Error('Disposable PostgreSQL required');
    admin = new Pool({ connectionString: owner.toString() });
    const marker = await admin.query<{ marker: string }>("select shobj_description(oid,'pg_database') marker from pg_database where datname=current_database()");
    if (marker.rows[0]?.marker !== 'cocinacore-signup-real-disposable') throw new Error('Disposable marker required');
    for (const scope of [a, b]) {
      await admin.query("insert into tenants(id,name,budget_currency,budget_timezone,budget_fortnight,budget_fortnight_start) values($1,'Fixture','ARS','America/Argentina/Buenos_Aires',1000,'2026-12-26')", [scope.tenantId]);
      await admin.query("insert into users(id,tenant_id,email,password_hash) values($1,$2,$3,'fixture')", [scope.userId, scope.tenantId, scope.userId + '@example.test']);
      await admin.query("insert into tenant_memberships(tenant_id,user_id,role) values($1,$2,'owner')", [scope.tenantId, scope.userId]);
      const item = randomUUID();
      await admin.query("insert into recipe_inventory_items(id,tenant_id,user_id,ingredient_name) values($1,$2,$3,'fixture')", [item, scope.tenantId, scope.userId]);
      const householdItem = randomUUID();
      await admin.query("insert into recipe_inventory_items(id,tenant_id,user_id,ingredient_name,item_kind) values($1,$2,$3,'Household fixture','household')", [householdItem, scope.tenantId, scope.userId]);
      await admin.query("insert into inventory_movements(tenant_id,user_id,inventory_item_id,movement_type,quantity,unit,normalized_name,source,notes,created_at) values($1,$2,$3,'purchase',1,'unit','household fixture','shopping_list',$4,'2027-01-02T12:00:00Z')", [scope.tenantId, scope.userId, householdItem, encodePurchasePrice({amount:'500', currency:'ARS'})]);
      for (const [when, amount] of [['2026-12-31T12:00:00Z','100'], ['2027-01-02T12:00:00Z','200'], ['2026-12-25T12:00:00Z','400']] as const) {
        await admin.query("insert into inventory_movements(tenant_id,user_id,inventory_item_id,movement_type,quantity,unit,normalized_name,source,notes,created_at) values($1,$2,$3,'purchase',1,'unit','fixture','shopping_list',$4,$5)", [scope.tenantId, scope.userId, item, encodePurchasePrice({ amount: scope === a ? amount : '999', currency: 'ARS' }), when]);
      }
    }
  });
  afterAll(async () => { await admin?.end(); await getPool().end(); });
  it('counts each purchase across the month boundary and excludes other families', async () => {
    const result = await readBudgetSpend(a, 'America/Argentina/Buenos_Aires', new Date('2027-01-03T12:00:00Z'));
    expect(result.fortnight).toEqual({ start: '2026-12-26', end: '2027-01-09' });
    expect(result.fortnightSpend).toEqual({ total: 2, covered: 2, subtotals: [{ currency: 'ARS', amount: '300.00' }] });
    expect(result.monthlySpend).toEqual({ total: 1, covered: 1, subtotals: [{ currency: 'ARS', amount: '200.00' }] });
  });
  it('has no active interval before the chosen start', async () => {
    const result = await readBudgetSpend(a, 'America/Argentina/Buenos_Aires', new Date('2026-12-01T12:00:00Z'));
    expect(result.fortnight).toBeNull();
    expect(result.fortnightSpend).toBeNull();
  });
});
