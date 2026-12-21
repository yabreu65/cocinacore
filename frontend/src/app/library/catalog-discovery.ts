import { REGIONS, SPECIALTIES } from '@/lib/library-taxonomy';
import type { CatalogBook } from './library-view';

// Counts describe the whole available catalog, not just the current page or search.
export function catalogFacetCounts(catalog: readonly CatalogBook[]) {
  return {
    total: catalog.length,
    regions: REGIONS.map(({ id, label }) => ({
      id,
      label,
      count: catalog.filter((book) => book.classification.regions.includes(id)).length,
    })),
    specialties: SPECIALTIES.map(({ id, label }) => ({
      id,
      label,
      count: catalog.filter((book) => book.classification.specialties.includes(id)).length,
    })),
  };
}

export function bookCountLabel(count: number) {
  return count === 0 ? 'Sin libros aún' : count === 1 ? '1 libro' : `${count} libros`;
}
