import { type NextRequest, NextResponse } from 'next/server';
import {
  billingAccess,
  billingError,
  billingFailure,
  billingHeaders,
  isBillingId,
} from '@/lib/billing/http';
import { getReceipt } from '@/lib/billing/repository';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await billingAccess(request, true);
    if ('response' in access) return access.response;
    const { id } = await context.params;
    if (!isBillingId(id)) return billingError('Comprobante inexistente.', 404);
    const receipt = await getReceipt(access.user, id);
    if (!receipt) return billingError('Comprobante inexistente.', 404);
    const ext = receipt.receipt_type === 'image/png' ? 'png' : 'jpg';
    return new NextResponse(new Uint8Array(receipt.receipt), {
      headers: {
        ...billingHeaders,
        'Content-Type': receipt.receipt_type,
        'Content-Disposition': 'attachment; filename="comprobante-' + id + '.' + ext + '"',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    return billingFailure(error);
  }
}
