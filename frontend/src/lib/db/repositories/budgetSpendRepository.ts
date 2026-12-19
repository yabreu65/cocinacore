import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import { currentBudgetPeriods, currentFortnightPeriod, type BudgetSpend } from '@/lib/inventory/household-budget';
import { summarizeRecordedPurchases } from '@/lib/inventory/monthly-purchase-spend';

const MAX_MOVEMENTS = 10000;

export async function readBudgetSpend(
  scope: AuthenticatedDbScope,
  timeZone: string,
  now = new Date()
): Promise<BudgetSpend> {
  const periods = currentBudgetPeriods(timeZone, now);
  if (!periods) throw new Error('Invalid budget periods');
  return scopedTransaction(scope, async (client) => {
    const anchorResult = await client.query<{ anchor: string | null }>(
      `select to_char(t.budget_fortnight_start, 'YYYY-MM-DD') as anchor
       from public.tenants t join public.tenant_memberships m on m.tenant_id=t.id
       where t.id=$1 and m.user_id=$2`, [scope.tenantId, scope.userId]
    );
    if (!anchorResult.rows[0]) throw new Error('Household budget unavailable');
    const anchor = anchorResult.rows[0].anchor;
    const fortnight = anchor ? currentFortnightPeriod(timeZone, anchor, now) : null;
    const result = await client.query<{
      notes: string | null;
      in_week: boolean;
      in_month: boolean;
      in_fortnight: boolean;
    }>(
      `select m.notes, p.in_week, p.in_month, p.in_fortnight
       from public.inventory_movements m
       join public.recipe_inventory_items i
         on i.id = m.inventory_item_id and i.tenant_id = m.tenant_id and i.item_kind = 'food'
       cross join lateral (
         select (m.created_at >= ($2::date::timestamp at time zone $6)
             and m.created_at < ($3::date::timestamp at time zone $6)) as in_week,
           (m.created_at >= ($4::date::timestamp at time zone $6)
             and m.created_at < ($5::date::timestamp at time zone $6)) as in_month,
           (m.created_at >= ($8::date::timestamp at time zone $6)
             and m.created_at < ($9::date::timestamp at time zone $6)) as in_fortnight
       ) p
       where m.tenant_id = $1 and m.movement_type = 'purchase' and (m.source = 'shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')
         and (p.in_week or p.in_month or p.in_fortnight)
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
      ]
    );
    if (result.rows.length > MAX_MOVEMENTS) throw new Error('Budget spend limit exceeded');
    return {
      ...periods,
      weeklySpend: summarizeRecordedPurchases(result.rows.filter((row) => row.in_week)),
      monthlySpend: summarizeRecordedPurchases(result.rows.filter((row) => row.in_month)),
      fortnight,
      fortnightSpend: fortnight ? summarizeRecordedPurchases(result.rows.filter((row) => row.in_fortnight)) : null,
    };
  });
}
