import { describe, expect, it } from 'vitest';
import { recipeMeasureInput } from './recipe-measure';
import { volumeEquivalents } from './volume-equivalents';

describe('equivalencias de volumen para recetas', () => {
  it('muestra cucharadas, cucharaditas y taza sin elegir alimento', () => {
    expect(volumeEquivalents({ amount: '30', unit: 'ml' }, 'us-kitchen'))
      .toEqual(['2 cucharadas', '6 cucharaditas', '⅛ de taza']);
    expect(volumeEquivalents({ amount: '15', unit: 'ml' }, 'us-kitchen'))
      .toEqual(['1 cucharada', '3 cucharaditas', '1/16 de taza']);
  });

  it('respeta el tamaño de las medidas elegido', () => {
    expect(volumeEquivalents({ amount: '30', unit: 'ml' }, 'australian-kitchen'))
      .toEqual(['1½ cucharadas', '6 cucharaditas', '≈ 0,12 taza']);
    expect(volumeEquivalents({ amount: '1', unit: 'cup' }, 'metric-kitchen'))
      .toEqual(['250 ml', '16⅔ cucharadas', '50 cucharaditas']);
  });

  it('acepta cantidades explícitas importadas y rechaza datos dudosos', () => {
    expect(recipeMeasureInput({ name: 'Vinagre', quantity: '30ml' })).toEqual({ amount: '30', unit: 'ml' });
    expect(recipeMeasureInput({ name: 'Vinagre', quantity: '30 ml', unit: 'ml' })).toEqual({ amount: '30', unit: 'ml' });
    expect(recipeMeasureInput({ name: 'Aceite', quantity: '1/2', unit: 'cda.' })).toEqual({ amount: '1/2', unit: 'tablespoon' });
    expect(recipeMeasureInput({ name: 'Vinagre', quantity: '30 ml', unit: 'kg' })).toBeNull();
    expect(recipeMeasureInput({ name: 'Sal', quantity: 'al gusto', unit: 'ml' })).toBeNull();
    expect(volumeEquivalents({ amount: '0', unit: 'ml' }, 'us-kitchen')).toEqual([]);
  });
});
