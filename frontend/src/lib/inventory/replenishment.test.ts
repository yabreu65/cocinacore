import { describe, expect, it } from 'vitest';
import {
  buildReplenishment,
  type ReplenishmentStock,
  type ReplenishmentShopping,
} from './replenishment';
const stock = (changes: Partial<ReplenishmentStock> = {}): ReplenishmentStock => ({
  ingredient_name: 'Arroz',
  quantity: '0.5',
  unit: 'kg',
  low_stock_threshold: '2',
  expiration_date: null,
  ...changes,
});
const date = '2026-12-15';
const run = (rows: ReplenishmentStock[], shopping: ReplenishmentShopping[] = []) =>
  buildReplenishment(rows, shopping, date);
describe('stock replenishment', () => {
  it('recommends the exact quantity required to reach minimum', () => {
    expect(run([stock()])).toMatchObject([
      { key: 'arroz', status: 'buy', available: '0.5', minimum: '2', quantity: '1.5', unit: 'kg' },
    ]);
  });
  it('combines compatible lots without multiplying the minimum', () => {
    expect(
      run([
        stock(),
        stock({
          ingredient_name: ' ARROZ ',
          quantity: '500',
          unit: 'g',
          low_stock_threshold: '2000',
        }),
      ])
    ).toMatchObject([{ available: '1', quantity: '1', unit: 'kg' }]);
    expect(run([stock(), stock({ quantity: '1.5', low_stock_threshold: null })])).toEqual([]);
  });
  it('requires review for differing minima, unknown amounts, units or expired lots', () => {
    for (const other of [
      stock({ low_stock_threshold: '3' }),
      stock({ quantity: null }),
      stock({ unit: 'l' }),
      stock({ expiration_date: '2026-12-14' }),
    ])
      expect(run([stock(), other])[0]).toMatchObject({ status: 'review', quantity: null });
  });
  it('never invents a target for depleted stock without a minimum', () => {
    expect(run([stock({ quantity: '0', low_stock_threshold: null })])[0]).toMatchObject({
      status: 'review',
      quantity: null,
    });
    expect(run([stock({ low_stock_threshold: null })])).toEqual([]);
  });
  it('suppresses active shopping duplicates, not completed history', () => {
    const shopping = {
      ingredient_name: 'Arroz',
      status: 'pending',
      transfer_inventory_item_id: null,
      transferred_at: null,
    };
    expect(run([stock()], [shopping])[0].status).toBe('listed');
    expect(run([stock()], [{ ...shopping, status: 'purchased' }])[0].status).toBe('listed');
    expect(
      run([stock()], [{ ...shopping, status: 'purchased', transferred_at: '2026-12-14' }])[0].status
    ).toBe('buy');
  });
  it('ignores archived stock and does not suggest at or above minimum', () => {
    expect(run([stock({ archived_at: '2026-12-14' })])).toEqual([]);
    expect(run([stock({ quantity: '2' })])).toEqual([]);
    expect(run([stock({ quantity: '3' })])).toEqual([]);
  });
  it('does not silently round amounts below storage precision', () => {
    expect(run([stock({ quantity: '0.00001', low_stock_threshold: '0.0001' })])[0]).toMatchObject({
      status: 'review',
    });
  });
});

it('does not duplicate replenishment for a plural pending shopping item', () => {
  const rows = [
    stock({ ingredient_name: 'Huevo', quantity: '1', unit: 'unidad', low_stock_threshold: '6' }),
    stock({ ingredient_name: 'Huevos', quantity: '2', unit: 'unidad', low_stock_threshold: '6' }),
  ];
  expect(run(rows)).toMatchObject([{ key: 'huevo', available: '3', quantity: '3' }]);
  expect(
    run(rows, [
      {
        ingredient_name: 'Huevos',
        status: 'pending',
        transfer_inventory_item_id: null,
        transferred_at: null,
      },
    ])
  ).toMatchObject([{ key: 'huevo', status: 'listed' }]);
});
