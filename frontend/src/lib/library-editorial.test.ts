import { describe, expect, it } from 'vitest';
import { effectiveClassification, parseEditorialEdit } from './library-editorial';

const base = {
  bookId: '03600000-0000-4000-8000-000000000021',
  expectedRevision: 0,
  regions: ['latin-america-caribbean'],
  country: ' Venezuela ',
  specialties: ['bread'],
};
describe('editorial classification', () => {
  it('normalizes a valid explicit edit', () => {
    expect(parseEditorialEdit(base)).toEqual({ ...base, country: 'Venezuela' });
    expect(parseEditorialEdit({ ...base, country: '' })?.country).toBeNull();
    expect(
      parseEditorialEdit({ ...base, regions: ['asia', 'europe'], specialties: [] })
    ).toMatchObject({ regions: ['europe', 'asia'], specialties: [] });
  });
  it.each([
    { regions: [] },
    { regions: ['invalid'] },
    { regions: ['unclassified', 'asia'] },
    { regions: ['asia', 'asia'] },
    { specialties: ['bread', 'bread'] },
    { specialties: ['unknown'] },
    { country: 'a'.repeat(121) },
    { country: undefined },
    { country: 'bad\ncountry' },
    { expectedRevision: -1 },
    { expectedRevision: 1.5 },
    { expectedRevision: 2147483647 },
    { bookId: 'bad' },
    { userId: 'spoof' },
    { tenantId: 'spoof' },
  ])('rejects invalid or injected fields %j', (override) =>
    expect(parseEditorialEdit({ ...base, ...override })).toBeNull()
  );
  it('preserves fallback and lets the exact curated values override metadata', () => {
    const row = {
      cuisine_region: 'Europa',
      cuisine_country: 'Italia',
      cuisine_style: null,
      tags: ['Panadería'],
    };
    expect(effectiveClassification(row)).toEqual({
      regions: ['europe', 'mediterranean'],
      country: 'Italia',
      specialties: ['bread'],
    });
    expect(
      effectiveClassification({
        ...row,
        editorial_regions: ['asia'],
        editorial_country: null,
        editorial_specialties: [],
        editorial_revision: 1,
      })
    ).toEqual({ regions: ['asia'], country: null, specialties: [] });
  });
});
