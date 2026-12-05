import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOpenAIApiKey, getOpenAIEmbeddingModel, getOpenAIModel } from './openai-config';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('OpenAI configuration', () => {
  it('uses defaults when server environment variables are empty', () => {
    vi.stubEnv('OPENAI_API_KEY', '  ');
    vi.stubEnv('OPENAI_MODEL', '  ');
    vi.stubEnv('OPENAI_EMBEDDING_MODEL', '  ');
    expect(getOpenAIApiKey()).toBeNull();
    expect(getOpenAIModel()).toBe('gpt-6-luna');
    expect(getOpenAIEmbeddingModel()).toBe('text-embedding-3-small');
  });

  it('uses defaults when server environment variables are unset', () => {
    vi.stubEnv('OPENAI_API_KEY', undefined);
    vi.stubEnv('OPENAI_MODEL', undefined);
    vi.stubEnv('OPENAI_EMBEDDING_MODEL', undefined);
    expect(getOpenAIApiKey()).toBeNull();
    expect(getOpenAIModel()).toBe('gpt-6-luna');
    expect(getOpenAIEmbeddingModel()).toBe('text-embedding-3-small');
  });

  it('uses trimmed server environment overrides', () => {
    vi.stubEnv('OPENAI_API_KEY', ' test-key ');
    vi.stubEnv('OPENAI_MODEL', ' custom-model ');
    vi.stubEnv('OPENAI_EMBEDDING_MODEL', ' custom-embedding ');
    expect(getOpenAIApiKey()).toBe('test-key');
    expect(getOpenAIModel()).toBe('custom-model');
    expect(getOpenAIEmbeddingModel()).toBe('custom-embedding');
  });

  it('rejects the API key placeholder', () => {
    vi.stubEnv('OPENAI_API_KEY', ' CHANGE_ME ');
    expect(getOpenAIApiKey()).toBeNull();
  });

  it('does not fall back to public environment variables', () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    vi.stubEnv('OPENAI_MODEL', '');
    vi.stubEnv('OPENAI_EMBEDDING_MODEL', '');
    vi.stubEnv('NEXT_PUBLIC_OPENAI_API_KEY', 'public-key');
    vi.stubEnv('NEXT_PUBLIC_OPENAI_MODEL', 'public-model');
    vi.stubEnv('NEXT_PUBLIC_OPENAI_EMBEDDING_MODEL', 'public-embedding');
    expect(getOpenAIApiKey()).toBeNull();
    expect(getOpenAIModel()).toBe('gpt-6-luna');
    expect(getOpenAIEmbeddingModel()).toBe('text-embedding-3-small');
  });
});
