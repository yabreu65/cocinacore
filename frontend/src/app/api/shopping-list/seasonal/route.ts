import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { loadPersistedRecipeContext } from '@/lib/recipes/persisted-context';
import { seasonalGuide } from '@/lib/inventory/seasonal';

const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(request: NextRequest) {
  const user = await requireUser(request).catch(() => null);
  if (!user?.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  try {
    const context = await loadPersistedRecipeContext(user.id, user.tenant.tenantId, true);
    return NextResponse.json(seasonalGuide(context, new Date()), { headers });
  } catch {
    return NextResponse.json(
      { error: 'No se pudo consultar la guía de temporada.' },
      { status: 503, headers }
    );
  }
}
