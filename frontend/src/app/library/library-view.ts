import type { PdfProcessingStatus } from '@/lib/db/types';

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
  region: string;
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

export function filterCatalogBooks(books: readonly CatalogBook[], query: string, region: string) {
  return books.filter(
    (book) =>
      matches(query, [book.title, book.author, book.region]) && (!region || book.region === region)
  );
}
