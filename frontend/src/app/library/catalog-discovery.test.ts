import { describe, expect, it } from 'vitest';
import { classifyBook, REGIONS, SPECIALTIES } from '@/lib/library-taxonomy';
import type { CatalogBook } from './library-view';
import { catalogFacetCounts, bookCountLabel, EMPTY_CATALOG_FILTERS } from './catalog-discovery';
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
    expect([0, 1, 2].map((count) => bookCountLabel(count))).toEqual([
      'Sin libros aún',
      '1 libro',
      '2 libros',
    ]);
  });
  const diverse = [
    book('Italia salsas', { region: 'Europa', country: 'Italia', tags: ['Salsas'] }),
    book('España pan', { region: 'Europa', country: 'España', tags: ['Panadería'] }),
    book('Argentina salsas', { region: 'América Latina', country: 'Argentina', tags: ['Salsas'] }),
    book('Argentina pan', { region: 'América Latina', country: 'Argentina', tags: ['Panadería'] }),
    book('Sin país ni estilo', { region: 'Europa' }),
    book('Sin clasificar', {}),
  ];
  it('projects each region using the active country, specialty and search but not itself', () => {
    const f = {
      ...EMPTY_CATALOG_FILTERS,
      region: 'asia' as const,
      country: 'italia',
      specialty: 'sauces' as const,
      query: 'italia',
    };
    const count = catalogFacetCounts(diverse, f);
    expect(count.matches).toHaveLength(0);
    expect(count.allRegions).toBe(1);
    expect(count.regions.find(({ id }) => id === 'europe')?.count).toBe(1);
    expect(count.regions.find(({ id }) => id === 'mediterranean')?.count).toBe(1);
    expect(count.regions.find(({ id }) => id === 'asia')?.count).toBe(0);
    expect(count.contextualRegions).toBe(true);
    expect(count.hasUnclassified).toBe(true);
  });
  it('projects alternative countries and specialties while preserving all other filters', () => {
    const f = {
      ...EMPTY_CATALOG_FILTERS,
      region: 'latin-america-caribbean' as const,
      country: 'argentina',
      specialty: 'sauces' as const,
    };
    const count = catalogFacetCounts(diverse, f);
    expect(count.matches.map(({ id }) => id)).toEqual(['Argentina salsas']);
    expect(count.allCountries).toBe(1);
    expect(count.countries).toEqual([
      { id: 'argentina', label: 'Argentina', count: 1 },
      { id: 'espana', label: 'España', count: 0 },
      { id: 'italia', label: 'Italia', count: 0 },
    ]);
    expect(count.allSpecialties).toBe(2);
    expect(count.specialties.find(({ id }) => id === 'bread')?.count).toBe(1);
    expect(count.specialties.find(({ id }) => id === 'sauces')?.count).toBe(1);
  });
  it('matches direct projected filters for every facet, also when current search has zero results', () => {
    const cases = [
      EMPTY_CATALOG_FILTERS,
      {
        ...EMPTY_CATALOG_FILTERS,
        query: 'pan',
        region: 'europe' as const,
        country: 'espana',
        specialty: 'bread' as const,
      },
      {
        ...EMPTY_CATALOG_FILTERS,
        query: 'inexistente',
        region: 'asia' as const,
        country: 'italia',
        specialty: 'sauces' as const,
      },
      { ...EMPTY_CATALOG_FILTERS, region: 'unclassified' as const },
    ];
    for (const f of cases) {
      const counts = catalogFacetCounts(diverse, f);
      expect(counts.total).toBe(diverse.length);
      expect(counts.matches).toEqual(
        filterCatalogBooks(diverse, f.query, f.region, f.country, f.specialty)
      );
      expect(counts.allRegions).toBe(
        filterCatalogBooks(diverse, f.query, '', f.country, f.specialty).length
      );
      expect(counts.allCountries).toBe(
        filterCatalogBooks(diverse, f.query, f.region, '', f.specialty).length
      );
      expect(counts.allSpecialties).toBe(
        filterCatalogBooks(diverse, f.query, f.region, f.country, '').length
      );
      for (const { id, count } of counts.regions)
        expect(count).toBe(filterCatalogBooks(diverse, f.query, id, f.country, f.specialty).length);
      for (const { id, count } of counts.countries)
        expect(count).toBe(filterCatalogBooks(diverse, f.query, f.region, id, f.specialty).length);
      for (const { id, count } of counts.specialties)
        expect(count).toBe(filterCatalogBooks(diverse, f.query, f.region, f.country, id).length);
    }
  });
  it('does not infer missing countries or include books more than once', () => {
    const count = catalogFacetCounts(diverse, { ...EMPTY_CATALOG_FILTERS, region: 'europe' });
    expect(count.matches.map(({ id }) => id)).toEqual([
      'Italia salsas',
      'España pan',
      'Sin país ni estilo',
    ]);
    expect(count.countries.some(({ id }) => !id)).toBe(false);
    expect(count.allCountries).toBe(3);
    expect(bookCountLabel(0, true)).toBe('Sin coincidencias');
    expect(bookCountLabel(0, false)).toBe('Sin libros aún');
  });
});
