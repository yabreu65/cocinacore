import { describe, expect, it } from 'vitest';
import { cookingQuantityLabel } from './cooking-quantity-display';

describe('cooking quantity labels', () => {
  it('formats fractions and plural units for the cooking view', () => {
    expect(cookingQuantityLabel(2 / 3, 'unidad')).toBe('≈ 0,67 unidad');
    expect(cookingQuantityLabel(4, 'cucharada')).toBe('4 cucharadas');
    expect(cookingQuantityLabel(1, 'porción')).toBe('1 porción');
    expect(cookingQuantityLabel(6, 'porción')).toBe('6 porciones');
    expect(cookingQuantityLabel(0, 'unidad')).toBe('0 unidades');
    expect(cookingQuantityLabel(NaN, 'g')).toBe('—');
  });
});
