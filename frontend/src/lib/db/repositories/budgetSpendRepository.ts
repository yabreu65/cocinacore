import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import { currentBudgetPeriods, type BudgetSpend } from '@/lib/inventory/household-budget';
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
    const result = await client.query<{
      notes: string | null;
      in_week: boolean;
      in_month: boolean;
    }>(
      `select m.notes, p.in_week, p.in_month
       from public.inventory_movements m
       cross join lateral (
         select (m.created_at >= ($2::date::timestamp at time zone $6)
             and m.created_at < ($3::date::timestamp at time zone $6)) as in_week,
           (m.created_at >= ($4::date::timestamp at time zone $6)
             and m.created_at < ($5::date::timestamp at time zone $6)) as in_month
       ) p
       where m.tenant_id = $1 and m.movement_type = 'purchase' and (m.source = 'shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')
         and (p.in_week or p.in_month)
       limit $7`,
      [
        scope.tenantId,
        periods.week.start,
        periods.week.end,
        periods.month.start,
        periods.month.end,
        periods.timeZone,
        MAX_MOVEMENTS + 1,
      ]
    );
    if (result.rows.length > MAX_MOVEMENTS) throw new Error('Budget spend limit exceeded');
    return {
      ...periods,
      weeklySpend: summarizeRecordedPurchases(result.rows.filter((row) => row.in_week)),
      monthlySpend: summarizeRecordedPurchases(result.rows.filter((row) => row.in_month)),
    };
  });
}
