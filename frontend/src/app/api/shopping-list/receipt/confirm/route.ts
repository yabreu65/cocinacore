import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { validateReceipt } from '@/lib/inventory/receipt-import';
import { confirmReceipt, DuplicateReceiptError } from '@/lib/db/repositories/receiptRepository';

const headers = { 'Cache-Control': 'private, no-store' };
export async function POST(request: NextRequest) {
  let user;
  try {
    user = await requireUser(request, 'Unauthorized');
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  }
  if (!user.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  const body: unknown = await request.json().catch(() => null);
  const validated = validateReceipt(body);
  if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400, headers });
  try {
    return NextResponse.json(
      await confirmReceipt({ tenantId: user.tenant.tenantId, userId: user.id }, validated.receipt),
      { status: 201, headers }
    );
  } catch (error) {
    if (error instanceof DuplicateReceiptError)
      return NextResponse.json(
        { error: 'Esta factura ya está registrada en tu familia.' },
        { status: 409, headers }
      );
    return NextResponse.json(
      {
        error:
          'No se pudo registrar la factura. Consulta el historial antes de volver a confirmar.',
      },
      { status: 500, headers }
    );
  }
}
