import { describe, expect, it } from 'vitest';
import {
  buildOwnerLibraryView,
  ownerLibraryHref,
  parseOwnerBookFilters,
  OWNER_BOOK_PAGE_SIZE,
  type GlobalBookRow,
} from './owner-library-view';

const collection: GlobalBookRow[] = Array.from({ length: 95 }, (_, i) => ({
  id: String(i),
  title: 'Libro ' + i,
  author: i === 94 ? 'José Álvarez' : null,
  cuisine_region: i === 94 ? 'Europa' : i % 2 ? 'América Latina' : 'Iberoamericana',
  cuisine_country: i === 94 ? 'Italia' : i % 2 ? 'Argentina' : null,
  cuisine_style: null,
  tags: i === 94 ? ['Panadería'] : [],
}));
const filters = (input: Record<string, string | string[] | undefined> = {}) =>
  parseOwnerBookFilters(input);

describe('global library administrator view', () => {
  it('returns all 95 unique records across deterministic pages and global counts', () => {
    const seen: string[] = [];
    for (let p = 1; p <= 8; p++) {
      const result = buildOwnerLibraryView(collection, filters({ page: String(p) }));
      expect(result.total).toBe(95);
      expect(result.pageCount).toBe(8);
      expect(result.rows.length).toBeLessThanOrEqual(OWNER_BOOK_PAGE_SIZE);
      expect(result.matched).toBe(95);
      expect(result.regionCount).toBe(3);
      expect(result.unclassified).toBe(47);
      seen.push(...result.rows.map((r) => r.id));
    }
    expect(seen).toEqual(collection.map((r) => r.id));
    expect(new Set(seen).size).toBe(95);
    expect(buildOwnerLibraryView(collection, filters({ page: '999999999' })).page).toBe(8);
  });
  it('finds a record beyond the first page via combined filters without affecting global totals', () => {
    const f = filters({
      q: 'JOSE alvarez',
      region: 'mediterranean',
      country: 'ITALIA',
      specialty: 'bread',
      page: '4',
    });
    const result = buildOwnerLibraryView(collection, f);
    expect(result.rows.map((b) => b.id)).toEqual(['94']);
    expect(result.total).toBe(95);
    expect(result.page).toBe(1);
    expect(result.matched).toBe(1);
    expect(result.countries).toEqual([
      ['argentina', 'Argentina'],
      ['italia', 'Italia'],
    ]);
    expect(buildOwnerLibraryView(collection, filters({ region: 'europe' })).rows[0]?.id).toBe('94');
  });
  it('validates URL inputs and encodes filters safely in paging links', () => {
    expect(filters({ page: '-3', region: 'invalid', q: ['a', 'b'], specialty: 'invalid' })).toEqual(
      { q: '', region: '', country: '', specialty: '', page: 1 }
    );
    const f = filters({ q: 'A & B', region: 'europe', country: 'Italia', page: '2' });
    expect(ownerLibraryHref(f, 3)).toBe(
      '/owner/global-books?q=A+%26+B&region=europe&country=italia&page=3'
    );
    expect(ownerLibraryHref(filters(), 1)).toBe('/owner/global-books');
    expect(filters({ q: 'a'.repeat(1000), page: '12345678901234567890' }).q).toHaveLength(120);
  });
  it('distinguishes an empty collection from a filtered no-match state', () => {
    const empty = buildOwnerLibraryView([], filters({ page: '10' }));
    expect(empty).toMatchObject({
      total: 0,
      matched: 0,
      page: 1,
      pageCount: 1,
      from: 0,
      to: 0,
      rows: [],
    });
    expect(buildOwnerLibraryView(collection, filters({ q: 'not in title' }))).toMatchObject({
      total: 95,
      matched: 0,
      page: 1,
      rows: [],
    });
  });
});
