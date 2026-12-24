import { recordUsageAttempt } from '@/lib/ai/usage-ledger';
import { getOpenAIApiKey, getOpenAIEmbeddingModel } from '@/lib/ai/openai-config';
import { AiSpendDeniedError } from '@/lib/ai/spend-control';
import type { EmbeddingService } from './types';

const DIMENSIONS = 1536;
const MODEL = 'text-embedding-3-small';
const MAX_BATCH = 60;
const TIMEOUT_MS = 15_000;

export class OpenAIEmbeddingHttpError extends Error {
  readonly retryAfterSeconds: number | null;
  constructor(readonly status: number, retryAfter: string | null) {
    super('Embedding provider request failed');
    this.name = 'OpenAIEmbeddingHttpError';
    const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : null;
    this.retryAfterSeconds = seconds !== null && Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validVector(value: unknown): value is number[] {
  return Array.isArray(value) && value.length === DIMENSIONS &&
    value.every(n => typeof n === 'number' && Number.isFinite(n)) &&
    value.some(n => n !== 0);
}

export interface EmbeddingSpendOptions {
  tenantId: string;
  userId: string;
  /** Number of texts in the batch (each bounded to 8000 chars => conservative 4000 tokens). */
  batchSize?: number;
}

export class OpenAIEmbeddingService implements EmbeddingService {
  async generateEmbedding(text: string, signal?: AbortSignal): Promise<number[]> {
    return (await this.generateEmbeddings([text], signal))[0];
  }

  async generateEmbeddings(texts: string[], signal?: AbortSignal, spend?: EmbeddingSpendOptions): Promise<number[][]> {
    if (typeof window !== 'undefined') throw new Error('Embeddings are server only');
    if (texts.length === 0) return [];
    if (texts.length > MAX_BATCH || !texts.every(text => typeof text === 'string' && text.trim().length > 0 && text.length <= 8000)) {
      throw new Error('Invalid embedding input');
    }
    const key = getOpenAIApiKey();
    const model = getOpenAIEmbeddingModel();
    if (!key || model !== MODEL) throw new Error('Embedding provider is not configured');
    if (signal?.aborted) throw new Error('Embedding request cancelled');
    // PC04.1: atomic pre-call budget reservation with the documented
    // conservative embedding estimate (4k tokens per text, batch size, flat
    // ceiling when unpriced). No request is made when the gate denies.
    let reservationId: string | null = null;
    if (spend) {
      const { estimateMicroUsd, requestAiSpendReservation } = await import('@/lib/ai/spend-control');
      const { getOpenAIEmbeddingTariff } = await import('@/lib/ai/usage-pricing');
      const estimate = estimateMicroUsd(getOpenAIEmbeddingTariff(model), 0, EMBEDDING_TOKEN_CEILING * texts.length);
      const decision = await requestAiSpendReservation(
        { tenantId: spend.tenantId, userId: spend.userId, feature: 'embeddings', requestedModel: model, maxOutputTokens: 0 },
        estimate,
      );
      if (!decision.allowed) throw new AiSpendDeniedError(decision.reason);
      reservationId = decision.reservationId;
    }
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, TIMEOUT_MS);
    let payload: unknown;
    let attempted = false;
    let outcome: 'completed' | 'incomplete' | 'failed' | 'unknown' = 'unknown';
    let onAbort: (() => void) | undefined;
    try {
      const aborted = new Promise<never>((_, reject) => {
        onAbort = () => reject(new Error('Embedding request cancelled'));
        controller.signal.addEventListener('abort', onAbort, { once: true });
        if (signal?.aborted) controller.abort();
      });
      const execute = async () => {
        if (controller.signal.aborted) throw new Error('Embedding request cancelled');
        attempted = true;
        const response = await fetch('https://api.openai.com/v1/embeddings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, input: texts, dimensions: DIMENSIONS, encoding_format: 'float' }),
          signal: controller.signal,
        });
        if (!response.ok) { outcome = 'failed'; throw new OpenAIEmbeddingHttpError(response.status, response.headers.get('Retry-After')); }
        payload = await response.json();
        outcome = 'incomplete';
        if (!record(payload) || payload.model !== model || !Array.isArray(payload.data) || payload.data.length !== texts.length) {
          throw new Error('Invalid embedding response');
        }
        const vectors: Array<number[] | undefined> = Array.from({ length: texts.length });
        for (const item of payload.data as unknown[]) {
          if (!record(item) || typeof item.index !== 'number' || !Number.isSafeInteger(item.index) ||
            item.index < 0 || item.index >= texts.length || vectors[item.index] || !validVector(item.embedding)) {
            throw new Error('Invalid embedding response');
          }
          vectors[item.index] = item.embedding;
        }
        if (!vectors.every((v): v is number[] => v !== undefined)) throw new Error('Invalid embedding response');
        outcome = 'completed';
        return vectors;
      };
      return await Promise.race([execute(), aborted]);
    } catch (error) {
      if (error instanceof OpenAIEmbeddingHttpError) throw error;
      throw new Error('Embedding request failed');
    } finally {
      clearTimeout(timer);
      if (attempted) await recordUsageAttempt('embeddings', model, payload, outcome, 'embeddings');
      if (reservationId) await reconcileEmbeddingSpend(reservationId, model);
      signal?.removeEventListener('abort', cancel);
      if (onAbort) controller.signal.removeEventListener('abort', onAbort);
    }
  }
}

const EMBEDDING_TOKEN_CEILING = 4_000; // per text: 8000 chars / ~2 chars-per-token, conservative

/**
 * PC04.1 reconciliation for embeddings: same pattern as the generation funnel —
 * read the ledger row this attempt wrote and settle the reservation with the
 * real estimated cost, releasing the remainder. Best-effort: failures release.
 */
async function reconcileEmbeddingSpend(reservationId: string, model: string): Promise<void> {
  try {
    const { getCurrentUser } = await import('@/lib/auth/server');
    const user = await getCurrentUser();
    const { settleAiSpendReservation, releaseAiSpendReservation } = await import('@/lib/ai/spend-control');
    const { query } = await import('@/lib/db');
    if (!user?.tenant) { await releaseAiSpendReservation(reservationId); return; }
    const row = await query<{ attempt_id: string | null; estimated_usd: string | null }>(
      `select attempt_id, estimated_usd from public.openai_usage_ledger
        where tenant_id = $1::uuid and user_id = $2::uuid and feature = 'embeddings' and requested_model = $3
        order by occurred_at desc limit 1`,
      [user.tenant.tenantId, user.id, model],
    );
    const ledger = row.rows[0];
    const actual = ledger?.estimated_usd != null
      ? (BigInt(Math.round(Number(ledger.estimated_usd) * 1e10)) + BigInt(9_999)) / BigInt(10_000)
      : null;
    await settleAiSpendReservation(reservationId, actual, ledger?.attempt_id ?? null);
  } catch {
    try {
      const { releaseAiSpendReservation } = await import('@/lib/ai/spend-control');
      await releaseAiSpendReservation(reservationId);
    } catch { /* sweeps as abandoned */ }
  }
}
