import { classifyBook } from '@/lib/library-taxonomy';
import { describe, expect, it } from 'vitest';
import {
  filterPrivateBooks,
  filterCatalogBooks,
  catalogCountries,
  BOOK_PAGE_SIZE,
  type PrivateBook,
  type CatalogBook,
} from './library-view';
const book: PrivateBook = {
  id: 'a',
  title: 'Panadería',
  author: 'José',
  state: 'ready',
  pages: 12,
  date: '01/12/2026',
  canDelete: true,
};
describe('library mobile filters', () => {
  it('finds titles and authors regardless of accents without mixing processing states', () => {
    const other = { ...book, id: 'b', state: 'failed' as const };
    expect(filterPrivateBooks([book, other], 'PANADERIA', 'ready')).toEqual([book]);
    expect(filterPrivateBooks([book, other], 'jose', 'failed')).toEqual([other]);
    expect(filterPrivateBooks([book, other], 'unknown', 'all')).toEqual([]);
    expect(book.canDelete).toBe(true);
  });
  it('combines catalog search and region without mutating or truncating the source', () => {
    const catalog: CatalogBook[] = Array.from({ length: 95 }, (_, i) => ({
      id: String(i),
      title: 'Recetario ' + i,
      author: 'Chef',
      classification: classifyBook({
        region: 'América Latina',
        country: i % 2 ? 'Argentina' : 'Venezuela',
        tags: i % 2 ? ['Panadería'] : [],
      }),
      description: null,
    }));
    expect(
      filterCatalogBooks(catalog, '', 'latin-america-caribbean', 'argentina', 'bread')
    ).toHaveLength(47);
    expect(
      filterCatalogBooks(catalog, 'recetario 1', 'latin-america-caribbean', 'argentina').map(
        (b) => b.id
      )
    ).toEqual(['1', '11', '13', '15', '17', '19']);
    expect(filterCatalogBooks(catalog, 'venezuela', '')).toHaveLength(48);
    expect(catalog).toHaveLength(95);
    expect(BOOK_PAGE_SIZE).toBe(8);
    expect(catalogCountries(catalog)).toEqual([
      ['argentina', 'Argentina'],
      ['venezuela', 'Venezuela'],
    ]);
  });
  it('returns one book for an overlapping region and filters cross-cutting specialties', () => {
    const book: CatalogBook = {
      id: 'one',
      title: 'Test book',
      author: null,
      description: null,
      classification: classifyBook({ region: 'Europa', country: 'Italia', tags: ['Salsas'] }),
    };
    expect(filterCatalogBooks([book], '', 'europe')).toEqual([book]);
    expect(filterCatalogBooks([book], '', 'mediterranean', 'italia', 'sauces')).toEqual([book]);
    expect(filterCatalogBooks([book], 'salsas', '')).toEqual([book]);
    expect(filterCatalogBooks([book], '', 'asia')).toEqual([]);
    expect(filterCatalogBooks([book], '', '', 'mexico')).toEqual([]);
  });
});
