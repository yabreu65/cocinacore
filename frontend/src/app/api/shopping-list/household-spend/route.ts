import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import {
  readHouseholdSpend,
  readMonthlyHouseholdSpend,
} from '@/lib/db/repositories/householdSpendRepository';
import { currentBudgetPeriods } from '@/lib/inventory/household-budget';
import { parsePurchaseMonth } from '@/lib/inventory/monthly-purchase-spend';

export async function GET(request: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const user = await requireUser(request, 'Unauthorized');
    if (!user.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    const params = request.nextUrl.searchParams;
    const keys = [...params.keys()];
    const zone = params.get('timeZone');
    const month = params.get('month');
    const scope = { tenantId: user.tenant.tenantId, userId: user.id };
    if (month !== null) {
      const period = keys.length === 2 ? parsePurchaseMonth(month, zone) : null;
      if (!period)
        return NextResponse.json(
          { error: 'Seleccioná un mes y una zona horaria válidos.' },
          { status: 400, headers }
        );
      const data = await readMonthlyHouseholdSpend(scope, period.month, period.timeZone);
      return NextResponse.json(data, { headers });
    }
    const now = new Date();
    if (!zone || keys.length !== 1 || !currentBudgetPeriods(zone, now))
      return NextResponse.json(
        { error: 'Zona horaria inválida.' },
        { status: 400, headers }
      );
    const result = await readHouseholdSpend(scope, zone, now);
    return NextResponse.json(result, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized')
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    return NextResponse.json(
      { error: 'No se pudo consultar el gasto en productos del hogar.' },
      { status: 500, headers }
    );
  }
}
