import {
  classifyBook,
  normalizeTaxonomy,
  regionLabel,
  specialtyLabel,
  REGIONS,
  SPECIALTIES,
  type RegionId,
  type SpecialtyId,
} from '@/lib/library-taxonomy';

export type GlobalBookRow = {
  id: string;
  title: string;
  author: string | null;
  cuisine_region: string;
  cuisine_country: string | null;
  cuisine_style: string | null;
  tags: string[] | null;
};

export const OWNER_BOOK_PAGE_SIZE = 12;
export type OwnerBookSearchParams = Record<string, string | string[] | undefined>;
export type OwnerBookFilters = {
  q: string;
  region: RegionId | '';
  country: string;
  specialty: SpecialtyId | '';
  page: number;
};

function single(param: string | string[] | undefined) {
  return typeof param === 'string' ? param : '';
}
export function parseOwnerBookFilters(params: OwnerBookSearchParams): OwnerBookFilters {
  const page = single(params.page);
  const pageNumber = /^\d{1,9}$/.test(page) ? Number(page) : 1;
  return {
    q: single(params.q).trim().slice(0, 120),
    region: REGIONS.find((option) => option.id === single(params.region))?.id ?? '',
    country: normalizeTaxonomy(single(params.country).slice(0, 120)),
    specialty: SPECIALTIES.find((option) => option.id === single(params.specialty))?.id ?? '',
    page: Math.max(1, pageNumber),
  };
}

export function ownerLibraryHref(filters: OwnerBookFilters, page: number) {
  const query = new URLSearchParams();
  for (const key of ['q', 'region', 'country', 'specialty'] as const) {
    if (filters[key]) query.set(key, filters[key]);
  }
  if (page > 1) query.set('page', String(page));
  return '/owner/global-books' + (query.size ? '?' + query.toString() : '');
}

export function buildOwnerLibraryView(source: readonly GlobalBookRow[], filters: OwnerBookFilters) {
  const books = source.map((row) => ({
    ...row,
    classification: classifyBook({
      region: row.cuisine_region,
      country: row.cuisine_country,
      style: row.cuisine_style,
      tags: row.tags,
    }),
  }));
  const regions = new Set(
    books.flatMap((book) => book.classification.regions).filter((r) => r !== 'unclassified')
  );
  const unclassified = books.filter((book) =>
    book.classification.regions.includes('unclassified')
  ).length;
  const countries = new Map<string, string>();
  for (const book of books) {
    const country = book.classification.country;
    if (country && !countries.has(normalizeTaxonomy(country)))
      countries.set(normalizeTaxonomy(country), country);
  }
  const needle = normalizeTaxonomy(filters.q);
  const matches = books.filter((book) => {
    const c = book.classification;
    return (
      (!filters.region || c.regions.includes(filters.region)) &&
      (!filters.country || normalizeTaxonomy(c.country ?? '') === filters.country) &&
      (!filters.specialty || c.specialties.includes(filters.specialty)) &&
      (!needle ||
        [
          book.title,
          book.author,
          book.cuisine_region,
          book.cuisine_country,
          book.cuisine_style,
          ...(book.tags ?? []),
          ...c.regions.map(regionLabel),
          ...c.specialties.map(specialtyLabel),
        ].some((v) => v !== null && normalizeTaxonomy(v).includes(needle)))
    );
  });
  const pageCount = Math.max(1, Math.ceil(matches.length / OWNER_BOOK_PAGE_SIZE));
  const page = Math.min(filters.page, pageCount);
  const offset = (page - 1) * OWNER_BOOK_PAGE_SIZE;
  return {
    rows: matches.slice(offset, offset + OWNER_BOOK_PAGE_SIZE),
    total: books.length,
    matched: matches.length,
    page,
    pageCount,
    from: matches.length ? offset + 1 : 0,
    to: Math.min(offset + OWNER_BOOK_PAGE_SIZE, matches.length),
    regionCount: regions.size,
    unclassified,
    countries: [...countries].sort((a, b) => a[1].localeCompare(b[1], 'es')),
  };
}
