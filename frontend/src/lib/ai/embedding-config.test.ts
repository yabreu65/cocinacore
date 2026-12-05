import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEmbeddingApiKey, getSelectedEmbeddingModel } from './embedding-config';

describe('independent embedding selection', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('keeps Gemini embeddings when generation switches to OpenAI', () => {
    vi.stubEnv('AI_PROVIDER', 'openai');
    vi.stubEnv('EMBEDDING_PROVIDER', undefined);
    vi.stubEnv('GEMINI_EMBEDDING_MODEL', undefined);
    vi.stubEnv('GEMINI_API_KEY', 'gemini-test-key');
    expect(getSelectedEmbeddingModel()).toBe('gemini-embedding-001');
    expect(getEmbeddingApiKey()).toBe('gemini-test-key');
  });
  it('selects OpenAI embeddings explicitly', () => {
    vi.stubEnv('EMBEDDING_PROVIDER', 'openai');
    vi.stubEnv('OPENAI_EMBEDDING_MODEL', 'text-embedding-3-small');
    vi.stubEnv('OPENAI_API_KEY', 'openai-test-key');
    expect(getSelectedEmbeddingModel()).toBe('text-embedding-3-small');
    expect(getEmbeddingApiKey()).toBe('openai-test-key');
  });
  it('rejects unknown providers and mismatched models', () => {
    vi.stubEnv('EMBEDDING_PROVIDER', 'other');
    expect(getEmbeddingApiKey()).toBeNull();
    vi.stubEnv('EMBEDDING_PROVIDER', 'openai');
    vi.stubEnv('OPENAI_EMBEDDING_MODEL', 'other');
    expect(getSelectedEmbeddingModel()).toBeNull();
  });
});
