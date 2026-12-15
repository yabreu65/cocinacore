import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/server';
import { parsePurchaseMonth } from '@/lib/inventory/monthly-purchase-spend';
import {
  readReplenishment,
  confirmReplenishment,
} from '@/lib/db/repositories/replenishmentRepository';
const headers = { 'Cache-Control': 'private, no-store' };
const schema = z
  .object({
    key: z.string().min(1).max(200),
    quantity: z.string().regex(/^\d{1,8}(?:\.\d{1,4})?$/),
    unit: z.string().min(1).max(20),
  })
  .strict();
async function execute(request: NextRequest, write: boolean) {
  let user;
  try {
    user = await requireUser(request);
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  }
  if (!user.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  const params = request.nextUrl.searchParams;
  const zone = params.get('timeZone');
  if (!zone || [...params.keys()].length !== 1 || !parsePurchaseMonth('2026-01', zone))
    return NextResponse.json({ error: 'Zona horaria inválida.' }, { status: 400, headers });
  const scope = { tenantId: user.tenant.tenantId, userId: user.id };
  try {
    if (!write)
      return NextResponse.json({ items: await readReplenishment(scope, zone) }, { headers });
    const input = schema.safeParse(await request.json().catch(() => null));
    if (!input.success)
      return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400, headers });
    const item = await confirmReplenishment(
      scope,
      zone,
      input.data.key,
      input.data.quantity,
      input.data.unit
    );
    return item
      ? NextResponse.json({ item }, { status: 201, headers })
      : NextResponse.json(
          { error: 'La reposición cambió o ya está en la lista. Volvé a consultar.' },
          { status: 409, headers }
        );
  } catch {
    return NextResponse.json(
      { error: 'No se pudo consultar o confirmar la reposición.' },
      { status: 500, headers }
    );
  }
}
export const GET = (request: NextRequest) => execute(request, false);
export const POST = (request: NextRequest) => execute(request, true);
