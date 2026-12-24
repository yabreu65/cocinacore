/**
 * PC04.1 — centralized AI spend control (backend).
 *
 * Money is integer micro-USD (1e-6 USD) end to end: the platform budget, the
 * household limits, the reservations and every estimate. PostgreSQL is the
 * financial source of truth: the migration-038 gate function
 * `public.request_ai_spend_reservation` serializes concurrent callers on the
 * budget row lock and records either a reservation or a rejection atomically.
 * Redis is deliberately not consulted here; the route rate limiters already
 * fail closed on Redis unavailability.
 *
 * Guarantee shape (documented, not absolute): the gate prevents *conservatively
 * estimated* spend from exceeding the budget. Real costs can exceed the
 * estimate when a model ignores the max-token ceiling or when concurrent calls
 * cross a month boundary; reconciliation then records the true amount and the
 * next gate sees it. The estimate is therefore derived from the hard
 * `max_output_tokens` ceiling plus the known input ceiling, never from a
 * plausible average.
 */

export type AiSpendDecision =
  | { allowed: true; reservationId: string; periodMonth: string }
  | { allowed: false; reason: 'disabled' | 'platform_budget_exhausted' | 'household_budget_exhausted' | 'unavailable' };

export interface AiSpendContext {
  tenantId: string;
  userId: string;
  feature: string;
  requestedModel: string;
  /** Hard ceiling used for the conservative estimate. */
  maxOutputTokens: number;
  /** Optional caller-supplied input-token ceiling (defaults to the window cap). */
  maxInputTokens?: number;
}

export interface AiSpendSettlement {
  reservationId: string;
  /** Real estimated cost in micro-USD from the settled ledger row (null if unpriced). */
  actualMicroUsd: number | null;
  attemptId: string | null;
}

const DEFAULT_INPUT_TOKEN_CEILING = 32_000;
const ABANDONMENT_GRACE_MS = 5 * 60_000;

function periodMonthFor(date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

/** Conservative integer estimate: full input window + hard output ceiling at the tariff's unit price. */
export function estimateMicroUsd(
  tariff: { input: number; cached: number; output: number } | null,
  maxOutputTokens: number,
  maxInputTokens: number = DEFAULT_INPUT_TOKEN_CEILING,
): bigint {
  const output = BigInt(Math.max(0, Math.floor(maxOutputTokens)));
  const input = BigInt(Math.max(0, Math.floor(maxInputTokens)));
  if (!tariff) {
    // No trusted price for this model: conservative flat ceiling, documented in
    // the tariff config, so an unknown model cannot bypass the budget.
    return BigInt(2_000_000);
  }
  const units = input * BigInt(Math.ceil(tariff.input)) + output * BigInt(Math.ceil(tariff.output));
  // Tariffs are USD per 1M tokens; per-token micro-USD = price_usd (integer).
  return units;
}

export class AiSpendDeniedError extends Error {
  constructor(readonly reason: 'disabled' | 'platform_budget_exhausted' | 'household_budget_exhausted' | 'unavailable') {
    super(`AI spend denied: ${reason}`);
    this.name = 'AiSpendDeniedError';
  }
}

export class AiSpendUnavailableError extends Error {
  constructor() {
    super('AI spend control is temporarily unavailable');
    this.name = 'AiSpendUnavailableError';
  }
}

/**
 * Ask PostgreSQL (migration 038) for an atomic spend reservation.
 * Rejects with AiSpendUnavailableError only when the budget row itself is
 * missing (fail closed: unconfigured budget = no AI spend), mirroring the
 * project's fail-closed conventions.
 */
export async function requestAiSpendReservation(
  ctx: AiSpendContext,
  estimatedMicroUsd: bigint,
): Promise<AiSpendDecision> {
  const { scopedTransaction } = await import('@/lib/db');
  const periodMonth = periodMonthFor();
  try {
    // scopedTransaction sets app.tenant_id/app.user_id row-security GUCs for
    // the whole transaction: the gate's anti-spoof identity check matches the
    // caller's real session identity, and the rejection readback below only
    // ever sees this session's own rows.
    const decision = await scopedTransaction<AiSpendDecision>(
      { tenantId: ctx.tenantId, userId: ctx.userId },
      async (client) => {
        const result = await client.query<{ request_ai_spend_reservation: string | null }>(
          'select public.request_ai_spend_reservation($1::date, $2::uuid, $3::uuid, $4, $5, $6::bigint)::text as request_ai_spend_reservation',
          [periodMonth, ctx.tenantId, ctx.userId, ctx.feature, ctx.requestedModel, estimatedMicroUsd.toString()],
        );
        const value = result.rows[0]?.request_ai_spend_reservation ?? null;
        if (value !== null) return { allowed: true, reservationId: value, periodMonth } as AiSpendDecision;
        const reason = await client.query<{ reason: string }>(
          'select reason from public.ai_spend_rejections where period_month = $1::date order by created_at desc limit 1',
          [periodMonth],
        );
        const mapped = reason.rows[0]?.reason;
        return {
          allowed: false,
          reason: mapped === 'disabled' || mapped === 'platform_budget_exhausted' || mapped === 'household_budget_exhausted' ? mapped : 'unavailable',
        } as AiSpendDecision;
      },
      { deadlineAt: Date.now() + 2000 },
    );
    return decision;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('AI_SPEND_BUDGET_UNAVAILABLE') || error.message.includes('AI_SPEND_IDENTITY_MISMATCH'))) {
      // Fail closed: no configured budget row means AI features are not enabled.
      return { allowed: false, reason: 'unavailable' };
    }
    throw error;
  }
}

/**
 * Reconcile a settled OpenAI call against its reservation: record the real
 * estimated cost (integer micro-USD, rounded up) and release the unused
 * remainder. Idempotent: only a row still in 'reserved' settles.
 */
export async function settleAiSpendReservation(
  reservationId: string,
  actualMicroUsd: bigint | null,
  attemptId: string | null,
): Promise<void> {
  const { query } = await import('@/lib/db');
  await query(
    "update public.ai_spend_reservations set status = 'settled', settled_micro_usd = $2, settled_at = now(), attempt_id = $3 where reservation_id = $1 and status = 'reserved'",
    [reservationId, actualMicroUsd === null ? null : actualMicroUsd.toString(), attemptId],
  );
}

/** Release a reservation that never reached the provider (validation failed, provider error before usage). */
export async function releaseAiSpendReservation(reservationId: string): Promise<void> {
  const { query } = await import('@/lib/db');
  await query(
    "update public.ai_spend_reservations set status = 'released' where reservation_id = $1 and status = 'reserved'",
    [reservationId],
  );
}

/**
 * Sweep reservations whose call never reconciled (crash, timeout in the
 * caller, dropped process): treat them as abandoned after the grace window and
 * release their conservative estimate. Called opportunistically by the gate
 * path so no separate scheduler is required; rate is bounded by route limits.
 */
export async function sweepAbandonedAiSpendReservations(actor: string): Promise<number> {
  const { scopedTransaction } = await import('@/lib/db');
  return scopedTransaction<number>(
    { tenantId: await platformTenantForSweep(), userId: actor },
    async (client) => {
      const result = await client.query<{ reservation_id: string }>(
        `update public.ai_spend_reservations set status = 'abandoned'
          where status = 'reserved' and created_at < now() - ($1::bigint * interval '1 millisecond')
          returning reservation_id`,
        [ABANDONMENT_GRACE_MS.toString()],
      );
      if (result.rows.length > 0) {
        await client.query(
          "insert into public.ai_spend_audit (audit_id, period_month, action, actor, details) values (gen_random_uuid(), date_trunc('month', now())::date, 'sweep_abandoned', $2::uuid, $3)",
          [actor, JSON.stringify({ previous: null, new: { swept: result.rows.length } })],
        );
      }
      return result.rows.length;
    },
    { deadlineAt: Date.now() + 3000 },
  );
}

/** The console runs on the owner's session; the sweep uses the owner's tenant GUC. */
async function platformTenantForSweep(): Promise<string> {
  const { getCurrentUser } = await import('@/lib/auth/server');
  const user = await getCurrentUser();
  if (!user?.tenant) throw new Error('AI_SPEND_SWEEP_UNATTRIBUTED');
  return user.tenant.tenantId;
}
