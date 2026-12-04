import { describe, expect, it } from 'vitest';
import {
  filterPrivateBooks,
  filterCatalogBooks,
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
    const catalog: CatalogBook[] = Array.from({ length: 90 }, (_, i) => ({
      id: String(i),
      title: 'Recetario ' + i,
      author: 'Chef',
      region: i % 2 ? 'Argentina' : 'Venezuela',
      description: null,
    }));
    expect(filterCatalogBooks(catalog, '', 'Argentina')).toHaveLength(45);
    expect(filterCatalogBooks(catalog, 'recetario 1', 'Argentina').map((b) => b.id)).toEqual([
      '1',
      '11',
      '13',
      '15',
      '17',
      '19',
    ]);
    expect(filterCatalogBooks(catalog, 'venezuela', '')).toHaveLength(45);
    expect(catalog).toHaveLength(90);
    expect(BOOK_PAGE_SIZE).toBe(8);
  });
});
