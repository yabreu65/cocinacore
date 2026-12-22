import { afterEach, describe, expect, it, vi } from 'vitest';
import { indexingStatus, indexingSummary, resolveIndexingModel, type GlobalIndexingRow } from './indexing';

const row: GlobalIndexingRow = {
  id: 'book', title: 'Cocina', pdf_count: 1, page_total: 10,
  fragment_count: 5, compatible_count: 5, models: ['text-embedding-3-small'], matched_pages: 3,
};
const openai = { model: 'text-embedding-3-small', legacy: false } as const;

describe('global indexing', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('distinguishes missing files, missing fragments, and incompatible model', () => {
    expect(indexingStatus({ ...row, pdf_count: 0 }, openai)).toBe('Sin documento');
    expect(indexingStatus({ ...row, fragment_count: 0, compatible_count: 0 }, openai)).toBe('Sin indexar');
    expect(indexingStatus({ ...row, compatible_count: 0 }, openai)).toBe('Modelo incompatible');
    expect(indexingStatus(row, { model: null, legacy: false })).toBe('Modelo no configurado');
    expect(indexingStatus(row, openai)).toBe('Disponible');
  });

  it('counts available mixed-model books as requiring review, but does not equate incomplete coverage with an error', () => {
    const mixed = { ...row, id: 'mixed', compatible_count: 2 };
    const empty = { ...row, id: 'empty', fragment_count: 0, compatible_count: 0 };
    expect(indexingSummary([row, mixed, empty], openai)).toEqual({
      books: 3, available: 2, review: 2, fragments: 10,
    });
    expect(indexingSummary([], openai)).toEqual({ books: 0, available: 0, review: 0, fragments: 0 });
  });

  it('mirrors the implicit Gemini legacy selection and fails closed for invalid configuration', () => {
    vi.stubEnv('EMBEDDING_PROVIDER', undefined);
    expect(resolveIndexingModel()).toEqual({ model: 'gemini-embedding-001', legacy: true });
    vi.stubEnv('EMBEDDING_PROVIDER', 'invalid');
    expect(resolveIndexingModel()).toEqual({ model: null, legacy: false });
    vi.stubEnv('EMBEDDING_PROVIDER', 'openai');
    vi.stubEnv('OPENAI_EMBEDDING_MODEL', 'text-embedding-3-small');
    expect(resolveIndexingModel()).toEqual(openai);
  });
});
