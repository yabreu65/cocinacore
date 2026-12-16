import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { createLeftoverSchema, changeLeftoverSchema } from '@/lib/leftovers/contract';
import { validateDraft } from '@/lib/leftovers/leftover-draft';
import {
  listLeftovers,
  createLeftover,
  changeLeftover,
  LeftoverConflict,
  LeftoverNotFound,
} from '@/lib/db/repositories/leftoversRepository';
import { serverLogger } from '@/lib/serverLogger';
const headers = { 'Cache-Control': 'private, no-store' };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });
async function scopeFor(request: NextRequest) {
  try {
    const user = await requireUser(request);
    return user.tenant ? { tenantId: user.tenant.tenantId, userId: user.id } : null;
  } catch {
    return null;
  }
}
function failure(error: unknown) {
  if (error instanceof LeftoverNotFound) return json({ error: 'No se encontró esta comida.' }, 404);
  if (error instanceof LeftoverConflict) return json({ error: error.message }, 409);
  serverLogger.warn('leftovers_operation_failed', { code: 'internal_error' });
  return json(
    { error: 'No se pudo completar la operación. Revisa tus comidas antes de volver a intentar.' },
    503
  );
}
export async function GET(request: NextRequest) {
  const scope = await scopeFor(request);
  if (!scope) return json({ error: 'Unauthorized' }, 401);
  try {
    return json({ items: await listLeftovers(scope), now: Date.now() });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: NextRequest) {
  const scope = await scopeFor(request);
  if (!scope) return json({ error: 'Unauthorized' }, 401);
  const parsed = createLeftoverSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return json({ error: 'Revisa el nombre, las porciones y la fecha de preparación.' }, 400);
  const issue = validateDraft(parsed.data);
  if (issue) return json({ error: issue }, 400);
  try {
    return json({ item: await createLeftover(scope, parsed.data) }, 201);
  } catch (e) {
    return failure(e);
  }
}
export async function PATCH(request: NextRequest) {
  const scope = await scopeFor(request);
  if (!scope) return json({ error: 'Unauthorized' }, 401);
  const parsed = changeLeftoverSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Revisa las porciones que deseas registrar.' }, 400);
  try {
    return json({ item: await changeLeftover(scope, parsed.data) });
  } catch (e) {
    return failure(e);
  }
}
