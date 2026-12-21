import type { Citation } from '@/services/types';
import { LibraryScopeSchema, matchesLibraryScope, type LibraryScope } from './library-scope';

type DocumentarySourceType = 'global_pdf' | 'tenant_pdf';

export interface VisibleRecipeSource {
  sourceType: DocumentarySourceType;
  sourceId: string;
  label: 'Recetario global' | 'Mi recetario';
  title?: string;
  pageNumber?: number;
  chunkId?: string;
}

function getNonBlankTitle(title: string | undefined): string | undefined {
  const normalizedTitle = title?.trim();
  return normalizedTitle ? normalizedTitle : undefined;
}

function getValidPageNumber(pageNumber: number | undefined): number | undefined {
  return typeof pageNumber === 'number' && Number.isSafeInteger(pageNumber) && pageNumber >= 1
    ? pageNumber
    : undefined;
}

function toVisibleRecipeSource(citation: Citation): VisibleRecipeSource | null {
  if (citation.sourceType !== 'global_pdf' && citation.sourceType !== 'tenant_pdf') {
    return null;
  }

  const sourceId =
    citation.sourceType === 'global_pdf' ? citation.globalBookId : citation.tenantBookId;
  if (!sourceId.trim()) return null;
  const title = getNonBlankTitle(citation.title);
  const pageNumber = getValidPageNumber(citation.pageNumber);

  return {
    sourceType: citation.sourceType,
    sourceId,
    label: citation.sourceType === 'global_pdf' ? 'Recetario global' : 'Mi recetario',
    ...(title ? { title } : {}),
    ...(pageNumber ? { pageNumber } : {}),
    ...(citation.chunkId !== undefined ? { chunkId: citation.chunkId } : {}),
  };
}

export function getVisibleRecipeSources(
  mode: 'free' | 'rag',
  ragContextUsed: boolean,
  sources: Citation[]
): VisibleRecipeSource[] {
  if (mode !== 'rag' || !ragContextUsed) {
    return [];
  }

  const sourcesByKey = new Map<string, VisibleRecipeSource>();

  for (const citation of sources) {
    const visibleSource = toVisibleRecipeSource(citation);

    if (!visibleSource) {
      continue;
    }

    const key = JSON.stringify([
      visibleSource.sourceType,
      visibleSource.sourceId,
      visibleSource.pageNumber ?? null,
      visibleSource.chunkId ?? null,
    ]);
    const existingSource = sourcesByKey.get(key);

    if (!existingSource) {
      sourcesByKey.set(key, visibleSource);
    } else if (!existingSource.title && visibleSource.title) {
      sourcesByKey.set(key, { ...existingSource, title: visibleSource.title });
    }
  }

  return [...sourcesByKey.values()];
}

// Historical payloads predate the current response contract. Only display
// explicit documentary records, never guess a source from recipe prose.
export function getHistoryRecipeSources(payload: unknown): VisibleRecipeSource[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const row = payload as Record<string, unknown>;
  if (row.mode !== 'rag' || row.ragContextUsed !== true || !Array.isArray(row.sources)) return [];
  const parsedScope =
    row.libraryScope === undefined ? undefined : LibraryScopeSchema.safeParse(row.libraryScope);
  if (parsedScope && !parsedScope.success) return [];
  const scope = parsedScope?.data;
  const citations: Citation[] = [];
  for (const raw of row.sources as unknown[]) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const item = raw as Record<string, unknown>;
    const metadata = {
      ...(typeof item.title === 'string' ? { title: item.title } : {}),
      ...(typeof item.pageNumber === 'number' ? { pageNumber: item.pageNumber } : {}),
      ...(typeof item.chunkId === 'string' ? { chunkId: item.chunkId } : {}),
    };
    if (
      item.sourceType === 'global_pdf' &&
      typeof item.globalBookId === 'string' &&
      item.globalBookId.trim()
    ) {
      citations.push({ sourceType: 'global_pdf', globalBookId: item.globalBookId, ...metadata });
    } else if (
      item.sourceType === 'tenant_pdf' &&
      typeof item.tenantBookId === 'string' &&
      item.tenantBookId.trim() &&
      typeof item.tenantId === 'string' &&
      item.tenantId.trim()
    ) {
      citations.push({
        sourceType: 'tenant_pdf',
        tenantBookId: item.tenantBookId,
        tenantId: item.tenantId,
        ...metadata,
      });
    }
  }
  return getVisibleRecipeSources('rag', true, citations).filter((source) =>
    matchesLibraryScope(scope, { sourceType: source.sourceType, bookId: source.sourceId })
  );
}

export interface RecipeSourceBook {
  sourceType: DocumentarySourceType;
  sourceId: string;
  label: VisibleRecipeSource['label'];
  title?: string;
  pages: number[];
  hasUnnumberedPages: boolean;
}

export type RecipeSourceTrace =
  | { kind: 'consulted'; books: RecipeSourceBook[]; scope?: LibraryScope }
  | { kind: 'free' | 'no-context' | 'unrecorded' };

export function getRecipeSourceTrace(payload: unknown): RecipeSourceTrace {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    return { kind: 'unrecorded' };
  const row = payload as Record<string, unknown>;
  if (row.mode === 'free' && row.ragContextUsed === false) return { kind: 'free' };
  if (row.mode !== 'rag') return { kind: 'unrecorded' };
  const parsedScope =
    row.libraryScope === undefined ? undefined : LibraryScopeSchema.safeParse(row.libraryScope);
  if (parsedScope && !parsedScope.success) return { kind: 'unrecorded' };
  const scope = parsedScope?.data;
  if (row.ragContextUsed === false && (!scope || scope.kind === 'all'))
    return { kind: 'no-context' };
  const sources = getHistoryRecipeSources(payload);
  if (!sources.length) return { kind: 'unrecorded' };

  const booksById = new Map<string, RecipeSourceBook>();
  for (const source of sources) {
    const key = JSON.stringify([source.sourceType, source.sourceId]);
    let book = booksById.get(key);
    if (!book) {
      book = {
        sourceType: source.sourceType,
        sourceId: source.sourceId,
        label: source.label,
        title: source.title,
        pages: [],
        hasUnnumberedPages: false,
      };
      booksById.set(key, book);
    }
    if (!book.title && source.title) book.title = source.title;
    if (source.pageNumber === undefined) book.hasUnnumberedPages = true;
    else if (!book.pages.includes(source.pageNumber)) book.pages.push(source.pageNumber);
  }
  const books = [...booksById.values()];
  for (const book of books) book.pages.sort((a, b) => a - b);
  return { kind: 'consulted', books, ...(scope ? { scope } : {}) };
}
