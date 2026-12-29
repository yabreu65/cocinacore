import { type NextRequest } from 'next/server';
import {
  billingAccess,
  billingError,
  billingFailure,
  billingJson,
  billingMutationAllowed,
  billingUploadAllowed,
} from '@/lib/billing/http';
import { getCustomerBilling, submitPayment } from '@/lib/billing/repository';
import {
  isCountry,
  MAX_RECEIPT_BYTES,
  normalizeReference,
  receiptMime,
} from '@/lib/billing/domain';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const access = await billingAccess(request);
    if ('response' in access) return access.response;
    return billingJson(await getCustomerBilling(access.user));
  } catch (error) {
    return billingFailure(error);
  }
}
export async function POST(request: NextRequest) {
  try {
    if (!billingMutationAllowed(request)) return billingError('Solicitud inválida.', 403);
    const access = await billingAccess(request);
    if ('response' in access) return access.response;
    if (!['owner', 'admin'].includes(access.user.tenant!.role))
      return billingError('Se requiere permiso de administración.', 403);
    const length = Number(request.headers.get('content-length'));
    if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_RECEIPT_BYTES + 65536)
      return billingError('El comprobante debe pesar hasta 2 MB.', 413);
    if (!(await billingUploadAllowed(access.user.id)))
      return billingError('Intentá nuevamente más tarde.', 429);
    const form = await request.formData();
    const country = form.get('country'),
      version = form.get('version');
    const reference = normalizeReference(form.get('reference')),
      file = form.get('receipt');
    if (
      !isCountry(country) ||
      typeof version !== 'string' ||
      !Number.isFinite(Date.parse(version)) ||
      !reference ||
      !(file instanceof File) ||
      file.size > MAX_RECEIPT_BYTES
    )
      return billingError('Revisá el país, la referencia y el comprobante.', 400);
    const bytes = new Uint8Array(await file.arrayBuffer()),
      mime = receiptMime(bytes);
    if (!mime) return billingError('Adjuntá una imagen PNG o JPG válida.', 400);
    const id = await submitPayment(access.user, {
      country,
      offerVersion: version,
      reference,
      mime,
      receipt: Buffer.from(bytes),
    });
    if (!id)
      return billingError('La tarifa cambió o ya no está disponible. Actualizá la página.', 409);
    return billingJson({ id });
  } catch (error) {
    return billingFailure(error);
  }
}
