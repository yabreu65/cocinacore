import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { readMonthlyPurchaseSpend } from '@/lib/db/repositories/monthlyPurchaseSpendRepository';
import { parsePurchaseMonth } from '@/lib/inventory/monthly-purchase-spend';

export async function GET(request: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const user = await requireUser(request, 'Unauthorized');
    if (!user.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    const params = request.nextUrl.searchParams;
    const period = parsePurchaseMonth(params.get('month'), params.get('timeZone'));
    if (!period || [...params.keys()].length !== 2)
      return NextResponse.json(
        { error: 'Seleccioná un mes y una zona horaria válidos.' },
        { status: 400, headers }
      );
    const data = await readMonthlyPurchaseSpend(
      { tenantId: user.tenant.tenantId, userId: user.id },
      period.month,
      period.timeZone
    );
    return NextResponse.json(data, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized')
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    return NextResponse.json(
      { error: 'No se pudo consultar el gasto registrado.' },
      { status: 500, headers }
    );
  }
}
