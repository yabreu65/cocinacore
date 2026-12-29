import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';
import { checkRateLimit } from '@/lib/rate-limit';

export const billingHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};
export function billingError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: billingHeaders });
}
export function billingJson(data: unknown) {
  return NextResponse.json(data, { headers: billingHeaders });
}
export function billingMutationAllowed(request: NextRequest) {
  return request.headers.get('x-cocina-billing') === '1';
}
export async function billingAccess(request: NextRequest, owner = false) {
  let user;
  try {
    user = await requireUser(request);
  } catch {
    return { response: billingError('Iniciá sesión para continuar.', 401) } as const;
  }
  if (!user.tenant)
    return {
      response: billingError('Se requiere una cuenta de hogar o profesional.', 403),
    } as const;
  if (owner && !(await isPlatformOwner(user)))
    return { response: billingError('Acceso denegado.', 403) } as const;
  return { user } as const;
}
export async function billingUploadAllowed(userId: string) {
  const result = await checkRateLimit('billing-submit', userId, undefined, {
    requireSharedStore: true,
  });
  return result.success;
}
export function billingFailure(error: unknown) {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505')
    return billingError('Ya existe un comprobante pendiente o una referencia registrada.', 409);
  return billingError('No se pudo completar la operación. Intentá nuevamente.', 503);
}
export const isBillingId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
