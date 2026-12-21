import type { PdfProcessingStatus } from '@/lib/db/types';
import {
  normalizeTaxonomy,
  regionLabel,
  specialtyLabel,
  type BookClassification,
  type RegionId,
  type SpecialtyId,
} from '@/lib/library-taxonomy';

export type PrivateBook = {
  id: string;
  title: string;
  author: string | null;
  state: PdfProcessingStatus;
  pages: number | null;
  date: string;
  canDelete: boolean;
};
export type CatalogBook = {
  id: string;
  title: string;
  author: string | null;
  description: string | null;
  classification: BookClassification;
};
export type BookStateFilter = 'all' | PdfProcessingStatus;
export const BOOK_PAGE_SIZE = 8;

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
function matches(query: string, values: (string | null)[]) {
  const needle = normalize(query);
  return !needle || values.some((value) => value !== null && normalize(value).includes(needle));
}

export function filterPrivateBooks(
  books: readonly PrivateBook[],
  query: string,
  state: BookStateFilter
) {
  return books.filter(
    (book) => matches(query, [book.title, book.author]) && (state === 'all' || book.state === state)
  );
}

export function filterCatalogBooks(
  books: readonly CatalogBook[],
  query: string,
  region: RegionId | '',
  country = '',
  specialty: SpecialtyId | '' = ''
) {
  return books.filter((book) => {
    const { regions, country: bookCountry, specialties } = book.classification;
    return (
      matches(query, [
        book.title,
        book.author,
        bookCountry,
        ...regions.map(regionLabel),
        ...specialties.map(specialtyLabel),
      ]) &&
      (!region || regions.includes(region)) &&
      (!country || normalizeTaxonomy(bookCountry ?? '') === country) &&
      (!specialty || specialties.includes(specialty))
    );
  });
}

export function catalogCountries(books: readonly CatalogBook[]) {
  const countries = new Map<string, string>();
  for (const book of books) {
    const country = book.classification.country;
    if (country && !countries.has(normalizeTaxonomy(country)))
      countries.set(normalizeTaxonomy(country), country);
  }
  return [...countries].sort((a, b) => a[1].localeCompare(b[1], 'es'));
}
