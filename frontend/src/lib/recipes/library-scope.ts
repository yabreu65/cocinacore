import { z } from 'zod';

export const CATALOG_SELECTION_MAX = 30;
export const CatalogBookIdsSchema = z
  .array(
    z
      .string()
      .uuid()
      .transform((id) => id.toLowerCase())
  )
  .min(1)
  .max(CATALOG_SELECTION_MAX)
  .refine((ids) => new Set(ids).size === ids.length, 'Duplicate catalog books');

export const LibraryScopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all') }).strict(),
  z.object({ kind: z.literal('global') }).strict(),
  z.object({ kind: z.literal('private') }).strict(),
  z
    .object({
      kind: z.literal('book'),
      library: z.enum(['global', 'private']),
      bookId: z.string().uuid(),
    })
    .strict(),
  z.object({ kind: z.literal('catalog'), bookIds: CatalogBookIdsSchema }).strict(),
]);
export type LibraryScope = z.infer<typeof LibraryScopeSchema>;
export type SearchableBook = { id: string; title: string; library: 'global' | 'private' };
export type CatalogHandoff =
  | { kind: 'absent' }
  | { kind: 'invalid' }
  | { kind: 'selected'; bookIds: string[] };

// The URL conveys IDs only. Availability, titles and access are authoritative on the server.
export function readCatalogHandoff(params: Pick<URLSearchParams, 'getAll'>): CatalogHandoff {
  const sources = params.getAll('source');
  const ids = params.getAll('bookId');
  if (!sources.includes('catalog') && ids.length === 0) return { kind: 'absent' };
  if (sources.length !== 1 || sources[0] !== 'catalog') return { kind: 'invalid' };
  const result = CatalogBookIdsSchema.safeParse(ids);
  return result.success ? { kind: 'selected', bookIds: result.data } : { kind: 'invalid' };
}

export function catalogSelectionQuery(bookIds: readonly string[]): string | null {
  const result = CatalogBookIdsSchema.safeParse(bookIds);
  if (!result.success) return null;
  const params = new URLSearchParams({ source: 'catalog' });
  for (const id of result.data) params.append('bookId', id);
  return params.toString();
}

export function exactCatalogSelection(
  bookIds: readonly string[],
  books: readonly SearchableBook[]
): boolean {
  return (
    bookIds.length > 0 &&
    books.length === bookIds.length &&
    new Set(books.map((book) => book.id)).size === bookIds.length &&
    books.every((book) => book.library === 'global' && bookIds.includes(book.id))
  );
}

export function matchesLibraryScope(
  scope: LibraryScope | undefined,
  source: { sourceType: string; bookId: string }
): boolean {
  if (!scope || scope.kind === 'all') return true;
  const library =
    source.sourceType === 'global_pdf'
      ? 'global'
      : source.sourceType === 'tenant_pdf'
        ? 'private'
        : null;
  if (scope.kind === 'book') return library === scope.library && source.bookId === scope.bookId;
  if (scope.kind === 'catalog')
    return library === 'global' && scope.bookIds.includes(source.bookId);
  return library === scope.kind;
}
