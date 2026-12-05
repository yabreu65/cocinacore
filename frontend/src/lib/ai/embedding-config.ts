import { getGeminiApiKey, getGeminiEmbeddingModel } from './gemini-config';
import { getOpenAIApiKey, getOpenAIEmbeddingModel } from './openai-config';
import type { EmbeddingModel } from './embedding-provenance';

export function getSelectedEmbeddingModel(): EmbeddingModel | null {
  const provider = process.env.EMBEDDING_PROVIDER ?? 'gemini';
  if (provider === 'gemini' && getGeminiEmbeddingModel() === 'gemini-embedding-001') return 'gemini-embedding-001';
  if (provider === 'openai' && getOpenAIEmbeddingModel() === 'text-embedding-3-small') return 'text-embedding-3-small';
  return null;
}

export function getEmbeddingApiKey(): string | null {
  const model = getSelectedEmbeddingModel();
  if (model === 'text-embedding-3-small') return getOpenAIApiKey();
  if (model === 'gemini-embedding-001') return getGeminiApiKey();
  return null;
}
