import { recordUsageAttempt } from './usage-ledger';
import { getOpenAIApiKey, getOpenAIModel } from './openai-config';
import {
  type AiSpendContext,
  AiSpendDeniedError,
  estimateMicroUsd,
  requestAiSpendReservation,
  releaseAiSpendReservation,
  settleAiSpendReservation,
} from './spend-control';

export type OpenAIJsonFormat =
  | { type: 'json_object' }
  | { type: 'json_schema'; name: string; schema: Record<string, unknown>; strict?: boolean; description?: string };

export interface OpenAIGenerationRequest {
  prompt: string;
  feature?: string;
  imageDataUrl?: string;
  model?: string;
  instructions?: string;
  max_output_tokens: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  format?: OpenAIJsonFormat;
  /**
   * PC04.1 spend gate: when provided, an atomic budget reservation is taken
   * before the call and reconciled after it; when the budget denies the call,
   * this throws AiSpendDeniedError before any OpenAI request is made.
   */
  spend?: AiSpendContext;
}

export interface OpenAIUsage {
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
}

export interface OpenAIGenerationResult {
  text: string;
  usage: OpenAIUsage | null;
}

const TIMEOUT_MS = 60_000;
const MAX_TIMEOUT_MS = 180_000;

export class OpenAIHttpError extends Error {
  constructor(readonly status: number) {
    super('OpenAI request failed');
    this.name = 'OpenAIHttpError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseResponse(value: unknown): OpenAIGenerationResult {
  if (!isRecord(value) || value.status !== 'completed' || !Array.isArray(value.output)) {
    throw new Error('OpenAI response was incomplete or invalid');
  }

  const parts: string[] = [];
  for (const item of value.output) {
    if (!isRecord(item) || !Array.isArray(item.content)) continue;
    for (const content of item.content) {
      if (!isRecord(content)) continue;
      if (content.type === 'refusal') throw new Error('OpenAI response was refused');
      if (content.type === 'output_text' && typeof content.text === 'string') parts.push(content.text);
    }
  }
  const text = parts.join('');
  if (!text.trim()) throw new Error('OpenAI response contained no text');

  const rawUsage = value.usage;
  let usage: OpenAIUsage | null = null;
  if (isRecord(rawUsage) && typeof rawUsage.input_tokens === 'number' &&
      typeof rawUsage.output_tokens === 'number' && typeof rawUsage.total_tokens === 'number') {
    usage = { input_tokens: rawUsage.input_tokens, output_tokens: rawUsage.output_tokens, total_tokens: rawUsage.total_tokens };
  }
  return { text, usage };
}

export async function generateOpenAIResponse(request: OpenAIGenerationRequest): Promise<OpenAIGenerationResult> {
  if (typeof window !== 'undefined') throw new Error('OpenAI generation is only available on the server');
  const apiKey = getOpenAIApiKey();
  if (!apiKey) throw new Error('OpenAI API key is not configured');
  if (request.signal?.aborted) throw new Error('OpenAI request cancelled');

  const timeoutMs = request.timeoutMs ?? TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIMEOUT_MS) {
    throw new Error('OpenAI request timeout is invalid');
  }
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  request.signal?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);

  let body: unknown;
  let outcome: 'completed' | 'incomplete' | 'failed' | 'unknown' = 'unknown';
  const model = request.model ?? getOpenAIModel();
  // PC04.1: atomic pre-call budget reservation (conservative estimate), then
  // exact reconciliation in finally. Never fires an OpenAI request when denied.
  let reservationId: string | null = null;
  let spendContext: AiSpendContext | null = null;
  if (request.spend) {
    const { configuredTariffs } = await import('./usage-pricing');
    const estimate = estimateMicroUsd(configuredTariffs()[model] ?? null, request.max_output_tokens, request.spend.maxInputTokens);
    const decision = await requestAiSpendReservation(request.spend, estimate);
    if (!decision.allowed) throw new AiSpendDeniedError(decision.reason);
    reservationId = decision.reservationId;
    spendContext = request.spend;
  }
  try {
    let response: Response;
    try {
      response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model, input: request.imageDataUrl ? [{ role: "user", content: [{ type: "input_text", text: request.prompt }, { type: "input_image", image_url: request.imageDataUrl, detail: "high" }] }] : request.prompt, instructions: request.instructions,
          max_output_tokens: request.max_output_tokens, store: false,
          ...(request.format ? { text: { format: request.format } } : {}),
        }),
        signal: controller.signal,
      });
      if (!response.ok) { outcome = 'failed'; throw new OpenAIHttpError(response.status); }
      body = await response.json();
    } catch (error) {
      if (timedOut) throw new Error('OpenAI request timed out');
      if (controller.signal.aborted) throw new Error('OpenAI request cancelled');
      if (error instanceof OpenAIHttpError) throw error;
      throw new Error('OpenAI request failed');
    }
    if (timedOut) throw new Error('OpenAI request timed out');
    if (controller.signal.aborted) throw new Error('OpenAI request cancelled');
    outcome = 'incomplete';
    const result = parseResponse(body);
    outcome = 'completed';
    return result;
  } finally {
    clearTimeout(timeout);
    request.signal?.removeEventListener('abort', cancel);
    await recordUsageAttempt('responses', model, body, outcome, request.feature ?? 'generation');
    if (spendContext && reservationId) {
      await settleFromLedger(spendContext, reservationId, model);
    }
  }
}

/**
 * Reconcile the reservation against the ledger row this attempt just wrote.
 * The ledger is best-effort; when no priced row exists yet (unattributed or
 * unpriced), release the estimate so the caller only paid for what provably
 * ran, keeping the platform count conservative on the next reservation.
 */
async function settleFromLedger(spend: AiSpendContext, reservationId: string, model: string): Promise<void> {
  try {
    const { query } = await import('@/lib/db');
    const row = await query<{ attempt_id: string | null; estimated_usd: string | null }>(
      `select attempt_id, estimated_usd from public.openai_usage_ledger
        where tenant_id = $1::uuid and user_id = $2::uuid and feature = $3 and requested_model = $4
        order by occurred_at desc limit 1`,
      [spend.tenantId, spend.userId, spend.feature, model],
    );
    const ledger = row.rows[0];
    const actual = ledger?.estimated_usd != null ? microUsdFromLedger(ledger.estimated_usd) : null;
    await settleAiSpendReservation(reservationId, actual, ledger?.attempt_id ?? null);
  } catch {
    try { await releaseAiSpendReservation(reservationId); } catch { /* reservation sweeps as abandoned */ }
  }
}

/** Ledger stores numeric USD with 10 decimals: convert to integer micro-USD, rounding up. */
function microUsdFromLedger(estimatedUsd: string): bigint {
  const scaled = BigInt(Math.round(Number(estimatedUsd) * 1e10));
  return (scaled + BigInt(9_999)) / BigInt(10_000); // ceil to micro-USD (1e6), conservative
}
