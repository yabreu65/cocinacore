import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import SmartMeasureQuantityHelp from './SmartMeasureQuantityHelp';
import SmartMeasureBudgetCalculator from '@/app/shopping-list/SmartMeasureBudgetCalculator';
import EstimatedIngredientCost from './EstimatedIngredientCost';

describe('SmartMeasure household help', () => {
  it('offers a collapsed help for explicit volume and hides it for ambiguous quantities', () => {
    const html = renderToStaticMarkup(<SmartMeasureQuantityHelp name="Harina" quantity="1,5" unit="taza" context="pantry" />);
    expect(html).toContain('Estimar gramos de Harina');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('Alimento de referencia');
    for (const unit of ['g', 'unidad', 'pizca']) {
      expect(renderToStaticMarkup(<SmartMeasureQuantityHelp name="Harina" quantity="1" unit={unit} context="shopping" />)).toBe('');
    }
  });
  it('keeps budget and price estimates optional until input is supplied', () => {
    const budget = renderToStaticMarkup(<SmartMeasureBudgetCalculator />);
    expect(budget).toContain('Calcular costo de un ingrediente');
    expect(budget).not.toContain('Estimar gramos de');
    const cost = renderToStaticMarkup(<EstimatedIngredientCost grams={{ numerator: '15', denominator: '1' }} />);
    expect(cost).toContain('Moneda del precio');
    expect(cost).not.toContain('Costo estimado');
  });
});
