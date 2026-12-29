/** Use confirmed dashboard data only; an unavailable dashboard is never a new household. */
export function isFirstHouseholdVisit(data: {
  tenantType: 'home' | 'professional';
  onboardingCompleted: boolean;
  inventory: readonly unknown[];
  hasSavedRecipes: boolean;
  recentRecipes: readonly unknown[];
} | null): boolean {
  return data !== null && data.tenantType === 'home' && !data.onboardingCompleted &&
    data.inventory.length === 0 && !data.hasSavedRecipes && data.recentRecipes.length === 0;
}
