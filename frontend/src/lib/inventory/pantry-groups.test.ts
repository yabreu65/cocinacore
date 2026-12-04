import { describe, expect, it } from 'vitest';
import { pantryGroups, pantryStockSummary, friendlyInventoryQuantity } from './pantry-groups';
import { displayInventoryCategory } from './normalize-inventory';
import type { OverviewItem } from './inventory-overview';
const today = new Date(2026, 11, 4, 12);
const row = (
  quantity: string | null,
  unit: string | null,
  expiration_date: string | null = '2026-12-10'
): OverviewItem => ({
  ingredient_name: 'Pechuga de pollo',
  category: 'Proteínas',
  quantity,
  unit,
  expiration_date,
  low_stock_threshold: null,
  estimated_unit_price: null,
  price_currency: null,
  price_reference_quantity: null,
  price_reference_unit: null,
});
describe('pantry display', () => {
  it('groups compatible legacy categories without changing the source lot', () => {
    const a = row('500', 'g'),
      b = { ...row('1.5', 'kg'), category: 'Aves' },
      c = { ...row('1', 'kg'), ingredient_name: 'Muslos de pollo' };
    const groups = pantryGroups([a, b, c]);
    expect(groups).toHaveLength(1);
    expect(groups[0].category).toBe('Aves');
    expect(groups[0].ingredients.map((g) => g.lots.length).sort()).toEqual([1, 2]);
    expect(a.category).toBe('Proteínas');
    expect(displayInventoryCategory('Producto no identificado', 'Proteínas')).toBe('Proteínas');
    expect(displayInventoryCategory('Pollo', 'Otros')).toBe('Otros');
    expect(displayInventoryCategory('Pollo', 'Frutas')).toBe('Frutas');
  });
  it('sums exact compatible quantities only and excludes expired or unverified lots', () => {
    const rows = [
      row('500', 'g'),
      row('800', 'g'),
      row('1.5', 'kg'),
      row('200', 'g', '2026-12-01'),
      row(null, null),
      row('1', 'kg', '2026-02-30'),
      row('2', 'unidad'),
    ];
    expect(pantryStockSummary(rows, today)).toMatchObject({
      text: '2,8 kg + 2 unid.',
      expired: 1,
      unknown: 2,
    });
    expect(pantryStockSummary([row('0.0001', 'kg'), row('0.0001', 'g')], today).text).toBe(
      '0,1001 g'
    );
    expect(pantryStockSummary([row('0', 'g')], today).text).toBe('0 g');
    expect(pantryStockSummary([row(null, null)], today).text).toBe('Sin cantidad verificada');
    expect(pantryStockSummary([row('1', 'kg', null)], today).undated).toBe(1);
  });
  it('displays mass and volume without rounding or changing stored quantities', () => {
    expect(friendlyInventoryQuantity(row('2500', 'g'))).toBe('2,5 kg');
    expect(friendlyInventoryQuantity(row('0.75', 'l'))).toBe('750 ml');
    expect(friendlyInventoryQuantity(row('2000', 'ml'))).toBe('2 L');
    expect(friendlyInventoryQuantity(row('1 kg', null))).toBe('Cantidad por revisar');
  });
});
