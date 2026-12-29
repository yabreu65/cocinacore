import { describe, expect, it, vi } from 'vitest';
import {
  fillMissingQuickCurrencies, initialQuickPrice, prepareQuickPrices, runQuickPriceUpdates,
  type QuickPriceItem,
} from './quick-price-entry';

const item = (id: string, overrides: Partial<QuickPriceItem> = {}): QuickPriceItem => ({
  id, ingredient_name: 'Arroz', unit: 'kg', quantity: '2', expiration_date: null, revision: '1:1', ...overrides,
});

describe('quick price entry', () => {
  it('uses the visible reference and never promotes an unconfirmed legacy amount', () => {
    expect(initialQuickPrice(item('a', { estimated_unit_price: '400' }), 'ARS')).toEqual({
      amount: '', currency: 'ARS', referenceQuantity: '1', referenceUnit: 'kg', revision: '1:1',
    });
    expect(initialQuickPrice(item('b', {
      estimated_unit_price: '400', price_currency: 'USD', price_reference_quantity: '500', price_reference_unit: 'g',
    }), 'ARS')).toEqual({ amount: '', currency: 'USD', referenceQuantity: '500', referenceUnit: 'g', revision: '1:1' });
    expect(initialQuickPrice(item('c', { unit: null }), '').referenceUnit).toBe('');
  });

  it('fills only empty currencies and keeps explicit currencies and drafts intact', () => {
    const a = { ...initialQuickPrice(item('a'), ''), amount: '12' };
    const b = initialQuickPrice(item('b'), 'USD');
    expect(fillMissingQuickCurrencies({ a, b }, 'ARS')).toEqual({
      a: { ...a, currency: 'ARS' }, b,
    });
  });

  it('omits empty rows, validates entered prices and keeps the draft revision after another reload', () => {
    const rows = [item('a', { revision: '2:2' }), item('b'), item('c')];
    const prepared = prepareQuickPrices(rows, {
      a: { ...initialQuickPrice(rows[0], 'ARS'), amount: '2500,50', revision: '1:1' },
      b: { ...initialQuickPrice(rows[1], 'ARS'), amount: '-2' },
      c: initialQuickPrice(rows[2], 'ARS'),
    });
    expect(prepared.jobs).toEqual([{ id: 'a', revision: '1:1', priceReference: {
      amount: '2500.5', currency: 'ARS', referenceQuantity: '1', referenceUnit: 'kg',
    } }]);
    expect(prepared.errors.b).toBeTruthy();
    expect(prepared.errors.c).toBeUndefined();
  });

  it('rejects ambiguous thousands separators instead of saving a smaller price', () => {
    const row = item('a');
    const draft = initialQuickPrice(row, 'ARS');
    expect(prepareQuickPrices([row], { a: { ...draft, amount: '2.500' } }).errors.a).toBeTruthy();
    expect(prepareQuickPrices([row], { a: { ...draft, amount: '2500', referenceQuantity: '1,000' } }).errors.a).toBeTruthy();
    expect(prepareQuickPrices([row], { a: { ...draft, amount: '2500,50' } }).jobs).toHaveLength(1);
  });

  it('continues independent conflicts and stops after an uncertain write without retrying', async () => {
    const jobs = ['a', 'b', 'c', 'd'].map(id => ({
      id, revision: '1:1', priceReference: { amount: '10', currency: 'ARS' as const, referenceQuantity: '1', referenceUnit: 'kg' as const },
    }));
    const send = vi.fn()
      .mockResolvedValueOnce({ ok: true, item: item('a') })
      .mockResolvedValueOnce({ ok: false, status: 409, error: 'Cambió' })
      .mockRejectedValueOnce(new Error('network'));
    const results: unknown[] = [];
    await runQuickPriceUpdates(jobs, send, result => results.push(result));
    expect(send).toHaveBeenCalledTimes(3);
    expect(results).toMatchObject([
      { id: 'a', status: 'saved' }, { id: 'b', status: 'review' },
      { id: 'c', status: 'review' }, { id: 'd', status: 'invalid' },
    ]);
  });

  it('stops on authentication errors', async () => {
    const job = { id: 'a', revision: '1:1', priceReference: { amount: '10', currency: 'ARS' as const, referenceQuantity: '1', referenceUnit: 'kg' as const } };
    const send = vi.fn().mockResolvedValue({ ok: false, status: 401, error: 'Unauthorized' });
    const results: unknown[] = [];
    await runQuickPriceUpdates([job, { ...job, id: 'b' }], send, result => results.push(result));
    expect(send).toHaveBeenCalledTimes(1);
    expect(results).toMatchObject([{ id: 'a', status: 'review' }, { id: 'b', status: 'invalid' }]);
  });
});
