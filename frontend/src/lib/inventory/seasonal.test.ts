import { describe, expect, it } from 'vitest';
import { seasonalGuide, seasonIndex } from './seasonal';

const now = new Date('2026-12-16T12:00Z');
const profile = { identity: [], avoid: [], preferred: [], goals: [] };
describe('Argentine shopping calendar', () => {
  it('uses all twelve months in Buenos Aires including the year boundary', () => {
    expect(
      Array.from({ length: 12 }, (_, m) => seasonIndex(new Date(Date.UTC(2026, m, 15))))
    ).toEqual([0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 0]);
    expect(seasonIndex(new Date('2026-12-01T02:59:59Z'))).toBe(3);
    expect(seasonIndex(new Date('2026-12-01T03:00:00Z'))).toBe(0);
    expect(seasonIndex(new Date('2027-01-01T03:00:00Z'))).toBe(0);
  });
  it('offers both groups without a saved profile and does not invent pantry matches', () => {
    const guide = seasonalGuide({ profile: null }, now);
    expect(guide.seasons.map((s) => s.title)).toEqual(['Verano', 'Otoño', 'Invierno', 'Primavera']);
    for (const s of guide.seasons) {
      expect(s.vegetables.length).toBeGreaterThan(0);
      expect(s.fruits.length).toBeGreaterThan(0);
      expect([...s.vegetables, ...s.fruits].every((i) => !i.inPantry)).toBe(true);
    }
  });
  it('recognizes accents, aliases and plurals but keeps preparations distinct', () => {
    const quickLots = ['Tomate en lata', 'Maiz', 'Berenjenas'].map((ingredient_name) => ({
      ingredient_name,
      quantity: '1',
      unit: 'kg',
      expiration_date: null,
    }));
    const guide = seasonalGuide({ profile, quickLots }, now);
    expect(guide.seasons[0].vegetables.map((i) => i.inPantry)).toEqual([false, true, true]);
  });
  it('respects allergies, exclusions, dislikes, aliases and citrus as a category', () => {
    const guide = seasonalGuide(
      {
        profile: {
          ...profile,
          allergies: ['tomates'],
          avoid: ['sin maíz', 'cítricos'],
          dislikedIngredients: ['UVA'],
        },
      },
      now
    );
    expect(guide.seasons[0].vegetables.map((i) => i.name)).toEqual(['Berenjena']);
    expect(guide.seasons[0].fruits.map((i) => i.name)).not.toContain('Uva');
    expect(guide.seasons[2].fruits).toEqual([]);
    expect(guide.seasons[0].vegetables[0].review).toBe(true);
  });
  it('keeps an empty selection when all products are excluded', () => {
    const guide = seasonalGuide(
      { profile: { ...profile, avoid: ['lechuga', 'arveja', 'chaucha', 'frutilla', 'arándano'] } },
      now
    );
    expect(guide.seasons[3]).toMatchObject({ vegetables: [], fruits: [] });
  });
});
