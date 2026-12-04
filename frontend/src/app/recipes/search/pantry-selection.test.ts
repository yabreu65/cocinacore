import { describe, it, expect } from 'vitest';
import { pantryChoices, togglePantryIngredient } from './pantry-selection';
import type { OverviewItem } from '@/lib/inventory/inventory-overview';
const today = new Date(2026, 11, 4, 12);
const lot = (
  ingredient_name: string,
  quantity: string | null,
  unit: string | null,
  expiration_date: string | null
): OverviewItem => ({
  ingredient_name,
  quantity,
  unit,
  expiration_date,
  category: null,
  low_stock_threshold: null,
});
describe('assistant pantry selection', () => {
  it('combines compatible lots but excludes expired, invalid-date and empty ones', () => {
    const items = [
      lot('Pollo', '500', 'g', '2099-01-01'),
      lot('pollo', '1', 'kg', '2099-02-01'),
      lot('Pollo', '2', 'kg', '2020-01-01'),
      lot('Pollo', '0', 'kg', null),
      lot('Otro', '2', 'kg', 'invalid'),
      lot('Arroz', null, null, null),
    ];
    expect(pantryChoices(items, today)).toEqual([
      {
        key: 'arroz',
        name: 'Arroz',
        quantity: 'Sin cantidad verificada',
        needsReview: true,
        soon: false,
      },
      { key: 'pollo', name: 'Pollo', quantity: '1,5 kg', needsReview: false, soon: false },
    ]);
  });
  it('toggles a name without duplicating or replacing manual ingredients', () => {
    expect(togglePantryIngredient('arroz\nLimón', 'limon')).toBe('arroz');
    expect(togglePantryIngredient('arroz', 'Pollo')).toBe('arroz\nPollo');
    expect(togglePantryIngredient('arroz', 'pollo\ncarne')).toBe('arroz');
    const full = Array.from({ length: 30 }, (_, i) => 'Ingrediente ' + i).join('\n');
    expect(togglePantryIngredient(full, 'Pollo')).toBe(full);
  });
});
