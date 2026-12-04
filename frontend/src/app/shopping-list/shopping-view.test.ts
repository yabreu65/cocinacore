import { describe, expect, it } from 'vitest';
import { shoppingSections, filterShoppingProducts, confirmedPurchaseSpend } from './shopping-view';
import type { ShoppingItem } from './ShoppingTransferControls';
const row: ShoppingItem = {
  id: 'one',
  ingredient_name: 'Arroz blanco',
  quantity: '700 g',
  status: 'pending',
  source: 'manual',
  transfer_inventory_item_id: null,
  transferred_at: null,
  created_at: '',
  updated_at: '',
};
describe('shopping view status and filters', () => {
  it('separates purchased rows from transferred rows, even for the same ingredient', () => {
    const marked = { ...row, id: 'two', status: 'purchased' as const };
    const transferred = {
      ...marked,
      id: 'three',
      transfer_inventory_item_id: 'stock-1',
      transferred_at: '2026-12-04',
      purchased_quantity: '1',
      purchased_unit: 'kg',
    };
    const result = shoppingSections([row, marked, transferred]);
    expect(result.pending[0].rows).toEqual([row]);
    expect(result.purchased[0].rows).toEqual([marked]);
    expect(result.transferred[0].rows).toEqual([transferred]);
    expect(result.transferred[0].actualPurchased).toBe('1000 g');
  });
  it('filters by accent-insensitive name, category and quantity review without changing the original rows', () => {
    const original = [row, { ...row, id: 'two', ingredient_name: 'Limón', quantity: null }];
    const products = shoppingSections(original).pending;
    expect(filterShoppingProducts(products, 'limon', 'Frutas', true)).toHaveLength(1);
    expect(filterShoppingProducts(products, 'arroz', 'Cereales y derivados', false)).toHaveLength(
      1
    );
    expect(filterShoppingProducts(products, 'arroz', 'Frutas', false)).toHaveLength(0);
    expect(products).toHaveLength(2);
  });
});

it('counts one physical receipt once across grouped source rows and ignores conflicting prices', () => {
  const paid: ShoppingItem = {
    ...row,
    status: 'purchased',
    transfer_inventory_item_id: 'stock-1',
    purchase_price: { amount: '6500.00', currency: 'ARS' },
  };
  expect(
    confirmedPurchaseSpend([
      paid,
      { ...paid, id: 'two' },
      {
        ...paid,
        id: 'three',
        transfer_inventory_item_id: 'stock-2',
        purchase_price: { amount: '2.50', currency: 'USD' },
      },
      { ...paid, id: 'four', transfer_inventory_item_id: 'stock-3', purchase_price: undefined },
    ])
  ).toEqual({
    covered: 2,
    total: 3,
    subtotals: [
      { currency: 'ARS', amount: '6500.00' },
      { currency: 'USD', amount: '2.50' },
    ],
  });
  expect(
    confirmedPurchaseSpend([
      paid,
      { ...paid, id: 'two', purchase_price: { amount: '100', currency: 'ARS' } },
    ])
  ).toEqual({ covered: 0, total: 1, subtotals: [] });
});
