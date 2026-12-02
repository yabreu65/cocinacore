import { describe, expect, it } from 'vitest';
import { validateActualPurchaseQuantity, suggestedPurchaseDraft } from './purchase-quantity';

describe('confirmación de compra real', () => {
  it('exige una cantidad ingresada explícitamente', () => {
    expect(validateActualPurchaseQuantity('', 'g', 1000)).toMatch(/Ingresá/);
    expect(validateActualPurchaseQuantity('  ', 'g', 1000)).toMatch(/Ingresá/);
  });
  it('rechaza cantidades sin unidad, negativas o cero', () => {
    expect(validateActualPurchaseQuantity('1.5', 'g', 1000)).toMatch(/unidad/);
    expect(validateActualPurchaseQuantity('0 kg', 'g', 1000)).not.toBeNull();
    expect(validateActualPurchaseQuantity('-2 kg', 'g', 1000)).not.toBeNull();
  });
  it('rechaza unidades incompatibles y menos cantidad que la requerida', () => {
    expect(validateActualPurchaseQuantity('2 l', 'g', 1000)).not.toBeNull();
    expect(validateActualPurchaseQuantity('500 g', 'g', 1000)).toMatch(/no cubre/);
  });
  it('admite una cantidad compatible, realmente ingresada', () => {
    expect(validateActualPurchaseQuantity('1.5 kg', 'g', 1000)).toBeNull();
    expect(validateActualPurchaseQuantity('1500 g', 'g', 1000)).toBeNull();
    expect(validateActualPurchaseQuantity('1,5 kg', 'g', 1000)).toBeNull();
    expect(validateActualPurchaseQuantity('4 unidad', 'unidad', 2)).toBeNull();
  });
  it('requiere número entero para unidades', () => {
    expect(validateActualPurchaseQuantity('1.5 unidad', 'unidad', 1)).not.toBeNull();
  });
});

describe('atajo explícito de cantidad sugerida', () => {
  it.each([
    ['30 unidad', 'unidad', 26, { amount: '30', unit: 'unidad' }],
    ['1000 g', 'g', 700, { amount: '1', unit: 'kg' }],
    ['1500 ml', 'ml', 1200, { amount: '1.5', unit: 'l' }],
    ['350 g', 'g', 350, { amount: '350', unit: 'g' }],
  ] as const)('prepara %s sin cambiar la cantidad real', (purchaseQuantity, unit, requiredAmount, expected) => {
    expect(suggestedPurchaseDraft({ purchaseQuantity, unit, requiredAmount, needsReview: false, status: 'pending' })).toEqual(expected);
  });

  it('no propone cantidades insuficientes, ambiguas, compradas o incompatibles', () => {
    const base = { purchaseQuantity: '30 unidad', unit: 'unidad', requiredAmount: 26, needsReview: false, status: 'pending' } as const;
    expect(suggestedPurchaseDraft({ ...base, needsReview: true })).toBeNull();
    expect(suggestedPurchaseDraft({ ...base, status: 'purchased' })).toBeNull();
    expect(suggestedPurchaseDraft({ ...base, purchaseQuantity: '25 unidad' })).toBeNull();
    expect(suggestedPurchaseDraft({ ...base, purchaseQuantity: '2 kg' })).toBeNull();
    expect(suggestedPurchaseDraft({ ...base, purchaseQuantity: null })).toBeNull();
  });
});
