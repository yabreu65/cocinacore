import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { readPurchasePriceHistory } from '@/lib/db/repositories/purchasePriceHistoryRepository';
import { parseHistoryIngredient } from '@/lib/inventory/purchase-price-history';

export async function GET(request: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const user = await requireUser(request, 'Unauthorized');
    if (!user.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    const params = request.nextUrl.searchParams;
    const ingredient = parseHistoryIngredient(params.get('ingredient'));
    if (!ingredient || [...params.keys()].length !== 1)
      return NextResponse.json(
        { error: 'Ingresá un ingrediente válido.' },
        { status: 400, headers }
      );
    const history = await readPurchasePriceHistory(
      { tenantId: user.tenant.tenantId, userId: user.id },
      ingredient
    );
    return NextResponse.json(history, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized')
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
    return NextResponse.json(
      { error: 'No se pudo consultar el historial de precios.' },
      { status: 500, headers }
    );
  }
}
