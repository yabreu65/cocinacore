import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { Pool, type QueryResult } from 'pg';

/**
 * PC04.3 — negative security tests for the AI spend tables (items 13-15):
 * a normal runtime session cannot read other households' financial data,
 * cannot modify budgets, and cannot read the ledger beyond its own rows.
 * Runs against the disposable PostgreSQL created by scripts/test-ai-spend-gate.sh
 * (same fixture shape: migrations 001-019 + minimal 020 roles + 034 + 038).
 */
const enabled = process.env.COCINACORE_AI_SPEND_GATE_TEST === '1';
const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const USER_A = '11111111-1111-4111-8111-111111111112';
const USER_B = '22222222-2222-4222-8222-222222222212';

describe.skipIf(!enabled)('AI spend negative security (PC04.3 items 13-15) on disposable PostgreSQL', () => {
  let admin: Pool;
  let runtimeA: Pool;
  let runtimeB: Pool;

  beforeAll(async () => {
    const port = new URL(process.env.AI_SPEND_ADMIN_URL ?? '').port;
    const runtimeUrl = `postgresql://cocinacore_runtime_rls:runtime_gate_only@127.0.0.1:${port}/${new URL(process.env.AI_SPEND_ADMIN_URL ?? '').pathname.slice(1)}`;
    admin = new Pool({ connectionString: process.env.AI_SPEND_ADMIN_URL });
    runtimeA = new Pool({ connectionString: runtimeUrl });
    runtimeB = new Pool({ connectionString: runtimeUrl });
    await admin.query(`insert into public.tenants (id, name) values ($1,'a'), ($2,'b') on conflict do nothing`, [TENANT_A, TENANT_B]);
    await admin.query(
      `insert into public.users (id, tenant_id, email, password_hash, role)
        values ($1,$2,'a@example.test','x','owner'), ($3,$4,'b@example.test','x','owner') on conflict (id) do nothing`,
      [USER_A, TENANT_A, USER_B, TENANT_B],
    );
    await admin.query(
      `insert into public.ai_spend_budget (period_month, enabled, monthly_budget_micro_usd, default_household_limit_micro_usd)
        values (date_trunc('month', now())::date, true, 5000000, 1000000)
        on conflict (period_month) do update set enabled = true, monthly_budget_micro_usd = 5000000, default_household_limit_micro_usd = 1000000`,
    );
    // autonomous state: clear reservations, rejections and audit rows another
    // suite may have left this month before seeding the settled fixture.
    await admin.query('delete from public.ai_spend_rejections');
    await admin.query('delete from public.ai_spend_reservations');
    await admin.query('delete from public.ai_spend_audit');
    // A small settled reservation for tenant A only (GUC identity required).
    const client = await admin.connect();
    let id: string;
    try {
      await client.query('begin');
      await client.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [TENANT_A, USER_A]);
      const seeded = await client.query<{ id: string }>(
        "select public.request_ai_spend_reservation(date_trunc('month', now())::date, $1::uuid, $2::uuid, 'neg-test', 'm', 500000)::text as id",
        [TENANT_A, USER_A],
      );
      await client.query('commit');
      id = seeded.rows[0].id;
    } finally {
      client.release();
    }
    await admin.query(
      "update public.ai_spend_reservations set status='settled', settled_micro_usd=500000, settled_at=now() where reservation_id=$1::uuid",
      [id],
    );
  });

  afterAll(async () => {
    await Promise.all([admin?.end(), runtimeA?.end(), runtimeB?.end()]);
  });

  async function withTenant<T extends QueryResult>(pool: Pool, tenantId: string, userId: string, fn: () => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [tenantId, userId]);
      return await fn();
    } finally {
      // transaction-local GUCs reset on release; keep the statement explicit anyway
      await client.query("select set_config('app.tenant_id', '', true), set_config('app.user_id', '', true)");
      client.release();
    }
  }

  it('item 15: a household cannot read other households’ consumption', async () => {
    const rows = await withTenant(runtimeA, TENANT_B, USER_B, () =>
      runtimeA.query<{ count: number }>('select count(*)::int as count from public.ai_spend_reservations'),
    );
    // Tenant B sees zero rows (tenant A's settled row is invisible).
    expect(rows.rows[0].count).toBe(0);
  });

  it('item 13: a household cannot read the consumption ledger of others', async () => {
    const rows = await withTenant(runtimeA, TENANT_B, USER_B, () =>
      runtimeA.query<{ count: number }>('select count(*)::int as count from public.openai_usage_ledger'),
    );
    // Ledger owner-read policy requires platform_owners; a household is not one.
    expect(rows.rows[0].count).toBe(0);
  });

  it('item 14: a household cannot modify budgets, limits or the switch', async () => {
    // Household isolation for budget administration: the owner-console grants
    // exist but their policies require a platform_owners row for the session
    // user, so a household UPDATE touches zero rows, an INSERT violates the
    // RLS WITH CHECK, and the SELECT is empty. All three paths are safe.
    const update = await withTenant(runtimeA, TENANT_B, USER_B, () =>
      runtimeA.query("update public.ai_spend_budget set monthly_budget_micro_usd = 999999999 where period_month = date_trunc('month', now())::date"),
    );
    expect(update.rowCount).toBe(0);
    await expect(
      withTenant(runtimeA, TENANT_B, USER_B, () =>
        runtimeA.query(
          "insert into public.ai_spend_household_limits (period_month, tenant_id, limit_micro_usd) values (date_trunc('month', now())::date, $1::uuid, 999999999)",
          [TENANT_B],
        ),
      ),
    ).rejects.toThrow(/new row violates row-level security|permission denied/);
    const budget = await withTenant(runtimeA, TENANT_B, USER_B, () =>
      runtimeA.query<{ count: number }>('select count(*)::int as count from public.ai_spend_budget'),
    );
    expect(budget.rows[0].count).toBe(0);
  });

  it('item 15b: audit and rejection tables are not readable by households', async () => {
    // Audit table: no owner policy match for a household → zero rows visible.
    const audit = await withTenant(runtimeA, TENANT_B, USER_B, () =>
      runtimeA.query<{ count: number }>('select count(*)::int as count from public.ai_spend_audit'),
    );
    expect(audit.rows[0].count).toBe(0);
    // Rejections table: the runtime has INSERT+SELECT with a GUC-identity RLS
    // policy, so a household session reads exactly its own rows (zero here).
    const rejections = await withTenant(runtimeA, TENANT_B, USER_B, () =>
      runtimeA.query<{ count: number }>('select count(*)::int as count from public.ai_spend_rejections'),
    );
    expect(rejections.rows[0].count).toBe(0);
  });

  it('item 15c: cross-household reservation insert is bound to the session identity', async () => {
    // Tenant B session must not be able to write a reservation attributed to tenant A.
    // PC04.1 anti-spoof: the gate rejects requests whose tenant identity does
    // not match the session GUCs (one household can never spend another's
    // budget).
    await expect(
      withTenant(runtimeA, TENANT_B, USER_B, () =>
        runtimeA.query(
          "select public.request_ai_spend_reservation(date_trunc('month', now())::date, $1::uuid, $2::uuid, 'spoof', 'm', 1)",
          [TENANT_A, USER_A],
        ),
      ),
    ).rejects.toThrow(/AI_SPEND_IDENTITY_MISMATCH|row-level security|permission denied|violates foreign key/);
  });
});
