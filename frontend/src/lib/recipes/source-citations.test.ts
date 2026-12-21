import { describe, expect, it } from 'vitest';
import type { Citation } from '@/services/types';
import {
  getVisibleRecipeSources,
  getHistoryRecipeSources,
  getRecipeSourceTrace,
} from './source-citations';

const globalCitation: Citation = {
  sourceType: 'global_pdf',
  globalBookId: 'global-book-1',
  title: 'Cocina regional',
  pageNumber: 12,
  chunkId: 'chunk-1',
};

const tenantCitation: Citation = {
  sourceType: 'tenant_pdf',
  tenantBookId: 'tenant-book-1',
  tenantId: 'tenant-1',
  title: 'Recetas de casa',
  pageNumber: 4,
  chunkId: 'chunk-2',
};

describe('getVisibleRecipeSources', () => {
  it('maps global and tenant citations with their human labels, titles, and pages', () => {
    expect(getVisibleRecipeSources('rag', true, [globalCitation, tenantCitation])).toEqual([
      {
        sourceType: 'global_pdf',
        sourceId: 'global-book-1',
        label: 'Recetario global',
        title: 'Cocina regional',
        pageNumber: 12,
        chunkId: 'chunk-1',
      },
      {
        sourceType: 'tenant_pdf',
        sourceId: 'tenant-book-1',
        label: 'Mi recetario',
        title: 'Recetas de casa',
        pageNumber: 4,
        chunkId: 'chunk-2',
      },
    ]);
  });

  it('omits blank titles and invalid pages while retaining the neutral source label', () => {
    const sources = getVisibleRecipeSources('rag', true, [
      { ...globalCitation, title: '   ', pageNumber: Number.NaN },
    ]);

    expect(sources).toEqual([
      {
        sourceType: 'global_pdf',
        sourceId: 'global-book-1',
        label: 'Recetario global',
        chunkId: 'chunk-1',
      },
    ]);
  });

  it('returns no sources outside RAG mode or when RAG context was not used', () => {
    expect(getVisibleRecipeSources('free', true, [globalCitation])).toEqual([]);
    expect(getVisibleRecipeSources('rag', false, [globalCitation])).toEqual([]);
  });

  it('excludes AI-generated citations from documentary cards', () => {
    const aiGenerated: Citation = {
      sourceType: 'ai_generated',
      title: 'Gemini recipe',
      pageNumber: 1,
      chunkId: 'ai-1',
    };

    expect(getVisibleRecipeSources('rag', true, [aiGenerated])).toEqual([]);
  });

  it('deduplicates identical documentary citations', () => {
    expect(
      getVisibleRecipeSources('rag', true, [globalCitation, { ...globalCitation }])
    ).toHaveLength(1);
  });

  it('retains citations from distinct pages and chunks', () => {
    const sources = getVisibleRecipeSources('rag', true, [
      globalCitation,
      { ...globalCitation, pageNumber: 13 },
      { ...globalCitation, chunkId: 'chunk-3' },
    ]);

    expect(sources).toHaveLength(3);
  });

  it('prefers a nonblank title when duplicate citations differ only by title', () => {
    const sources = getVisibleRecipeSources('rag', true, [
      { ...globalCitation, title: ' ' },
      globalCitation,
    ]);

    expect(sources[0]?.title).toBe('Cocina regional');
  });
});

describe('getHistoryRecipeSources', () => {
  it('preserves documentary source labels, pages and deduplication from saved history', () => {
    expect(
      getHistoryRecipeSources({
        mode: 'rag',
        ragContextUsed: true,
        sources: [globalCitation, tenantCitation, globalCitation],
      })
    ).toEqual(getVisibleRecipeSources('rag', true, [globalCitation, tenantCitation]));
  });

  it('does not invent citations from legacy text or malformed historical data', () => {
    expect(getHistoryRecipeSources({ full_recipe: 'FUENTE: Libro inventado' })).toEqual([]);
    expect(
      getHistoryRecipeSources({ mode: 'free', ragContextUsed: true, sources: [globalCitation] })
    ).toEqual([]);
    expect(
      getHistoryRecipeSources({
        mode: 'rag',
        ragContextUsed: true,
        sources: [
          null,
          { sourceType: 'global_pdf', title: 'No ID' },
          { sourceType: 'ai_generated' },
          { ...globalCitation, title: 42, pageNumber: '12' },
        ],
      })
    ).toEqual([
      {
        sourceType: 'global_pdf',
        sourceId: 'global-book-1',
        label: 'Recetario global',
        chunkId: 'chunk-1',
      },
    ]);
  });
});

describe('historical book-level provenance', () => {
  const a = '00000000-0000-4000-8000-000000000001';
  const b = '00000000-0000-4000-8000-000000000002';
  const c = '00000000-0000-4000-8000-000000000003';
  const selected = { kind: 'catalog', bookIds: [a, b] };
  const base = { mode: 'rag', ragContextUsed: true, libraryScope: selected };
  const citationA = { ...globalCitation, globalBookId: a };
  it('groups actual fragments by source identity, sorts unique pages and does not invent selected-but-unused books', () => {
    const result = getRecipeSourceTrace({
      ...base,
      sources: [
        { ...citationA, title: ' ', pageNumber: 12, chunkId: 'first' },
        { ...citationA, pageNumber: 5, chunkId: 'second' },
        { ...citationA, pageNumber: 5, chunkId: 'third' },
        { ...citationA, pageNumber: 2.5, chunkId: 'unknown' },
        { ...globalCitation, globalBookId: c, title: 'Unselected' },
        { ...tenantCitation, tenantBookId: a, title: 'Private collision' },
      ],
    });
    expect(result).toEqual({
      kind: 'consulted',
      scope: selected,
      books: [
        {
          sourceType: 'global_pdf',
          sourceId: a,
          label: 'Recetario global',
          title: 'Cocina regional',
          pages: [5, 12],
          hasUnnumberedPages: true,
        },
      ],
    });
  });
  it('never conflates global and private book identities even if their IDs or titles collide', () => {
    const result = getRecipeSourceTrace({
      mode: 'rag',
      ragContextUsed: true,
      sources: [citationA, { ...tenantCitation, tenantBookId: a, title: citationA.title }],
    });
    expect(result.kind === 'consulted' && result.books.map((book) => book.label)).toEqual([
      'Recetario global',
      'Mi recetario',
    ]);
  });
  it('distinguishes legacy/malformed, free and no-context records without inferring sources', () => {
    expect(
      getRecipeSourceTrace({ mode: 'free', ragContextUsed: false, sources: [citationA] })
    ).toEqual({ kind: 'free' });
    expect(
      getRecipeSourceTrace({
        mode: 'rag',
        ragContextUsed: false,
        libraryScope: { kind: 'all' },
        sources: [citationA],
      })
    ).toEqual({ kind: 'no-context' });
    expect(getRecipeSourceTrace({ full_recipe: 'Libro inventado' })).toEqual({
      kind: 'unrecorded',
    });
    expect(
      getRecipeSourceTrace({ ...base, sources: [{ ...globalCitation, globalBookId: c }] })
    ).toEqual({ kind: 'unrecorded' });
    expect(
      getRecipeSourceTrace({
        ...base,
        libraryScope: { kind: 'catalog', bookIds: [a, a] },
        sources: [citationA],
      })
    ).toEqual({ kind: 'unrecorded' });
    expect(getRecipeSourceTrace({ ...base, ragContextUsed: false, sources: [citationA] })).toEqual({
      kind: 'unrecorded',
    });
    expect(
      getRecipeSourceTrace({ ...base, sources: [{ sourceType: 'ai_generated', title: 'AI' }] })
    ).toEqual({ kind: 'unrecorded' });
  });
  it('preserves existing legacy documentary records without inventing a scope', () => {
    expect(
      getRecipeSourceTrace({ mode: 'rag', ragContextUsed: true, sources: [citationA] })
    ).toEqual({
      kind: 'consulted',
      books: [
        {
          sourceType: 'global_pdf',
          sourceId: a,
          label: 'Recetario global',
          title: 'Cocina regional',
          pages: [12],
          hasUnnumberedPages: false,
        },
      ],
    });
  });
});
