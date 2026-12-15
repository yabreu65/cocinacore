import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { readHouseholdBudget } from '@/lib/db/repositories/householdBudgetRepository';
import { readMonthlyPurchaseSpend } from '@/lib/db/repositories/monthlyPurchaseSpendRepository';
import { closedComparisonMonths, compareClosedSpending } from '@/lib/inventory/savings-indicators';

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
  const zone = params.get('timeZone');
  if (!zone || [...params.keys()].length !== 1 || !closedComparisonMonths(zone))
    return NextResponse.json({ error: 'Zona horaria inválida.' }, { status: 400, headers });
  const scope = { tenantId: user.tenant.tenantId, userId: user.id };
  try {
    const settings = await readHouseholdBudget(scope);
    if (!settings)
      return NextResponse.json(
        { error: 'No tenés acceso a esta familia.' },
        { status: 403, headers }
      );
    const periods = closedComparisonMonths(settings.settings?.timeZone ?? zone);
    if (!periods) throw new Error('Invalid periods');
    const [latest, previous] = await Promise.all([
      readMonthlyPurchaseSpend(scope, periods.latest.month, periods.latest.timeZone),
      readMonthlyPurchaseSpend(scope, periods.previous.month, periods.previous.timeZone),
    ]);
    return NextResponse.json(compareClosedSpending(latest, previous), { headers });
  } catch {
    return NextResponse.json(
      { error: 'No se pudo consultar la evolución del gasto.' },
      { status: 500, headers }
    );
  }
}
