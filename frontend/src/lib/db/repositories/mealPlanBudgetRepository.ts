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
      `select m.normalized_name, trim_scale(m.quantity)::text as quantity, m.unit, m.notes, m.created_at
       from public.inventory_movements m
       join public.recipe_inventory_items i on i.id=m.inventory_item_id and i.tenant_id=m.tenant_id and i.item_kind='food'
       where m.tenant_id=$1 and m.movement_type='purchase' and (m.source='shopping_list' or m.source ~ '^receipt_v1:[0-9a-f]{64}:[0-9a-f]{64}$')
         and m.notes like 'shopping_purchase_v1:%'
       order by m.created_at desc,m.id desc limit 250`,
      [scope.tenantId]
    );
    return result.rows;
  });
  return { target, history };
}
