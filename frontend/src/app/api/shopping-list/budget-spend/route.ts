import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { readBudgetSpend } from '@/lib/db/repositories/budgetSpendRepository';
import { currentBudgetPeriods } from '@/lib/inventory/household-budget';

export async function GET(request: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const user = await requireUser(request, 'Unauthorized');
    if (!user.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    const params = request.nextUrl.searchParams;
    const zone = params.get('timeZone');
    const now = new Date();
    if (!zone || [...params.keys()].length !== 1 || !currentBudgetPeriods(zone, now))
      return NextResponse.json({ error: 'Zona horaria inválida.' }, { status: 400, headers });
    const result = await readBudgetSpend(
      { tenantId: user.tenant.tenantId, userId: user.id },
      zone,
      now
    );
    return NextResponse.json(result, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized')
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    return NextResponse.json(
      { error: 'No se pudo consultar el gasto del período.' },
      { status: 500, headers }
    );
  }
}
