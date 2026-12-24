import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';
import { scopedTransaction } from '@/lib/db';
import {
  getAiSpendConsole,
  setAiSpendBudget,
  setAiSpendHouseholdLimit,
  removeAiSpendHouseholdLimit,
  setAiSpendEnabled,
  rollAiSpendPeriod,
  sweepAbandonedAiSpendReservations,
  MICRO_USD_PER_DOLLAR,
  type AiSpendConsoleData,
} from '@/lib/ai/spend-console';
import { serverLogger } from '@/lib/serverLogger';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

const microFromUsd = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * MICRO_USD_PER_DOLLAR);
};

type OwnerAccess = { user: Awaited<ReturnType<typeof requireUser>>; tenantId: string } | { response: NextResponse };

async function requirePlatformOwner(request: NextRequest): Promise<OwnerAccess> {
  let user;
  try {
    user = await requireUser(request);
  } catch {
    return { response: NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers }) };
  }
  const tenantId = user.tenant?.tenantId ?? null;
  let owner = false;
  try {
    owner = tenantId !== null && (await isPlatformOwner(user));
  } catch {
    return { response: NextResponse.json({ error: 'Consulta no disponible' }, { status: 503, headers }) };
  }
  if (!owner || tenantId === null) {
    return { response: NextResponse.json({ error: 'Forbidden' }, { status: 403, headers }) };
  }
  return { user, tenantId };
}

export async function GET(request: NextRequest) {
  const access = await requirePlatformOwner(request);
  if ('response' in access) return access.response;
  try {
    const data = await scopedTransaction({ tenantId: access.tenantId, userId: access.user.id }, getAiSpendConsole);
    return NextResponse.json(data, { headers });
  } catch {
    return NextResponse.json({ error: 'Consulta no disponible' }, { status: 503, headers });
  }
}

export async function POST(request: NextRequest) {
  const access = await requirePlatformOwner(request);
  if ('response' in access) return access.response;
  const user = access.user;
  try {
    const body: unknown = await request.json().catch(() => null);
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400, headers });
    }
    const action = (body as Record<string, unknown>).action;
    if (action === 'sweep') {
      const swept = await sweepAbandonedAiSpendReservations(user.id);
      return NextResponse.json({ ok: true, swept }, { headers });
    }
    // All administrative mutations run in one scoped transaction with audit.
    const actor = user.id;
    const result = await scopedTransaction({ tenantId: access.tenantId, userId: user.id }, async (client) => {
      switch (action) {
        case 'set_budget': {
          const usd = microFromUsd((body as Record<string, unknown>).monthlyBudgetUsd);
          if (usd === null) return null;
          return setAiSpendBudget(client, actor, usd);
        }
        case 'set_enabled': {
          const value = (body as Record<string, unknown>).enabled;
          if (typeof value !== 'boolean') return null;
          return setAiSpendEnabled(client, actor, value);
        }
        case 'set_household_limit': {
          const tenantId = (body as Record<string, unknown>).tenantId;
          if (typeof tenantId !== 'string') return null;
          const usd = microFromUsd((body as Record<string, unknown>).limitUsd);
          if (usd === null) return null;
          return setAiSpendHouseholdLimit(client, actor, tenantId, usd);
        }
        case 'remove_household_limit': {
          const tenantId = (body as Record<string, unknown>).tenantId;
          if (typeof tenantId !== 'string') return null;
          return removeAiSpendHouseholdLimit(client, actor, tenantId);
        }
        case 'roll_period': {
          return rollAiSpendPeriod(client, actor);
        }
        default:
          return null;
      }
    });
    if (result === null) {
      return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400, headers });
    }
    const data: AiSpendConsoleData = await scopedTransaction({ tenantId: access.tenantId, userId: access.user.id }, getAiSpendConsole);
    return NextResponse.json({ ok: true, ...data }, { headers });
  } catch (error) {
    serverLogger.error('ai_spend.console_action_failed', {
      reason: error instanceof Error ? error.name : 'unknown',
    });
    return NextResponse.json({ error: 'Consulta no disponible' }, { status: 503, headers });
  }
}
