import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenAIEmbeddingService } from './openai-embeddings';

const vector = (n: number) => Array.from({ length: 1536 }, () => n);
const response = (data: unknown[]) => Response.json({ model: 'text-embedding-3-small', data });

describe('OpenAI embeddings', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    vi.stubEnv('OPENAI_EMBEDDING_MODEL', 'text-embedding-3-small');
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });
  it('restores input order and requests 1536 dimensions', async () => {
    fetchMock.mockResolvedValue(response([{ index: 1, embedding: vector(2) }, { index: 0, embedding: vector(1) }]));
    expect(await new OpenAIEmbeddingService().generateEmbeddings(['rice', 'tomato'])).toEqual([vector(1), vector(2)]);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.openai.com/v1/embeddings');
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      model: 'text-embedding-3-small', input: ['rice', 'tomato'], dimensions: 1536, encoding_format: 'float',
    });
  });
  it.each([[{ index: 0, embedding: [1] }], [{ index: 0, embedding: vector(0) }], [{ index: 1, embedding: vector(1) }]])('rejects invalid vectors', async (item) => {
    fetchMock.mockResolvedValue(response([item]));
    await expect(new OpenAIEmbeddingService().generateEmbedding('rice')).rejects.toThrow('Embedding request failed');
  });
  it('rejects duplicate indexes', async () => {
    fetchMock.mockResolvedValue(response([{ index: 0, embedding: vector(1) }, { index: 0, embedding: vector(2) }]));
    await expect(new OpenAIEmbeddingService().generateEmbeddings(['a', 'b'])).rejects.toThrow();
  });
  it('rejects incompatible model without calling API', async () => {
    vi.stubEnv('OPENAI_EMBEDDING_MODEL', 'other-model');
    await expect(new OpenAIEmbeddingService().generateEmbedding('rice')).rejects.toThrow('not configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('returns quota metadata without retry', async () => {
    fetchMock.mockResolvedValue(new Response('private', { status: 429, headers: { 'Retry-After': '8' } }));
    await expect(new OpenAIEmbeddingService().generateEmbedding('rice')).rejects.toMatchObject({ status: 429, retryAfterSeconds: 8 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it('cancels stalled requests', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const pending = new OpenAIEmbeddingService().generateEmbedding('rice');
    const assertion = expect(pending).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(15000);
    await assertion;
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});
