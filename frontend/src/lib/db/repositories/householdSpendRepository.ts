import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import {
  currentBudgetPeriods,
  currentFortnightPeriod,
} from '@/lib/inventory/household-budget';
import { currentYearPeriod, type HouseholdSpend } from '@/lib/inventory/household-spend';
import {
  parsePurchaseMonth,
  summarizeRecordedPurchases,
  type MonthlyPurchaseSpend,
} from '@/lib/inventory/monthly-purchase-spend';

const MAX_MOVEMENTS = 10000;
const MAX_PURCHASES = 10000;

type HouseholdSpendRow = {
  notes: string | null;
  in_week: boolean;
  in_month: boolean;
  in_fortnight: boolean | null;
  in_year: boolean;
};

/**
 * Household purchases are read from historical purchase movements and classified
 * by the persisted inventory kind. No archived/stock filter is applied so history
 * keeps its classification after a product leaves the current pantry.
 */
export async function readHouseholdSpend(
  scope: AuthenticatedDbScope,
  timeZone: string,
  now = new Date()
): Promise<HouseholdSpend> {
  const periods = currentBudgetPeriods(timeZone, now);
  const year = currentYearPeriod(timeZone, now);
  if (!periods || !year) throw new Error('Invalid household spend periods');
  return scopedTransaction(scope, async (client) => {
    const anchorResult = await client.query<{ anchor: string | null }>(
      `select to_char(t.budget_fortnight_start, 'YYYY-MM-DD') as anchor
       from public.tenants t join public.tenant_memberships m on m.tenant_id=t.id
       where t.id=$1 and m.user_id=$2`,
      [scope.tenantId, scope.userId]
    );
    if (!anchorResult.rows[0]) throw new Error('Household spend unavailable');
    const anchor = anchorResult.rows[0].anchor;
    const fortnight = anchor ? currentFortnightPeriod(timeZone, anchor, now) : null;
    const result = await client.query<HouseholdSpendRow>(
      `select m.notes, p.in_week, p.in_month, p.in_fortnight, p.in_year
       from public.inventory_movements m
       join public.recipe_inventory_items i
         on i.id = m.inventory_item_id and i.tenant_id = m.tenant_id and i.item_kind = 'household'
       cross join lateral (
         select (m.created_at >= ($2::date::timestamp at time zone $6)
             and m.created_at < ($3::date::timestamp at time zone $6)) as in_week,
           (m.created_at >= ($4::date::timestamp at time zone $6)
             and m.created_at < ($5::date::timestamp at time zone $6)) as in_month,
           (m.created_at >= ($8::date::timestamp at time zone $6)
             and m.created_at < ($9::date::timestamp at time zone $6)) as in_fortnight,
           (m.created_at >= ($10::date::timestamp at time zone $6)
             and m.created_at < ($11::date::timestamp at time zone $6)) as in_year
       ) p
       where m.tenant_id = $1 and m.movement_type = 'purchase' and (m.source = 'shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')
         and (p.in_week or p.in_month or p.in_fortnight or p.in_year)
       limit $7`,
      [
        scope.tenantId,
        periods.week.start,
        periods.week.end,
        periods.month.start,
        periods.month.end,
        periods.timeZone,
        MAX_MOVEMENTS + 1,
        fortnight?.start ?? null,
        fortnight?.end ?? null,
        year.start,
        year.end,
      ]
    );
    if (result.rows.length > MAX_MOVEMENTS) throw new Error('Household spend limit exceeded');
    return {
      ...periods,
      year,
      weeklySpend: summarizeRecordedPurchases(result.rows.filter((row) => row.in_week)),
      monthlySpend: summarizeRecordedPurchases(result.rows.filter((row) => row.in_month)),
      yearlySpend: summarizeRecordedPurchases(result.rows.filter((row) => row.in_year)),
      fortnight,
      fortnightSpend: fortnight
        ? summarizeRecordedPurchases(result.rows.filter((row) => row.in_fortnight))
        : null,
    };
  });
}

export async function readMonthlyHouseholdSpend(
  scope: AuthenticatedDbScope,
  month: string,
  timeZone: string
): Promise<MonthlyPurchaseSpend> {
  const period = parsePurchaseMonth(month, timeZone);
  if (!period) throw new Error('Invalid household purchase month');
  return scopedTransaction(scope, async (client) => {
    const result = await client.query<{ notes: string | null }>(
      `select m.notes from public.inventory_movements m
       join public.recipe_inventory_items i
         on i.id = m.inventory_item_id and i.tenant_id = m.tenant_id and i.item_kind = 'household'
       where m.tenant_id = $1
         and m.movement_type = 'purchase' and (m.source = 'shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')
         and m.created_at >= ($2::date::timestamp at time zone $4)
         and m.created_at < ($3::date::timestamp at time zone $4)
       limit $5`,
      [scope.tenantId, period.start, period.end, period.timeZone, MAX_PURCHASES + 1]
    );
    if (result.rows.length > MAX_PURCHASES)
      throw new Error('Household purchase summary limit exceeded');
    return {
      month: period.month,
      timeZone: period.timeZone,
      ...summarizeRecordedPurchases(result.rows),
    };
  });
}
