import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

/**
 * PC04.1 — owner-facing AI spend console (backend).
 *
 * Amounts are integer micro-USD (1e-6 USD) everywhere; the console converts to
 * US$ at presentation time. PostgreSQL is the single financial source of
 * truth; the migration-038 gate function enforces platform and household caps
 * atomically. This module is the read/write side for the superadministrator.
 */

export const MICRO_USD_PER_DOLLAR = 1_000_000;

export { sweepAbandonedAiSpendReservations } from './spend-control';

export interface AiSpendBudgetRow {
  period_month: string;
  enabled: boolean;
  monthly_budget_micro_usd: string;
  default_household_limit_micro_usd: string | null;
}

export interface AiSpendHouseholdRow {
  tenant_id: string;
  usd: string | null;
  priced: number;
  requests: number;
}

export interface AiSpendConsoleData {
  periodMonth: string;
  enabled: boolean;
  monthlyBudgetUsd: number | null;
  defaultHouseholdLimitUsd: number | null;
  settledUsd: number;
  reservedUsd: number;
  availableUsd: number | null;
  usedPercent: number | null;
  alerts: Array<{ level: 'warning' | 'exceeded'; threshold: 70 | 90 | 100 }>;
  households: AiSpendHouseholdRow[];
  byModel: Array<{ requested_model: string; requests: number; usd: string | null }>;
  byFeature: Array<{ feature: string; requests: number; usd: string | null }>;
  rejections: number;
  monthHistory: Array<{ period_month: string; settled_usd: string | null }>;
}

const isMicro = (value: unknown): value is string => typeof value === 'string' && /^\d+$/.test(value);
const usd = (micro: string | number | null | undefined): number | null => {
  if (micro === null || micro === undefined) return null;
  const value = typeof micro === 'string' ? Number(micro) : micro;
  return Number.isSafeInteger(value) && value >= 0 ? value / MICRO_USD_PER_DOLLAR : null;
};

/** Current UTC month, as stored by the migration (date-trunc month). */
export function currentPeriodMonth(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

function alertsFor(usedPercent: number | null, enabled: boolean): AiSpendConsoleData['alerts'] {
  if (!enabled || usedPercent === null) return [];
  const alerts: AiSpendConsoleData['alerts'] = [];
  if (usedPercent >= 100) alerts.push({ level: 'exceeded', threshold: 100 });
  else {
    if (usedPercent >= 90) alerts.push({ level: 'exceeded', threshold: 90 });
    if (usedPercent >= 70) alerts.push({ level: 'warning', threshold: 70 });
  }
  return alerts;
}

/** Owner console read: budget state, per-household/model/feature consumption, history. */
export async function getAiSpendConsole(): Promise<AiSpendConsoleData> {
  const { query } = await import('@/lib/db');
  const periodMonth = currentPeriodMonth();
  const budget = await query<AiSpendBudgetRow>(
    `select period_month::text, enabled, monthly_budget_micro_usd::text, default_household_limit_micro_usd::text
       from public.ai_spend_budget where period_month = $1::date`,
    [periodMonth],
  );
  const row = budget.rows[0];
  if (!row) {
    return {
      periodMonth, enabled: false, monthlyBudgetUsd: null, defaultHouseholdLimitUsd: null,
      settledUsd: 0, reservedUsd: 0, availableUsd: null, usedPercent: null, alerts: [],
      households: [], byModel: [], byFeature: [], rejections: 0, monthHistory: [],
    };
  }
  const monthlyBudget = Number(row.monthly_budget_micro_usd);
  const [consumption, byModel, byFeature, rejections, history] = await Promise.all([
    query<{ settled: string; reserved: string }>(
      `select
         coalesce(sum(case status when 'settled' then settled_micro_usd else 0 end), 0)::text as settled,
         coalesce(sum(case status when 'reserved' then reserved_micro_usd else 0 end), 0)::text as reserved
       from public.ai_spend_reservations where period_month = $1::date`,
      [periodMonth],
    ),
    query<{ requested_model: string; requests: number; usd: string | null }>(
      `select l.requested_model, count(*)::int as requests, sum(l.estimated_usd)::text as usd
         from public.openai_usage_ledger l
        where l.occurred_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
        group by l.requested_model order by count(*) desc limit 20`,
      [],
    ),
    query<{ feature: string; requests: number; usd: string | null }>(
      `select feature, count(*)::int as requests, sum(estimated_usd)::text as usd
         from public.openai_usage_ledger
        where occurred_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
        group by feature order by count(*) desc limit 20`,
      [],
    ),
    query<{ count: number }>(
      'select count(*)::int as count from public.ai_spend_rejections where period_month = $1::date',
      [periodMonth],
    ),
    query<{ period_month: string; settled_usd: string | null }>(
      `select b.period_month::text,
              coalesce((select sum(r.settled_micro_usd) from public.ai_spend_reservations r
                         where r.period_month = b.period_month and r.status = 'settled'), 0)::text as settled_usd
         from public.ai_spend_budget b order by b.period_month desc limit 12`,
      [],
    ),
  ]);
  const households = await query<AiSpendHouseholdRow>(
    `select tenant_id, sum(estimated_usd)::text as usd, count(estimated_usd)::int as priced, count(*)::int as requests
       from public.openai_usage_ledger
      where occurred_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
      group by tenant_id order by sum(estimated_usd) desc nulls last limit 50`,
    [],
  );
  const settled = Number(consumption.rows[0]?.settled ?? '0');
  const reserved = Number(consumption.rows[0]?.reserved ?? '0');
  const usedPercent = monthlyBudget > 0 ? Math.round((settled / monthlyBudget) * 100) : null;
  return {
    periodMonth,
    enabled: row.enabled,
    monthlyBudgetUsd: usd(monthlyBudget),
    defaultHouseholdLimitUsd: usd(row.default_household_limit_micro_usd),
    settledUsd: settled / MICRO_USD_PER_DOLLAR,
    reservedUsd: reserved / MICRO_USD_PER_DOLLAR,
    availableUsd: Math.max(0, monthlyBudget - settled - reserved) / MICRO_USD_PER_DOLLAR,
    usedPercent,
    alerts: alertsFor(usedPercent, row.enabled),
    households: households.rows,
    byModel: byModel.rows,
    byFeature: byFeature.rows,
    rejections: rejections.rows[0]?.count ?? 0,
    monthHistory: history.rows,
  };
}

type Mutation = 'budget_set' | 'enabled' | 'disabled' | 'household_limit_set' | 'household_limit_removed' | 'period_rolled';

function snapshot(row: AiSpendBudgetRow | undefined, extra: Record<string, unknown> = {}) {
  return {
    previous: row
      ? { enabled: row.enabled, monthly_budget_micro_usd: row.monthly_budget_micro_usd, default_household_limit_micro_usd: row.default_household_limit_micro_usd }
      : null,
    new: null,
    ...extra,
  };
}

/** Upsert the platform budget for the current month (or an explicit month). */
export async function setAiSpendBudget(
  client: PoolClient,
  actor: string,
  monthlyBudgetMicroUsd: number,
  periodMonth: string = currentPeriodMonth(),
): Promise<'ok'> {
  const before = await client.query<AiSpendBudgetRow>(
    'select period_month::text, enabled, monthly_budget_micro_usd::text, default_household_limit_micro_usd::text from public.ai_spend_budget where period_month = $1::date for update',
    [periodMonth],
  );
  const previous = before.rows[0];
  if (previous && Number(previous.monthly_budget_micro_usd) === monthlyBudgetMicroUsd) return 'ok';
  await client.query(
    `insert into public.ai_spend_budget (period_month, enabled, monthly_budget_micro_usd)
      values ($1::date, true, $2)
      on conflict (period_month) do update set monthly_budget_micro_usd = $2, updated_at = now(), updated_by = $3::uuid`,
    [periodMonth, monthlyBudgetMicroUsd, actor],
  );
  await writeAudit(client, periodMonth, 'budget_set', actor, snapshot(previous, { new: { monthly_budget_micro_usd: monthlyBudgetMicroUsd.toString() } }));
  return 'ok';
}

export async function setAiSpendEnabled(
  client: PoolClient,
  actor: string,
  enabled: boolean,
  periodMonth: string = currentPeriodMonth(),
): Promise<'ok'> {
  const before = await client.query<AiSpendBudgetRow>(
    'select period_month::text, enabled, monthly_budget_micro_usd::text, default_household_limit_micro_usd::text from public.ai_spend_budget where period_month = $1::date for update',
    [periodMonth],
  );
  const previous = before.rows[0];
  if (!previous) {
    throw new Error('AI_SPEND_BUDGET_UNAVAILABLE: set the monthly budget before toggling the switch');
  }
  if (previous.enabled === enabled) return 'ok';
  await client.query('update public.ai_spend_budget set enabled = $2, updated_at = now(), updated_by = $3::uuid where period_month = $1::date', [periodMonth, enabled, actor]);
  await writeAudit(client, periodMonth, enabled ? 'enabled' : 'disabled', actor, snapshot(previous));
  return 'ok';
}

export async function setAiSpendHouseholdLimit(
  client: PoolClient,
  actor: string,
  tenantId: string,
  limitMicroUsd: number,
  periodMonth: string = currentPeriodMonth(),
): Promise<'ok'> {
  await client.query(
    `insert into public.ai_spend_household_limits (period_month, tenant_id, limit_micro_usd)
      values ($1::date, $2::uuid, $3)
      on conflict (period_month, tenant_id) do update set limit_micro_usd = $3, updated_at = now(), updated_by = $4::uuid`,
    [periodMonth, tenantId, limitMicroUsd, actor],
  );
  await writeAudit(client, periodMonth, 'household_limit_set', actor, { previous: null, new: { tenant_id: tenantId, limit_micro_usd: limitMicroUsd.toString() } });
  return 'ok';
}

export async function removeAiSpendHouseholdLimit(
  client: PoolClient,
  actor: string,
  tenantId: string,
  periodMonth: string = currentPeriodMonth(),
): Promise<'ok'> {
  const result = await client.query(
    'delete from public.ai_spend_household_limits where period_month = $1::date and tenant_id = $2::uuid',
    [periodMonth, tenantId],
  );
  await writeAudit(client, periodMonth, 'household_limit_removed', actor, { previous: null, new: { tenant_id: tenantId, removed_rows: result.rowCount ?? 0 } });
  return 'ok';
}

/**
 * Logical monthly rollover: create the next month's budget row copying the
 * current configuration, keeping every prior row (history is never deleted).
 */
export async function rollAiSpendPeriod(
  client: PoolClient,
  actor: string,
): Promise<{ nextPeriodMonth: string }> {
  const current = currentPeriodMonth();
  const nextDate = new Date(`${current}T00:00:00Z`);
  nextDate.setUTCMonth(nextDate.getUTCMonth() + 1);
  const next = `${nextDate.getUTCFullYear()}-${String(nextDate.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const before = await client.query<AiSpendBudgetRow>(
    'select period_month::text, enabled, monthly_budget_micro_usd::text, default_household_limit_micro_usd::text from public.ai_spend_budget where period_month = $1::date for update',
    [current],
  );
  const previous = before.rows[0];
  if (previous) {
    await client.query(
      `insert into public.ai_spend_budget (period_month, enabled, monthly_budget_micro_usd, default_household_limit_micro_usd)
        values ($1::date, $2, $3, $4)
        on conflict (period_month) do nothing`,
      [next, previous.enabled, previous.monthly_budget_micro_usd, previous.default_household_limit_micro_usd],
    );
  }
  await writeAudit(client, current, 'period_rolled', actor, { previous: null, new: { next_period_month: next } });
  return { nextPeriodMonth: next };
}

async function writeAudit(
  client: PoolClient,
  periodMonth: string,
  action: Mutation | 'sweep_abandoned',
  actor: string,
  details: { previous: unknown; new: unknown },
): Promise<void> {
  await client.query(
    'insert into public.ai_spend_audit (audit_id, period_month, action, actor, details) values ($1, $2::date, $3, $4::uuid, $5)',
    [randomUUID(), periodMonth, action, actor, JSON.stringify(details)],
  );
}
