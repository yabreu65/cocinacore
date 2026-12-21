import {
  classifyBook,
  REGIONS,
  SPECIALTIES,
  type BookClassification,
  type RegionId,
  type SpecialtyId,
} from './library-taxonomy';

export type EditorialColumns = {
  editorial_regions?: RegionId[] | null;
  editorial_country?: string | null;
  editorial_specialties?: SpecialtyId[] | null;
  editorial_revision?: number | null;
};

export function effectiveClassification(
  row: EditorialColumns & {
    cuisine_region: string;
    cuisine_country: string | null;
    cuisine_style: string | null;
    tags: string[] | null;
  }
): BookClassification {
  if (row.editorial_revision && row.editorial_regions && row.editorial_specialties) {
    return {
      regions: row.editorial_regions,
      country: row.editorial_country ?? null,
      specialties: row.editorial_specialties,
    };
  }
  return classifyBook({
    region: row.cuisine_region,
    country: row.cuisine_country,
    style: row.cuisine_style,
    tags: row.tags,
  });
}

export type EditorialEdit = BookClassification & { bookId: string; expectedRevision: number };

export function parseEditorialEdit(input: unknown): EditorialEdit | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  if (
    Object.keys(value).some(
      (key) => !['bookId', 'expectedRevision', 'regions', 'country', 'specialties'].includes(key)
    )
  )
    return null;
  const { bookId, expectedRevision, regions, country, specialties } = value;
  if (
    typeof bookId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookId)
  )
    return null;
  if (
    typeof expectedRevision !== 'number' ||
    !Number.isInteger(expectedRevision) ||
    expectedRevision < 0 ||
    expectedRevision >= 2147483647
  )
    return null;
  if (
    !Array.isArray(regions) ||
    !regions.length ||
    regions.length > REGIONS.length ||
    new Set(regions).size !== regions.length ||
    !regions.every((r) => REGIONS.some((option) => option.id === r))
  )
    return null;
  if (regions.includes('unclassified') && regions.length !== 1) return null;
  if (
    !Array.isArray(specialties) ||
    specialties.length > SPECIALTIES.length ||
    new Set(specialties).size !== specialties.length ||
    !specialties.every((s) => SPECIALTIES.some((option) => option.id === s))
  )
    return null;
  if (
    country !== null &&
    (typeof country !== 'string' ||
      country.trim().length > 120 ||
      /[\u0000-\u001f\u007f]/.test(country))
  )
    return null;
  return {
    bookId,
    expectedRevision,
    regions: REGIONS.filter((r) => regions.includes(r.id)).map((r) => r.id),
    country: typeof country === 'string' ? country.trim() || null : null,
    specialties: SPECIALTIES.filter((s) => specialties.includes(s.id)).map((s) => s.id),
  };
}
