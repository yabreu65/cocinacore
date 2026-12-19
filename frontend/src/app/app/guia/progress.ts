import { safeFetch } from '@/lib/api';
import { readInventoryPrice, type StoredInventoryPrice } from '@/lib/inventory/inventory-price';
import { currentFortnightPeriod } from '@/lib/inventory/household-budget';
import type { HouseholdBudget } from '@/lib/inventory/budget-settings';

export type GuideProgress = {
  steps: (boolean | null)[];
  prices: { known: number; total: number } | null;
};
type Food = StoredInventoryPrice & { item_kind?: string };
export async function loadGuideProgress(signal: AbortSignal): Promise<GuideProgress> {
  async function read<T>(path: string): Promise<T | null> {
    try {
      const result = await safeFetch<T>(path, { credentials: 'same-origin', cache: 'no-store', signal });
      return result.ok ? result.data : null;
    } catch { return null; }
  }
  const [dashboard, inventory, budget, menu, shopping] = await Promise.all([
    read<{ onboardingCompleted: boolean }>('/api/dashboard'),
    read<{ items: Food[] }>('/api/inventory'),
    read<HouseholdBudget>('/api/shopping-list/budget'),
    read<{ plan: unknown }>('/api/meal-plan'),
    read<{ items: unknown[] }>('/api/shopping-list'),
  ]);
  const foods = Array.isArray(inventory?.items) ? inventory.items.filter(item => item.item_kind !== 'household') : null;
  const prices = foods ? { total: foods.length, known: foods.filter(item => readInventoryPrice(item).status === 'known').length } : null;
  const settings = budget?.settings;
  const activeBudget = budget === null ? null : Boolean(settings && (
    settings.weekly !== null || settings.monthly !== null ||
    (settings.fortnight != null && currentFortnightPeriod(settings.timeZone, settings.fortnightStart))
  ));
  return {
    steps: [
      typeof dashboard?.onboardingCompleted === 'boolean' ? dashboard.onboardingCompleted : null,
      foods ? foods.length > 0 : null,
      prices ? prices.total > 0 && prices.known === prices.total : null,
      activeBudget,
      menu && 'plan' in menu ? menu.plan !== null : null,
      Array.isArray(shopping?.items) ? shopping.items.length > 0 : null,
    ],
    prices,
  };
}
