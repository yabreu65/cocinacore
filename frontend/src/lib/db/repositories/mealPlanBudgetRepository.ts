import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import { readHouseholdBudget } from './householdBudgetRepository';
import { readBudgetSpend } from './budgetSpendRepository';
import { purchaseNowTarget, type HistoricalPrice } from '@/lib/meal-planner/budget-planning';

export async function readMealPlanBudgetContext(scope: AuthenticatedDbScope) {
  const household = await readHouseholdBudget(scope);
  if (!household?.settings) return null;
  const spend = await readBudgetSpend(scope, household.settings.timeZone);
  const target = purchaseNowTarget(household.settings, spend);
  if (!target) return null;
  const history = await scopedTransaction(scope, async (client) => {
    const result = await client.query<HistoricalPrice>(
      `select normalized_name, trim_scale(quantity)::text as quantity, unit, notes, created_at
       from public.inventory_movements
       where tenant_id=$1 and movement_type='purchase' and (source='shopping_list' or source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')
         and notes like 'shopping_purchase_v1:%'
       order by created_at desc,id desc limit 250`,
      [scope.tenantId]
    );
    return result.rows;
  });
  return { target, history };
}
