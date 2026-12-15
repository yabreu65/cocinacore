import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import {
  parsePurchaseMonth,
  summarizeRecordedPurchases,
  type MonthlyPurchaseSpend,
} from '@/lib/inventory/monthly-purchase-spend';

const MAX_PURCHASES = 10000;

export async function readMonthlyPurchaseSpend(
  scope: AuthenticatedDbScope,
  month: string,
  timeZone: string
): Promise<MonthlyPurchaseSpend> {
  const period = parsePurchaseMonth(month, timeZone);
  if (!period) throw new Error('Invalid purchase month');
  return scopedTransaction(scope, async (client) => {
    const result = await client.query<{ notes: string | null }>(
      `select m.notes from public.inventory_movements m
       where m.tenant_id = $1
         and m.movement_type = 'purchase' and (m.source = 'shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')
         and m.created_at >= ($2::date::timestamp at time zone $4)
         and m.created_at < ($3::date::timestamp at time zone $4)
       limit $5`,
      [scope.tenantId, period.start, period.end, period.timeZone, MAX_PURCHASES + 1]
    );
    if (result.rows.length > MAX_PURCHASES) throw new Error('Purchase summary limit exceeded');
    return {
      month: period.month,
      timeZone: period.timeZone,
      ...summarizeRecordedPurchases(result.rows),
    };
  });
}
