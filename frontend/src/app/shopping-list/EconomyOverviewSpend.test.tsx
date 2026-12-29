import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { availableFoodBudget, EconomyOverview, type Overview } from './EconomyOverview';
import { recentMonths, subtractRecordedSpend } from '@/lib/inventory/household-spend';

const spend = (amount: string) => ({
  total: 1,
  covered: 1,
  subtotals: [{ currency: 'ARS' as const, amount }],
});

const data: Overview = {
  budget: {
    settings: {
      weekly: '30000.00',
      monthly: '100000.00',
      currency: 'ARS',
      timeZone: 'UTC',
    },
    canManage: true,
  },
  spend: {
    timeZone: 'UTC',
    week: { start: '2026-12-14', end: '2026-12-21' },
    month: { start: '2026-12-01', end: '2027-01-01' },
    weeklySpend: spend('10000.00'),
    monthlySpend: spend('35000.00'),
    fortnight: null,
    fortnightSpend: null,
  },
  household: {
    timeZone: 'UTC',
    week: { start: '2026-12-14', end: '2026-12-21' },
    month: { start: '2026-12-01', end: '2027-01-01' },
    year: { start: '2026-01-01', end: '2027-01-01' },
    weeklySpend: spend('5000.00'),
    monthlySpend: spend('15000.00'),
    fortnight: null,
    fortnightSpend: null,
    yearlySpend: spend('15000.00'),
  },
  total: { month: '2026-12', timeZone: 'UTC', ...spend('50000.00') },
  history: [
    { month: '2026-12', food: spend('35000.00'), household: spend('15000.00') },
    { month: '2026-11', food: spend('40000.00'), household: spend('10000.00') },
  ],
  savings: null,
  restock: [],
};

describe('economy overview spend breakdown', () => {
  it('presents food, household, supermarket total, available food budget and both histories', () => {
    const markup = renderToStaticMarkup(
      createElement(EconomyOverview, { data, onOpen: vi.fn() })
    );
    expect(markup).toContain('Alimentación');
    expect(markup).toContain('ARS 35.000');
    expect(markup).toContain('Productos del hogar');
    expect(markup).toContain('ARS 15.000');
    expect(markup).toContain('Total supermercado');
    expect(markup).toContain('ARS 50.000');
    expect(markup).toContain('Saldo del presupuesto alimenticio');
    expect(markup).toContain('ARS 65.000');
    expect(markup).toContain('Evolución histórica');
    expect(markup).toContain('2026-11');
    expect(markup).toContain('ARS 40.000');
  });

  it('keeps missing data explicit instead of inventing zero spending', () => {
    const markup = renderToStaticMarkup(
      createElement(EconomyOverview, { data: null, onOpen: vi.fn() })
    );
    expect(markup).toContain('Consultando…');
    expect(markup).not.toContain('Sin compras');
  });

  it('subtracts only household purchases from the general supermarket total per currency', () => {
    const general = {
      total: 2,
      covered: 2,
      subtotals: [
        { currency: 'ARS' as const, amount: '50000.00' },
        { currency: 'USD' as const, amount: '10.00' },
      ],
    };
    const household = spend('15000.00');
    expect(subtractRecordedSpend(general, household)).toEqual({
      total: 1,
      covered: 1,
      subtotals: [
        { currency: 'ARS', amount: '35000.00' },
        { currency: 'USD', amount: '10.00' },
      ],
    });
  });

  it('builds recent months in descending order and rejects invalid zones', () => {
    const months = recentMonths('UTC', 3, new Date('2026-01-15T12:00:00Z'));
    expect(months?.map((month) => month.month)).toEqual(['2026-01', '2025-12', '2025-11']);
    expect(recentMonths('Invalid/Zone', 3, new Date('2026-01-15T12:00:00Z'))).toBeNull();
  });
});

describe('salud del saldo alimenticio', () => {
  it('no presenta como disponible un saldo con compras sin importe', () => {
    const partial = { ...data, spend: { ...data.spend!, monthlySpend: {
      total: 78, covered: 0, subtotals: [],
    } } };
    expect(availableFoodBudget(partial)).toMatchObject({ value: 'Por confirmar' });
    expect(availableFoodBudget(partial).note).toContain('sin importe');
  });
  it('no convierte monedas ni suma sus importes al presupuesto', () => {
    const mixed = { ...data, spend: { ...data.spend!, monthlySpend: {
      total: 2, covered: 2, subtotals: [
        { currency: 'ARS' as const, amount: '35000.00' },
        { currency: 'USD' as const, amount: '20.00' },
      ],
    } } };
    expect(availableFoodBudget(mixed).value).toBe('Por confirmar');
  });
  it('distingue ausencia de compras y exceso conocido', () => {
    const empty = { ...data, spend: { ...data.spend!, monthlySpend: {
      total: 0, covered: 0, subtotals: [],
    } } };
    expect(availableFoodBudget(empty)).toMatchObject({ value: 'ARS 100.000' });
    expect(availableFoodBudget(empty).note).toContain('Sin compras registradas');
    const over = { ...data, spend: { ...data.spend!, monthlySpend: {
      total: 2, covered: 2, subtotals: [{ currency: 'ARS' as const, amount: '120000.00' }],
    } } };
    expect(availableFoodBudget(over)).toMatchObject({ value: 'ARS 20.000', note: 'Presupuesto mensual excedido' });
    const partialOver = { ...over, spend: { ...over.spend, monthlySpend: { ...over.spend.monthlySpend, total: 3 } } };
    expect(availableFoodBudget(partialOver)).toMatchObject({ value: 'Por confirmar' });
    expect(availableFoodBudget(partialOver).note).toContain('supera el límite');
  });
});
