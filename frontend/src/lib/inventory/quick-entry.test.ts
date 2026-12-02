import { describe, expect, it } from 'vitest';
import { ingredientSuggestions, suggestedIngredientUnit } from './quick-entry';

describe('entrada rápida de ingredientes', () => {
  it('uses existing spellings and accents, deduplicates and bounds suggestions', () => {
    const rows = [{ ingredient_name: 'Azúcar', unit: 'g' }, { ingredient_name: 'Azucar', unit: 'g' }];
    expect(ingredientSuggestions(rows, 'azu')).toEqual(['Azúcar']);
    expect(ingredientSuggestions([], '')).toHaveLength(12);
    expect(ingredientSuggestions([], 'zzzzz')).toEqual([]);
  });
  it('prefers the household unit and does not infer ambiguous or unknown units', () => {
    const rows = [{ ingredient_name: 'Arroz', unit: 'g' }];
    expect(suggestedIngredientUnit(rows, ' arroz ')).toBe('g');
    expect(suggestedIngredientUnit([...rows, { ingredient_name: 'Arroz', unit: 'kg' }], 'Arroz')).toBeNull();
    expect(suggestedIngredientUnit([{ ingredient_name: 'Arroz', unit: null }], 'Arroz')).toBeNull();
    expect(suggestedIngredientUnit([], 'Huevos')).toBe('unidad');
    expect(suggestedIngredientUnit([], 'Salsa casera')).toBeNull();
  });
});
