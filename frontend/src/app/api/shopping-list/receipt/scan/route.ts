import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { checkRateLimit } from '@/lib/rate-limit';
import { getOpenAIApiKey, getOpenAIModel } from '@/lib/ai/openai-config';
import { extractReceipt, readReceiptImage, ReceiptScanError } from '@/lib/inventory/receipt-scan';
import { isReceiptImported } from '@/lib/db/repositories/receiptRepository';
import { AiSpendDeniedError } from '@/lib/ai/spend-control';
import { aiSpendDeniedResponse, buildAiSpendContext } from '@/lib/ai/spend-context';

import { serverLogger } from '@/lib/serverLogger';

const headers = { 'Cache-Control': 'private, no-store' };
// Hard output ceiling declared by extractReceipt's generateOpenAIResponse call.
const RECEIPT_MAX_OUTPUT_TOKENS = 4000;
export async function POST(request: NextRequest) {
  const requestId = crypto.randomUUID();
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
        {
          error:
            'El servicio de reconocimiento no está configurado. Vuelve a Compras para registrar los productos manualmente.',
        },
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
        {
          error:
            tenantLimit.storage === 'unavailable'
              ? 'El escáner no está disponible temporalmente. Intenta más tarde.'
              : 'Alcanzaste el límite de lecturas. Intenta más tarde.',
        },
        { status: tenantLimit.storage === 'unavailable' ? 503 : 429, headers }
      );
    return NextResponse.json(
      {
        draft: await extractReceipt(
          image.bytes,
          image.mime,
          request.signal,
          buildAiSpendContext(user, 'receipt', getOpenAIModel(), RECEIPT_MAX_OUTPUT_TOKENS)
        ),
        imageHash: image.imageHash,
      },
      { headers }
    );
  } catch (error) {
    if (error instanceof AiSpendDeniedError) {
      serverLogger.info('receipt_scan.spend_denied', { requestId, reason: error.reason });
      return NextResponse.json(aiSpendDeniedResponse(error.reason), { status: 503, headers });
    }
    const code = error instanceof ReceiptScanError ? error.code : 'internal_error';
    const failures = {
      invalid_document: {
        status: 422,
        error:
          'La imagen no parece un ticket de supermercado con productos identificables. Elige una factura válida.',
      },
      unreadable: {
        status: 422,
        error:
          'No se distinguen los productos del ticket. Toma otra foto completa, nítida y sin reflejos.',
      },
      provider_unavailable: {
        status: 503,
        error:
          'El servicio de reconocimiento no está disponible temporalmente. Intenta nuevamente más tarde.',
      },
      provider_timeout: {
        status: 504,
        error: 'La lectura tardó demasiado. Intenta nuevamente con una foto más nítida.',
      },
      invalid_response: {
        status: 502,
        error:
          'No pudimos obtener una lectura válida. Intenta nuevamente o registra los productos desde Compras.',
      },
      cancelled: { status: 408, error: 'Lectura cancelada. Puedes volver a intentarlo.' },
      internal_error: {
        status: 500,
        error: 'No se pudo completar la lectura. Intenta nuevamente más tarde.',
      },
    } as const;
    const failure = failures[code];
    serverLogger.warn('receipt_scan_failed', {
      code,
      status: failure.status,
      ...(error instanceof ReceiptScanError && error.providerStatus !== undefined
        ? { providerStatus: error.providerStatus }
        : {}),
    });
    return NextResponse.json({ error: failure.error, code }, { status: failure.status, headers });
  }
}
