import { describe, expect, it } from 'vitest';
import { classifyBook, REGIONS, SPECIALTIES } from './library-taxonomy';

describe('editorial taxonomy', () => {
  it('keeps the canonical taxonomy international and unique', () => {
    expect(new Set(REGIONS.map((r) => r.id)).size).toBe(REGIONS.length);
    expect(new Set(SPECIALTIES.map((s) => s.id)).size).toBe(SPECIALTIES.length);
  });
  it('does not silently assign ambiguous legacy geography or a country-only region', () => {
    expect(
      classifyBook({
        region: 'Iberoamericana',
        country: 'España',
        style: 'casero',
        tags: ['secret'],
      })
    ).toEqual({
      regions: ['unclassified'],
      country: 'España',
      specialties: [],
    });
    expect(classifyBook({ region: 'Italia' }).regions).toEqual(['unclassified']);
    expect(classifyBook({}).regions).toEqual(['unclassified']);
  });
  it('adds compatible overlaps once and normalizes accents and aliases', () => {
    expect(
      classifyBook({
        region: ' MEDITERRANEA ',
        country: 'ITALIA',
        tags: ['Panadería', 'pan', 'REPOSTERIA'],
        style: 'Pastelería',
      })
    ).toEqual({
      regions: ['mediterranean', 'europe'],
      country: 'Italia',
      specialties: ['bread', 'pastry'],
    });
    expect(classifyBook({ region: 'Europa', country: 'Marruecos' }).regions).toEqual(['europe']);
    expect(classifyBook({ region: 'Latinoamérica', country: 'México' }).regions).toEqual([
      'latin-america-caribbean',
      'north-america',
    ]);
  });
  it('never uses a partial match or makes books international by default', () => {
    expect(
      classifyBook({
        region: 'Internacional',
        tags: ['no panadería', 'fotografía', 'Salsas y fondos'],
      })
    ).toEqual({
      regions: ['international'],
      country: null,
      specialties: ['sauces'],
    });
  });
});
