import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { checkRateLimit } from '@/lib/rate-limit';
import { getOpenAIApiKey } from '@/lib/ai/openai-config';
import { extractReceipt, readReceiptImage } from '@/lib/inventory/receipt-scan';
import { isReceiptImported } from '@/lib/db/repositories/receiptRepository';

const headers = { 'Cache-Control': 'private, no-store' };
export async function POST(request: NextRequest) {
  let user;
  try {
    user = await requireUser(request, 'Unauthorized');
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  }
  if (!user.tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  let image;
  try {
    image = await readReceiptImage(request);
  } catch {
    return NextResponse.json(
      { error: 'Usa una foto JPEG, PNG o WebP de hasta 1,8 MB.' },
      { status: 400, headers }
    );
  }
  const scope = { tenantId: user.tenant.tenantId, userId: user.id };
  try {
    if (await isReceiptImported(scope, image.imageHash))
      return NextResponse.json({ error: 'Esta foto ya fue registrada.' }, { status: 409, headers });
    if (!getOpenAIApiKey())
      return NextResponse.json(
        { error: 'El escáner no está disponible. Puedes introducir los productos manualmente.' },
        { status: 503, headers }
      );
    const limit = await checkRateLimit('receipt-scan-user', user.id, undefined, {
      requireSharedStore: true,
      signal: request.signal,
    });
    const tenantLimit = limit.success
      ? await checkRateLimit('receipt-scan-tenant', scope.tenantId, undefined, {
          requireSharedStore: true,
          signal: request.signal,
        })
      : limit;
    if (!tenantLimit.success)
      return NextResponse.json(
        { error: 'Escáner temporalmente no disponible o límite alcanzado.' },
        { status: tenantLimit.storage === 'unavailable' ? 503 : 429, headers }
      );
    return NextResponse.json(
      {
        draft: await extractReceipt(image.bytes, image.mime, request.signal),
        imageHash: image.imageHash,
      },
      { headers }
    );
  } catch {
    return NextResponse.json(
      {
        error: 'No se pudo leer la factura. Revisa la foto o introduce los productos manualmente.',
      },
      { status: 502, headers }
    );
  }
}
