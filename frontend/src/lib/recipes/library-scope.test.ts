import { describe, expect, it } from 'vitest';
import {
  CATALOG_SELECTION_MAX,
  CatalogBookIdsSchema,
  LibraryScopeSchema,
  catalogSelectionQuery,
  exactCatalogSelection,
  matchesLibraryScope,
  readCatalogHandoff,
} from './library-scope';

const one = '12345678-1234-4234-8234-123456789abc';
const two = '12345678-1234-4234-8234-123456789abd';
const ids = [one, two];

describe('explicit catalog handoff', () => {
  it('round-trips only a bounded exact list of canonical UUIDs', () => {
    const query = catalogSelectionQuery([one.toUpperCase(), two]);
    expect(readCatalogHandoff(new URLSearchParams(query ?? ''))).toEqual({
      kind: 'selected',
      bookIds: ids,
    });
    expect(readCatalogHandoff(new URLSearchParams('source=books'))).toEqual({ kind: 'absent' });
  });
  it.each(
    [
      [],
      [one, one.toUpperCase()],
      ['invalid'],
      Array.from(
        { length: CATALOG_SELECTION_MAX + 1 },
        (_, i) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0')
      ),
    ].map((bookIds) => ({ bookIds }))
  )('rejects invalid, duplicate, empty, oversized selection (%j)', ({ bookIds }) => {
    expect(CatalogBookIdsSchema.safeParse(bookIds).success).toBe(false);
    expect(catalogSelectionQuery(bookIds)).toBeNull();
  });
  it.each([
    'source=catalog',
    'source=catalog&bookId=invalid',
    'source=books&bookId=' + one,
    'source=catalog&source=books&bookId=' + one,
  ])('never treats malformed handoff as automatic (%s)', (query) => {
    expect(readCatalogHandoff(new URLSearchParams(query))).toEqual({ kind: 'invalid' });
  });
  it('restricts catalog to global sources and rejects forged scope fields', () => {
    const scope = LibraryScopeSchema.parse({ kind: 'catalog', bookIds: ids });
    expect(matchesLibraryScope(scope, { sourceType: 'global_pdf', bookId: one })).toBe(true);
    expect(matchesLibraryScope(scope, { sourceType: 'global_pdf', bookId: two })).toBe(true);
    expect(matchesLibraryScope(scope, { sourceType: 'tenant_pdf', bookId: one })).toBe(false);
    expect(matchesLibraryScope(scope, { sourceType: 'global_pdf', bookId: 'not selected' })).toBe(
      false
    );
    expect(
      LibraryScopeSchema.safeParse({ kind: 'catalog', bookIds: ids, tenantId: 'foreign' }).success
    ).toBe(false);
  });
  it('requires the exact server-confirmed set, without duplicate or private rows', () => {
    const books = [
      { id: one, title: 'A', library: 'global' as const },
      { id: two, title: 'B', library: 'global' as const },
    ];
    expect(exactCatalogSelection(ids, books.slice().reverse())).toBe(true);
    expect(exactCatalogSelection(ids, [books[0]])).toBe(false);
    expect(exactCatalogSelection(ids, [books[0], books[0]])).toBe(false);
    expect(exactCatalogSelection(ids, [books[0], { ...books[1], library: 'private' }])).toBe(false);
    expect(exactCatalogSelection([], [])).toBe(false);
  });
});
