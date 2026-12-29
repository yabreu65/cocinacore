import { NextResponse, type NextRequest } from 'next/server';
import { parsePlanningHorizon } from '@/lib/meal-planner/planning-horizon';
import { requireUser } from '@/lib/auth/server';
import { readMealPlanBudgetContext } from '@/lib/db/repositories/mealPlanBudgetRepository';
import { withShoppingProposalSource } from '@/lib/db/repositories/shoppingProposalRepository';
import { assessPurchaseBudget } from '@/lib/meal-planner/budget-planning';
import { ShoppingListIdSchema } from '@/lib/validation';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: NextRequest) {
  let user;
  try {
    user = await requireUser(request);
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  }
  if (!user.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  const params = request.nextUrl.searchParams;
  const id = params.get('mealPlanId');
  const horizon = parsePlanningHorizon(params.get('horizon'));
  if (
    !id ||
    !ShoppingListIdSchema.safeParse(id).success ||
    horizon === null ||
    [...params.keys()].length !== 2
  )
    return NextResponse.json({ error: 'Menú u horizonte inválido.' }, { status: 400, headers });
  const scope = { tenantId: user.tenant.tenantId, userId: user.id };
  try {
    const context = await readMealPlanBudgetContext(scope);
    return await withShoppingProposalSource(
      scope,
      id,
      horizon,
      (_client, source) => {
        if (source.status === 'not_found')
          return NextResponse.json({ error: 'Menú no encontrado.' }, { status: 404, headers });
        if (source.status !== 'loaded')
          return NextResponse.json(
            { error: 'No se pudo evaluar el menú con los datos actuales.' },
            { status: 409, headers }
          );
        if (!context) return NextResponse.json({ status: 'not_configured' }, { headers });
        return NextResponse.json(
          assessPurchaseBudget(
            context.target,
            source.proposal,
            source.inventoryItems,
            context.history
          ),
          { headers }
        );
      }
    );
  } catch {
    return NextResponse.json(
      { error: 'No se pudo evaluar el presupuesto.' },
      { status: 500, headers }
    );
  }
}
