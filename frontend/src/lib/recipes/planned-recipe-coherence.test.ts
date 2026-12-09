import { describe, expect, it } from 'vitest';
import { hasExcessiveStepQuantity, hasUndeclaredCommonIngredient, matchesPlannedIngredients } from './planned-recipe-coherence';
import type { StructuredRecipeIngredient } from './structured-ingredients';

function row(name: string, quantity: number | null, unit: string | null, exact_quantity_text?: string): StructuredRecipeIngredient {
  return { name, normalized_name: name, quantity, unit, optional_quantity_text: null, category: null, estimated_cost_optional: null, structured: quantity !== null && unit !== null, ...(exact_quantity_text === undefined ? {} : { exact_quantity_text }) };
}

describe('planned recipe coherence', () => {
  const plan = [{ name: 'Pollo', quantity: 200, unit: 'g' }, { name: 'Arroz', quantity: 100, unit: 'g' }];
  it('preserves names and exact physical amounts across equivalent units and order', () => {
    expect(matchesPlannedIngredients(plan, [row('arroz', 0.1, 'kg'), row('pollo', 200, 'gramos')])).toBe(true);
    expect(matchesPlannedIngredients(plan, [row('pollo', null, 'kg', '1/5'), row('arroz', 100, 'g')])).toBe(true);
  });
  it('rejects additions, omissions, wrong amounts and incompatible units', () => {
    const good = [row('pollo', 200, 'g'), row('arroz', 100, 'g')];
    expect(matchesPlannedIngredients(plan, [...good, row('sal', 1, 'g')])).toBe(false);
    expect(matchesPlannedIngredients(plan, good.slice(0, 1))).toBe(false);
    expect(matchesPlannedIngredients(plan, [good[0], row('arroz', 200, 'g')])).toBe(false);
    expect(matchesPlannedIngredients(plan, [good[0], row('arroz', 100, 'ml')])).toBe(false);
    expect(matchesPlannedIngredients(plan, [good[0], {...good[1], optional_quantity_text: 'al gusto'}])).toBe(false);
  });
  it('does not invent an amount that was unknown or match one row twice', () => {
    const unknown = [{ name: 'Sal', quantity: null, unit: null }];
    expect(matchesPlannedIngredients(unknown, [row('sal', null, null)])).toBe(true);
    expect(matchesPlannedIngredients(unknown, [row('sal', 1, 'g')])).toBe(false);
    expect(matchesPlannedIngredients([plan[0], plan[0]], [row('pollo', 200, 'g'), row('arroz', 100, 'g')])).toBe(false);
  });
  it('detects explicit step quantities above the declared amount without rejecting partial use', () => {
    const declared = [row('arroz', 100, 'g'), row('aceite de oliva', 10, 'ml')];
    expect(hasExcessiveStepQuantity('Agrega 200 g de arroz.', declared)).toBe(true);
    expect(hasExcessiveStepQuantity('Agrega 0,2 kg de arroz.', declared)).toBe(true);
    expect(hasExcessiveStepQuantity('Añade 20 ml de aceite de oliva.', declared)).toBe(true);
    expect(hasExcessiveStepQuantity('Agrega 100 g de arroz y 5 ml de aceite de oliva.', declared)).toBe(false);
    expect(hasExcessiveStepQuantity('Cocina durante 20 minutos.', declared)).toBe(false);
    expect(hasExcessiveStepQuantity('Agrega 150 g de arroz.', [row('arroz', 100, 'g'), row('arroz', 100, 'g')])).toBe(false);
    expect(hasExcessiveStepQuantity('Agrega 250 g de arroz.', [row('arroz', 100, 'g'), row('arroz', 100, 'g')])).toBe(true);
    expect(hasExcessiveStepQuantity('Agrega 150 g de arroz.', [row('arroz', 100, 'g'), row('arroz', null, null)])).toBe(false);
  });
  it('detects the observed undeclared ingredients in the preparation', () => {
    const declared = ['Pollo', 'Arroz', 'Cebolla', 'Ajo', 'Pimiento', 'Aceite de oliva'].map(name => ({name}));
    for (const extra of ['comino', 'tomates', 'sal', 'agua']) {
      expect(hasUndeclaredCommonIngredient('Agrega ' + extra + '.', declared)).toBe(true);
    }
    expect(hasUndeclaredCommonIngredient('Dora el pollo en aceite. Añade la cebolla, el ajo, el pimiento y el arroz.', declared)).toBe(false);
    expect(hasUndeclaredCommonIngredient('Cocina los huevos con tomates.', [{name: 'Huevo'}, {name: 'Tomate'}])).toBe(false);
  });
});
