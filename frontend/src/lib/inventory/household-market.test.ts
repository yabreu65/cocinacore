import { describe, expect, it } from 'vitest';
import { HOUSEHOLD_MARKET_CATALOG, householdSuggestedQuantity } from './household-market';

describe('optional household market suggestions', () => {
  it('includes familiar non-food needs without automatically selecting anything', () => {
    expect(HOUSEHOLD_MARKET_CATALOG.map((item) => item.name)).toEqual(expect.arrayContaining([
      'Pasta dental', 'Jabón de baño', 'Jabón para lavar ropa', 'Lavandina (cloro)',
    ]));
    expect(new Set(HOUSEHOLD_MARKET_CATALOG.map((item) => item.id)).size).toBe(HOUSEHOLD_MARKET_CATALOG.length);
  });
  it('uses the household size only for an individually assigned item and safely handles unknown sizes', () => {
    const brush = HOUSEHOLD_MARKET_CATALOG.find((item) => item.id === 'toothbrush')!;
    const bleach = HOUSEHOLD_MARKET_CATALOG.find((item) => item.id === 'bleach')!;
    expect(householdSuggestedQuantity(brush, 4)).toBe(4);
    expect(householdSuggestedQuantity(bleach, 4)).toBe(1);
    for (const people of [null, 0, 13, 1.5, NaN]) expect(householdSuggestedQuantity(brush, people)).toBe(1);
  });
});
