import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PeriodBudget } from './BudgetPreview';
import type { BudgetSpend } from '@/lib/inventory/household-budget';

function render(spend: BudgetSpend['weeklySpend']) {
  return renderToStaticMarkup(createElement(PeriodBudget, {
    title: 'Presupuesto semanal', period: null, amount: '100', onAmount: () => {},
    currency: 'ARS', spend, disabled: false,
  }));
}

describe('saldo del presupuesto', () => {
  it('confirma el saldo cuando todas las compras tienen importe en la moneda elegida', () => {
    const html = render({ total: 1, covered: 1, subtotals: [{ currency: 'ARS', amount: '40.00' }] });
    expect(html).toContain('Saldo según compras registradas: ARS 60.00');
  });
  it('no muestra un saldo disponible con importes faltantes o monedas distintas', () => {
    const html = render({ total: 2, covered: 1, subtotals: [{ currency: 'USD', amount: '10.00' }] });
    expect(html).toContain('Saldo por confirmar');
    expect(html).toContain('Sin importes en ARS');
    expect(html).not.toContain('Saldo según compras registradas');
  });
  it('mantiene visible un exceso ya comprobado aunque falten importes', () => {
    const html = render({ total: 2, covered: 1, subtotals: [{ currency: 'ARS', amount: '120.00' }] });
    expect(html).toContain('Exceso conocido: ARS 20.00');
  });
  it('permite comparar con el límite si todavía no hay compras registradas', () => {
    expect(render({ total: 0, covered: 0, subtotals: [] })).toContain('Saldo según compras registradas: ARS 100.00');
  });
});
