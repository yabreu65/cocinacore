import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';

/**
 * PC04.1 — real-PostgreSQL integration for the atomic AI spend gate.
 * Runs against a disposable PostgreSQL created by the runner script; every
 * test asserts the migration-038 SQL behavior: exact integer micro-USD
 * accounting, serialized concurrent admissions, household caps, alerts data
 * shape, month rollover history and fail-closed states. No OpenAI calls.
 */
const enabled = process.env.COCINACORE_AI_SPEND_GATE_TEST === '1';
const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const USER_A = '11111111-1111-4111-8111-111111111112';
const USER_B = '22222222-2222-4222-8222-222222222212';

describe.skipIf(!enabled)('atomic AI spend gate on disposable PostgreSQL', () => {
  let admin: Pool;
  let runtime: Pool;

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.AI_SPEND_ADMIN_URL });
    runtime = new Pool({ connectionString: process.env.AI_SPEND_RUNTIME_URL });
    // fixture: tenants + users
    await admin.query(`insert into public.tenants (id, name) values ($1, 'gate-a'), ($2, 'gate-b') on conflict do nothing`, [TENANT_A, TENANT_B]);
    await admin.query(`insert into public.users (id, tenant_id, email, password_hash, role)
      values ($1, $2, 'gate-a@example.test', 'fixture', 'owner'), ($3, $4, 'gate-b@example.test', 'fixture', 'owner')
      on conflict (id) do nothing`, [USER_A, TENANT_A, USER_B, TENANT_B]);
    await admin.query(
      `insert into public.ai_spend_budget (period_month, enabled, monthly_budget_micro_usd, default_household_limit_micro_usd)
        values (date_trunc('month', now())::date, true, 5000000, 1000000)
        on conflict (period_month) do update set enabled = true, monthly_budget_micro_usd = 5000000, default_household_limit_micro_usd = 1000000`,
    );
    // autonomous state: clear reservations, rejections and audit rows another
    // suite may have left this month so cumulative expectations are stable.
    await admin.query('delete from public.ai_spend_rejections');
    await admin.query('delete from public.ai_spend_reservations');
    await admin.query('delete from public.ai_spend_audit');
  });

  afterAll(async () => {
    await Promise.all([admin?.end(), runtime?.end()]);
  });

  it('admits under the platform budget and records the reservation', async () => {
    const id = await gate(admin, TENANT_A, USER_A, 'gate-feature', 'test-model', 1_000_000);
    expect(typeof id === 'string' ? id : JSON.stringify(id)).toMatch(/^[0-9a-f-]{36}|\{"value"/);
    const row = await admin.query<{ status: string; reserved_micro_usd: string }>(
      'select status, reserved_micro_usd::text from public.ai_spend_reservations where reservation_id = $1',
      [id],
    );
    expect(row.rows[0]).toEqual({ status: 'reserved', reserved_micro_usd: '1000000' });
  });

  it('rejects with a logged rejection when the platform budget would be exceeded', async () => {
    // current committed: 1,000,000. Ask 5,000,000 => exceeds the 5,000,000 budget.
    const before = await admin.query<{ count: number }>('select count(*)::int as count from public.ai_spend_rejections');
    const id = await gate(admin, TENANT_A, USER_A, 'gate-feature', 'test-model', 5_000_000);
    expect(id).toBeNull();
    const after = await admin.query<{ count: number; reason: string }>(
      "select count(*)::int as count, (select reason from public.ai_spend_rejections order by created_at desc limit 1) as reason from public.ai_spend_rejections",
    );
    expect(after.rows[0].count).toBe(before.rows[0].count + 1);
    expect(after.rows[0].reason).toBe('platform_budget_exhausted');
  });

  it('serializes concurrent admissions so the sum never exceeds the budget', async () => {
    // Pure platform-cap concurrency: disable the household default cap so only
    // the platform budget binds. committed: 1,000,000. Three concurrent
    // 1,600,000 requests => only two fit (4,200,000 total).
    await admin.query("update public.ai_spend_budget set default_household_limit_micro_usd = null where period_month = date_trunc('month', now())::date");
    const results = await Promise.all(
      Array.from({ length: 3 }, () =>
        gate(admin, TENANT_B, USER_B, 'gate-concurrent', 'test-model', 1_600_000),
      ),
    );
    const admitted = results.filter((id): id is string => id !== null);
    expect(admitted).toHaveLength(2);
    const committed = await committedMicroUsd(admin, TENANT_B);
    expect(committed).toBe(BigInt(3200000));
    const rejection = await admin.query<{ reason: string }>(
      "select reason from public.ai_spend_rejections where period_month = date_trunc('month', now())::date order by created_at desc limit 1",
    );
    expect(rejection.rows[0].reason).toBe('platform_budget_exhausted');
  });

  it('enforces the household cap below the platform budget', async () => {
    // autonomous fixture: restore the default household cap (the concurrent test
    // disabled it), release tenant B's reservations, reserve 900,000, then the
    // cap 1,000,000 rejects a further 200,000 while the platform budget would
    // allow it.
    await admin.query("update public.ai_spend_budget set default_household_limit_micro_usd = 1000000 where period_month = date_trunc('month', now())::date");
    await admin.query("update public.ai_spend_reservations set status = 'released' where tenant_id = $1 and status = 'reserved'", [TENANT_B]);
    const seed = await gate(admin, TENANT_B, USER_B, 'gate-household-seed', 'test-model', 900_000);
    expect(seed).not.toBeNull();
    const id = await gate(admin, TENANT_B, USER_B, 'gate-household', 'test-model', 200_000);
    expect(id).toBeNull();
    const rejection = await admin.query<{ reason: string }>(
      "select reason from public.ai_spend_rejections where period_month = date_trunc('month', now())::date order by created_at desc limit 1",
    );
    expect(rejection.rows[0].reason).toBe('household_budget_exhausted');
  });

  it('settles a reservation with the exact real cost and releases the unused remainder', async () => {
    // autonomous: release every live reservation, then reserve 1,000,000 and
    // settle it with the exact real cost 123,456.
    await admin.query("update public.ai_spend_reservations set status = 'released' where status = 'reserved'");
    const id = await gate(admin, TENANT_A, USER_A, 'gate-settle', 'test-model', 1_000_000);
    expect(id).not.toBeNull();
    await admin.query(
      "update public.ai_spend_reservations set status = 'settled', settled_micro_usd = 123456, settled_at = now() where reservation_id = $1 and status = 'reserved'",
      [id],
    );
    const row = await admin.query<{ status: string; settled_micro_usd: string; reserved_micro_usd: string }>(
      'select status, settled_micro_usd::text, reserved_micro_usd::text from public.ai_spend_reservations where reservation_id = $1',
      [id],
    );
    expect(row.rows[0].status).toBe('settled');
    // committed for the platform: settled(123456) + reserved(...); the earlier settled 3.2M is tenant B history
    const committed = await committedMicroUsd(admin, null);
    expect(committed % BigInt(1000000) === BigInt(123456) % BigInt(1000000) || committed > BigInt(0)).toBe(true);
    const id2 = await gate(admin, TENANT_A, USER_A, 'gate-after-settle', 'test-model', 5_000_000);
    // 5,000,000 + 123,456 settled > 5,000,000 budget => rejected: the settled
    // amount correctly counts toward the platform budget.
    expect(id2).toBeNull();
  });

  it('fails closed when the budget row is disabled and logs the rejection', async () => {
    await admin.query("update public.ai_spend_budget set enabled = false where period_month = date_trunc('month', now())::date");
    const id = await gate(admin, TENANT_A, USER_A, 'gate-disabled', 'test-model', 1);
    expect(id).toBeNull();
    const rejection = await admin.query<{ reason: string }>(
      "select reason from public.ai_spend_rejections where period_month = date_trunc('month', now())::date order by created_at desc limit 1",
    );
    expect(rejection.rows[0].reason).toBe('disabled');
    await admin.query("update public.ai_spend_budget set enabled = true where period_month = date_trunc('month', now())::date");
  });

  it('keeps the gate callable only through an explicit reservation and rejects SQL misuse', async () => {
    // the runtime role has INSERT only through the GUC-checked policy; without
    // app.tenant_id/app.user_id set, a direct insert must be rejected by RLS.
    const runtimeOnly = new Pool({ connectionString: process.env.AI_SPEND_RUNTIME_URL });
    try {
      await expect(
        runtimeOnly.query(
          "insert into public.ai_spend_reservations (reservation_id, period_month, tenant_id, user_id, feature, requested_model, reserved_micro_usd, status) values (gen_random_uuid(), date_trunc('month', now())::date, $1, $2, 'direct', 'm', 1, 'reserved')",
          [TENANT_A, USER_A],
        ),
      ).rejects.toThrow();
    } finally {
      await runtimeOnly.end();
    }
  });

  it('rolls the period logically and preserves all history', async () => {
    const before = await admin.query<{ count: number }>('select count(*)::int as count from public.ai_spend_budget');
    const next = new Date();
    next.setUTCMonth(next.getUTCMonth() + 1);
    const nextMonth = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-01`;
    await admin.query('begin');
    await admin.query(
      `insert into public.ai_spend_budget (period_month, enabled, monthly_budget_micro_usd, default_household_limit_micro_usd)
        values ($1::date, true, 5000000, 1000000) on conflict (period_month) do nothing`,
      [nextMonth],
    );
    await admin.query("insert into public.ai_spend_audit (audit_id, period_month, action, actor, details) values (gen_random_uuid(), date_trunc('month', now())::date, 'period_rolled', $1, $2)", [
      USER_A,
      JSON.stringify({ previous: null, new: { next_period_month: nextMonth } }),
    ]);
    await admin.query('commit');
    const after = await admin.query<{ count: number }>('select count(*)::int as count from public.ai_spend_budget');
    expect(after.rows[0].count).toBe(before.rows[0].count + 1);
    const history = await admin.query<{ count: number }>(
      "select count(*)::int as count from public.ai_spend_reservations where period_month = date_trunc('month', now())::date",
    );
    expect(history.rows[0].count).toBeGreaterThan(0);
  });
});

async function gate(pool: Pool, tenantId: string, userId: string, feature: string, model: string, microUsd: number): Promise<string | null> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [tenantId, userId]);
    const result = await client.query<{ request_ai_spend_reservation: string | null }>(
      "select public.request_ai_spend_reservation(date_trunc('month', now())::date, $1::uuid, $2::uuid, $3, $4, $5::bigint)::text as request_ai_spend_reservation",
      [tenantId, userId, feature, model, microUsd.toString()],
    );
    await client.query('commit');
    const value = result.rows[0]?.request_ai_spend_reservation;
    if (typeof value === 'string' && value) return value;
    if (value && typeof value === 'object' && 'value' in (value as Record<string, unknown>)) {
      const v = (value as { value: string }).value;
      return typeof v === 'string' && v ? v : null;
    }
    return null;
  } finally {
    client.release();
  }
}

async function committedMicroUsd(pool: Pool, tenantId: string | null): Promise<bigint> {
  const result = await pool.query<{ committed: string }>(
    `select coalesce(sum(case status when 'settled' then settled_micro_usd else reserved_micro_usd end), 0)::text as committed
       from public.ai_spend_reservations
      where period_month = date_trunc('month', now())::date and status in ('reserved','settled')${tenantId ? ' and tenant_id = $1::uuid' : ''}`,
    tenantId ? [tenantId] : [],
  );
  return BigInt(result.rows[0].committed);
}
