import { type NextRequest } from 'next/server';
import {
  billingAccess,
  billingError,
  billingFailure,
  billingJson,
  billingMutationAllowed,
  isBillingId,
} from '@/lib/billing/http';
import { getOwnerBilling, saveOffer, decidePayment } from '@/lib/billing/repository';
import { isCountry, isPlan, parsePriceMinor } from '@/lib/billing/domain';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  try {
    const access = await billingAccess(request, true);
    if ('response' in access) return access.response;
    const raw = request.nextUrl.searchParams.get('page') ?? '1';
    if (!/^[1-9]\d{0,5}$/.test(raw)) return billingError('Página inválida.', 400);
    return billingJson(await getOwnerBilling(access.user, Number(raw)));
  } catch (error) {
    return billingFailure(error);
  }
}
export async function POST(request: NextRequest) {
  try {
    if (!billingMutationAllowed(request)) return billingError('Solicitud inválida.', 403);
    const access = await billingAccess(request, true);
    if ('response' in access) return access.response;
    const length = Number(request.headers.get('content-length'));
    if (!Number.isSafeInteger(length) || length <= 0 || length > 8192)
      return billingError('Solicitud inválida.', 413);
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return billingError('Solicitud inválida.', 400);
    const b = body as Record<string, unknown>;
    if (b.action === 'offer') {
      const price = parsePriceMinor(b.price);
      const bank = typeof b.bank === 'string' ? b.bank.trim() : '';
      if (
        !isPlan(b.plan) ||
        !isCountry(b.country) ||
        price === null ||
        bank.length < 5 ||
        bank.length > 1000 ||
        typeof b.enabled !== 'boolean'
      )
        return billingError('Revisá el precio y los datos bancarios.', 400);
      await saveOffer(access.user, {
        plan: b.plan,
        country: b.country,
        price,
        bank,
        enabled: b.enabled,
      });
      return billingJson({ ok: true });
    }
    if (
      b.action === 'decide' &&
      typeof b.id === 'string' &&
      isBillingId(b.id) &&
      (b.decision === 'approved' || b.decision === 'rejected')
    ) {
      const note = typeof b.note === 'string' ? b.note.trim() : '';
      if (
        note.length > 500 ||
        (b.decision === 'approved' && b.bankVerified !== true) ||
        (b.decision === 'rejected' && !note)
      )
        return billingError('Confirmá la verificación o indicá el motivo del rechazo.', 400);
      if (!(await decidePayment(access.user, b.id, b.decision, note || null)))
        return billingError('El comprobante ya fue resuelto o no existe.', 409);
      return billingJson({ ok: true });
    }
    return billingError('Solicitud inválida.', 400);
  } catch (error) {
    return billingFailure(error);
  }
}
