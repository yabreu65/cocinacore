import { describe, expect, it } from 'vitest';
import { consolidateShoppingItems } from './consolidate-shopping';
import type { ShoppingItem } from './ShoppingTransferControls';
import { buildSupermarketBatch, estimateSupermarket, supermarketGroups, MAX_BATCH_PRODUCTS } from './supermarket';

const row = (id: string, name: string, quantity: string | null): ShoppingItem => ({
  id, ingredient_name: name, quantity, source: 'manual', status: 'pending',
  transfer_inventory_item_id: null, transferred_at: null, created_at: '', updated_at: '',
});
const products = consolidateShoppingItems([
  row('1', 'Huevo', '26 unidad'), row('2', 'Arroz blanco', '700 g'),
  row('3', 'Leche', '1 l'), row('4', 'Ingrediente por revisar', null),
]);

describe('modo supermercado', () => {
  it('groups all products once by existing inventory category', () => {
    expect(supermarketGroups(products).map((group) => group.category)).toEqual(['Cereales y derivados', 'Lácteos', 'Huevos', 'Otros']);
    expect(supermarketGroups(products).flatMap((group) => group.products)).toHaveLength(4);
  });
  it('submits only explicitly selected products with compatible quantities', () => {
    const result = buildSupermarketBatch(products, {
      [products[0].key]: { amount: '30', unit: 'unidad' },
      [products[1].key]: { amount: '1', unit: 'kg' },
    });
    expect(result).toMatchObject({ ok: true, entries: [
      { product: { key: products[0].key }, actualQuantity: '30 unidad' },
      { product: { key: products[1].key }, actualQuantity: '1 kg' },
    ] });
  });
  it('rejects incomplete, insufficient, incompatible or stale drafts before writing', () => {
    for (const draft of [{ amount: '25', unit: 'unidad' }, { amount: '30', unit: 'kg' }, { amount: '', unit: 'unidad' }]) {
      expect(buildSupermarketBatch(products, { [products[0].key]: draft }).ok).toBe(false);
    }
    expect(buildSupermarketBatch(products, { [products[3].key]: { amount: '1', unit: 'unidad' } }).ok).toBe(false);
    expect(buildSupermarketBatch(products, { 'pending:deleted': { amount: '1', unit: 'unidad' } }).ok).toBe(false);
    expect(buildSupermarketBatch(products, {}).ok).toBe(false);
  });
  it('estimates only exact, unambiguous price references, grouped by currency', () => {
    const price = (ingredient_name: string, amount: string, currency: string, unit: string) => ({
      ingredient_name, estimated_unit_price: amount, price_currency: currency,
      price_reference_quantity: '1', price_reference_unit: unit,
    });
    const refs = [price('Huevos', '2', 'ARS', 'unidad'), price('Arroz blanco', '3', 'USD', 'kg'), price('Leche', '4', 'ARS', 'kg')];
    expect(estimateSupermarket(products, refs)).toEqual({
      covered: 2, total: 4, subtotals: [{ currency: 'ARS', amount: '60.00' }, { currency: 'USD', amount: '3.00' }],
    });
    expect(estimateSupermarket(products, [...refs, price('Huevos', '8', 'ARS', 'unidad')]).covered).toBe(1);
  });
});

it('accepts 35 explicitly selected distinct products and rejects selections beyond the bound', () => {
  const many = consolidateShoppingItems(Array.from({length: MAX_BATCH_PRODUCTS+1}, (_,i)=>row(String(i),'Producto '+i,'100 g')));
  const draft = Object.fromEntries(many.slice(0,35).map(p=>[p.key,{amount:'150',unit:'g'}]));
  const plan = buildSupermarketBatch(many,draft);
  expect(plan.ok && plan.entries.length).toBe(35);
  expect(buildSupermarketBatch(many,Object.fromEntries(many.map(p=>[p.key,{amount:'150',unit:'g'}]))).ok).toBe(false);
});
it('categorizes avocado, palta and lime as fruit without merging different names', () => {
  const items = consolidateShoppingItems([row('a','Aguacate','1 unidad'),row('b','Palta','1 unidad'),row('c','Lima','2 unidad')]);
  expect(supermarketGroups(items)).toEqual([{category:'Frutas',products:items}]);
});
