import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { validateFoodPhoto } from '@/lib/inventory/food-photo';
import { confirmFoodPhoto, FoodPhotoConflict } from '@/lib/db/repositories/foodPhotoRepository';
import { serverLogger } from '@/lib/serverLogger';

const headers = { 'Cache-Control': 'private, no-store' };
export async function POST(request: NextRequest) {
  let user;
  try {
    user = await requireUser(request, 'Unauthorized');
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  }
  if (!user.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  const raw: unknown = await request.json().catch(() => null);
  const draft = validateFoodPhoto(raw);
  if (!draft.ok) return NextResponse.json({ error: draft.error }, { status: 400, headers });
  try {
    return NextResponse.json(
      await confirmFoodPhoto({ tenantId: user.tenant.tenantId, userId: user.id }, draft),
      { status: 201, headers }
    );
  } catch (error) {
    if (error instanceof FoodPhotoConflict)
      return NextResponse.json(
        {
          code: error.code,
          error:
            error.code === 'duplicate_photo'
              ? 'Esta fotografía ya fue registrada. No se duplicaron alimentos.'
              : 'Ya existe un alimento en tu despensa. Actualiza la lista y confirma si es un lote nuevo.',
        },
        { status: 409, headers }
      );
    serverLogger.warn('food_photo_confirm_failed', { code: 'internal_error' });
    return NextResponse.json(
      { error: 'No se pudo confirmar el ingreso. Revisa tu despensa antes de volver a intentar.' },
      { status: 500, headers }
    );
  }
}
