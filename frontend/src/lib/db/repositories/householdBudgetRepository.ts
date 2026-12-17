import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import {
  parseBudgetSettings,
  type BudgetSettings,
  type HouseholdBudget,
} from '@/lib/inventory/budget-settings';

type SettingsRow = {
  budget_weekly: string | null;
  budget_monthly: string | null;
  budget_fortnight: string | null;
  budget_fortnight_start: string | null;
  budget_currency: string | null;
  budget_timezone: string | null;
};

function settingsFromRow(row: SettingsRow): BudgetSettings | null {
  if (
    row.budget_weekly === null &&
    row.budget_monthly === null &&
    row.budget_fortnight === null &&
    row.budget_fortnight_start === null &&
    row.budget_currency === null &&
    row.budget_timezone === null
  )
    return null;
  const settings = parseBudgetSettings({
    weekly: row.budget_weekly,
    monthly: row.budget_monthly,
    fortnight: row.budget_fortnight,
    fortnightStart: row.budget_fortnight_start,
    currency: row.budget_currency,
    timeZone: row.budget_timezone,
  });
  if (!settings) throw new Error('Invalid persisted household budget');
  return settings;
}

export async function readHouseholdBudget(
  scope: AuthenticatedDbScope
): Promise<HouseholdBudget | null> {
  return scopedTransaction(scope, async (client) => {
    const result = await client.query<SettingsRow & { role: string }>(
      `select t.budget_weekly,t.budget_monthly,t.budget_currency,t.budget_timezone,t.budget_fortnight,to_char(t.budget_fortnight_start, 'YYYY-MM-DD') as budget_fortnight_start,m.role
       from public.tenants t join public.tenant_memberships m on m.tenant_id=t.id
       where t.id=$1 and m.user_id=$2`,
      [scope.tenantId, scope.userId]
    );
    const row = result.rows[0];
    return row
      ? { settings: settingsFromRow(row), canManage: row.role === 'owner' || row.role === 'admin' }
      : null;
  });
}

export async function updateHouseholdBudget(
  scope: AuthenticatedDbScope,
  input: BudgetSettings
): Promise<HouseholdBudget | null> {
  const settings = parseBudgetSettings(input);
  if (!settings) throw new Error('Invalid household budget');
  return scopedTransaction(scope, async (client) => {
    const result = await client.query<SettingsRow>(
      `update public.tenants t set budget_weekly=$3,budget_monthly=$4,budget_currency=$5,budget_timezone=$6,
           budget_fortnight=case when $7::boolean then $8::numeric else budget_fortnight end,
           budget_fortnight_start=case when $7::boolean then $9::date else budget_fortnight_start end
       where t.id=$1 and exists (select 1 from public.tenant_memberships m
         where m.tenant_id=t.id and m.user_id=$2 and m.role in ('owner','admin'))
       returning budget_weekly,budget_monthly,budget_currency,budget_timezone,budget_fortnight,
         to_char(budget_fortnight_start, 'YYYY-MM-DD') as budget_fortnight_start`,
      [
        scope.tenantId,
        scope.userId,
        settings.weekly,
        settings.monthly,
        settings.currency,
        settings.timeZone,
        settings.fortnight !== undefined,
        settings.fortnight ?? null,
        settings.fortnightStart ?? null,
      ]
    );
    const row = result.rows[0];
    return row ? { settings: settingsFromRow(row), canManage: true } : null;
  });
}
