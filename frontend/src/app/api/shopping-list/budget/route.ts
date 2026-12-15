import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { parseBudgetSettings } from '@/lib/inventory/budget-settings';
import {
  readHouseholdBudget,
  updateHouseholdBudget,
} from '@/lib/db/repositories/householdBudgetRepository';

const headers = { 'Cache-Control': 'private, no-store' };

async function execute(request: NextRequest, write: boolean) {
  try {
    const user = await requireUser(request, 'Unauthorized');
    if (!user.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    const scope = { tenantId: user.tenant.tenantId, userId: user.id };
    if ([...request.nextUrl.searchParams.keys()].length > 0)
      return NextResponse.json({ error: 'Parámetros inválidos.' }, { status: 400, headers });
    if (write) {
      const settings = parseBudgetSettings(await request.json().catch(() => null));
      if (!settings)
        return NextResponse.json(
          { error: 'Revisá los límites, moneda y zona horaria.' },
          { status: 400, headers }
        );
      const saved = await updateHouseholdBudget(scope, settings);
      return saved
        ? NextResponse.json(saved, { headers })
        : NextResponse.json(
            { error: 'Solo el propietario o administrador puede modificar el presupuesto.' },
            { status: 403, headers }
          );
    }
    const result = await readHouseholdBudget(scope);
    return result
      ? NextResponse.json(result, { headers })
      : NextResponse.json({ error: 'No tenés acceso a esta familia.' }, { status: 403, headers });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized')
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    return NextResponse.json(
      { error: 'No se pudo consultar o guardar el presupuesto.' },
      { status: 500, headers }
    );
  }
}
export function GET(request: NextRequest) {
  return execute(request, false);
}
export function PUT(request: NextRequest) {
  return execute(request, true);
}
