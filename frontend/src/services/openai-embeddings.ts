import { recordUsageAttempt } from '@/lib/ai/usage-ledger';
import { getOpenAIApiKey, getOpenAIEmbeddingModel } from '@/lib/ai/openai-config';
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

export class OpenAIEmbeddingService implements EmbeddingService {
  async generateEmbedding(text: string, signal?: AbortSignal): Promise<number[]> {
    return (await this.generateEmbeddings([text], signal))[0];
  }

  async generateEmbeddings(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    if (typeof window !== 'undefined') throw new Error('Embeddings are server only');
    if (texts.length === 0) return [];
    if (texts.length > MAX_BATCH || !texts.every(text => typeof text === 'string' && text.trim().length > 0 && text.length <= 8000)) {
      throw new Error('Invalid embedding input');
    }
    const key = getOpenAIApiKey();
    const model = getOpenAIEmbeddingModel();
    if (!key || model !== MODEL) throw new Error('Embedding provider is not configured');
    if (signal?.aborted) throw new Error('Embedding request cancelled');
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
      signal?.removeEventListener('abort', cancel);
      if (onAbort) controller.signal.removeEventListener('abort', onAbort);
    }
  }
}
