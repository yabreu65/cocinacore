import { describe, expect, it } from 'vitest';
import { isFirstHouseholdVisit } from './dashboard-start';

const empty = {
  tenantType: 'home' as const,
  onboardingCompleted: false,
  inventory: [],
  hasSavedRecipes: false,
  recentRecipes: [],
};

describe('first household visit', () => {
  it('requires confirmed data for an empty household', () => {
    expect(isFirstHouseholdVisit(null)).toBe(false);
    expect(isFirstHouseholdVisit(empty)).toBe(true);
    expect(isFirstHouseholdVisit({ ...empty, tenantType: 'professional' })).toBe(false);
  });

  it.each([
    { onboardingCompleted: true },
    { inventory: [{ id: 'food' }] },
    { hasSavedRecipes: true },
    { recentRecipes: [{ id: 'idea' }] },
  ])('keeps the regular dashboard when there is activity %s', (activity) => {
    expect(isFirstHouseholdVisit({ ...empty, ...activity })).toBe(false);
  });
});
