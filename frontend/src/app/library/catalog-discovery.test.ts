import { describe, expect, it } from 'vitest';
import { classifyBook, REGIONS, SPECIALTIES } from '@/lib/library-taxonomy';
import type { CatalogBook } from './library-view';
import { catalogFacetCounts, bookCountLabel } from './catalog-discovery';
import { filterCatalogBooks } from './library-view';

function book(id: string, metadata: Parameters<typeof classifyBook>[0]): CatalogBook {
  return { id, title: id, author: null, description: null, classification: classifyBook(metadata) };
}

describe('catalog discovery counts', () => {
  it('counts every canonical group, even when empty', () => {
    const counts = catalogFacetCounts([]);
    expect(counts.total).toBe(0);
    expect(counts.regions.map(({ id }) => id)).toEqual(REGIONS.map(({ id }) => id));
    expect(counts.specialties.map(({ id }) => id)).toEqual(SPECIALTIES.map(({ id }) => id));
    expect([...counts.regions, ...counts.specialties].every(({ count }) => count === 0)).toBe(true);
  });
  it('counts overlapping regions separately, never as duplicate books', () => {
    const catalog = [
      book('one', { region: 'Europa', country: 'Italia', tags: ['Salsas'] }),
      book('two', {}),
      book('three', { region: 'Asia', style: 'Panadería' }),
    ];
    const counts = catalogFacetCounts(catalog);
    expect(counts.total).toBe(3);
    for (const { id, count } of counts.regions) {
      expect(count).toBe(filterCatalogBooks(catalog, '', id).length);
    }
    for (const { id, count } of counts.specialties) {
      expect(count).toBe(filterCatalogBooks(catalog, '', '', '', id).length);
    }
    expect(counts.regions.find(({ id }) => id === 'mediterranean')?.count).toBe(1);
    expect(counts.regions.find(({ id }) => id === 'europe')?.count).toBe(1);
    expect(counts.regions.find(({ id }) => id === 'unclassified')?.count).toBe(1);
    expect(filterCatalogBooks(catalog, '', '')).toHaveLength(3);
  });
  it('uses the complete catalog rather than the page size', () => {
    const catalog = Array.from({ length: 95 }, (_, i) => book(String(i), { region: 'Asia' }));
    expect(catalogFacetCounts(catalog).regions.find(({ id }) => id === 'asia')?.count).toBe(95);
  });
  it('labels zero and singular counts clearly', () => {
    expect([0, 1, 2].map(bookCountLabel)).toEqual(['Sin libros aún', '1 libro', '2 libros']);
  });
});
