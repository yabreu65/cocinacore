import {
  REGIONS,
  SPECIALTIES,
  normalizeTaxonomy,
  type RegionId,
  type SpecialtyId,
} from '@/lib/library-taxonomy';
import { catalogCountries, filterCatalogBooks, type CatalogBook } from './library-view';

export type CatalogFilters = {
  query: string;
  region: RegionId | '';
  country: string;
  specialty: SpecialtyId | '';
};

export const EMPTY_CATALOG_FILTERS: CatalogFilters = {
  query: '',
  region: '',
  country: '',
  specialty: '',
};

// A facet predicts the result of replacing just that selection, keeping the other
// filters in force. Counts are from the entire eligible catalog, never pagination.
export function catalogFacetCounts(
  catalog: readonly CatalogBook[],
  { query, region, country, specialty }: CatalogFilters = EMPTY_CATALOG_FILTERS
) {
  const withoutRegion = filterCatalogBooks(catalog, query, '', country, specialty);
  const withoutCountry = filterCatalogBooks(catalog, query, region, '', specialty);
  const withoutSpecialty = filterCatalogBooks(catalog, query, region, country);
  const matches = filterCatalogBooks(catalog, query, region, country, specialty);
  return {
    total: catalog.length,
    matches,
    allRegions: withoutRegion.length,
    allCountries: withoutCountry.length,
    allSpecialties: withoutSpecialty.length,
    contextualRegions: Boolean(query.trim() || country || specialty),
    hasUnclassified: catalog.some((book) => book.classification.regions.includes('unclassified')),
    regions: REGIONS.map(({ id, label }) => ({
      id,
      label,
      count: withoutRegion.filter((book) => book.classification.regions.includes(id)).length,
    })),
    countries: catalogCountries(catalog).map(([id, label]) => ({
      id,
      label,
      count: withoutCountry.filter(
        (book) => normalizeTaxonomy(book.classification.country ?? '') === id
      ).length,
    })),
    specialties: SPECIALTIES.map(({ id, label }) => ({
      id,
      label,
      count: withoutSpecialty.filter((book) => book.classification.specialties.includes(id)).length,
    })),
  };
}

export type CatalogFacetCounts = ReturnType<typeof catalogFacetCounts>;

export function bookCountLabel(count: number, contextual = false) {
  return count === 0
    ? contextual
      ? 'Sin coincidencias'
      : 'Sin libros aún'
    : count === 1
      ? '1 libro'
      : `${count} libros`;
}
