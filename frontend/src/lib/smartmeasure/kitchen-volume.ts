export type KitchenProfile = 'us-kitchen' | 'metric-kitchen' | 'australian-kitchen';
export type KitchenVolumeUnit = 'ml' | 'l' | 'cup' | 'tablespoon' | 'teaspoon';

// Nominal culinary conventions. Household cutlery may have a different capacity.
export const KITCHEN_VOLUME_ML: Record<KitchenProfile, Record<'cup' | 'tablespoon' | 'teaspoon', number>> = {
  'us-kitchen': { cup: 240, tablespoon: 15, teaspoon: 5 },
  'metric-kitchen': { cup: 250, tablespoon: 15, teaspoon: 5 },
  'australian-kitchen': { cup: 250, tablespoon: 20, teaspoon: 5 },
};

export function kitchenVolumeMl(unit: KitchenVolumeUnit, profile: KitchenProfile): number {
  return unit === 'ml' ? 1 : unit === 'l' ? 1000 : KITCHEN_VOLUME_ML[profile][unit];
}
