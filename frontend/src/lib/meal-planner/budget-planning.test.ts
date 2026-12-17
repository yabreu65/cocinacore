import { describe, expect, it } from 'vitest';
import {
  assessPurchaseBudget,
  budgetGenerationInstructions,
  purchaseNowTarget,
  type BudgetTarget,
  type HistoricalPrice,
} from './budget-planning';
import { encodePurchasePrice } from '@/lib/inventory/purchase-price';
import type { BudgetSpend } from '@/lib/inventory/household-budget';
import type { PredictiveShoppingProposal, PredictiveShoppingItem } from './predictive-shopping';
const empty = { total: 0, covered: 0, subtotals: [] };
const spend: BudgetSpend = {
  timeZone: 'UTC',
  week: { start: '2026-12-14', end: '2026-12-21' },
  month: { start: '2026-12-01', end: '2027-01-01' },
  weeklySpend: { total: 1, covered: 1, subtotals: [{ currency: 'ARS', amount: '80.00' }] },
  monthlySpend: { total: 2, covered: 2, subtotals: [{ currency: 'ARS', amount: '280.00' }] },
};
const settings = { weekly: '150.00', monthly: '330.00', currency: 'ARS' as const, timeZone: 'UTC' };
const target = purchaseNowTarget(settings, spend)!;
const item: PredictiveShoppingItem = {
  normalizedName: 'arroz',
  ingredientName: 'Arroz',
  requiredQuantity: 2000,
  availableQuantity: 1500,
  quantityToBuy: 500,
  unit: 'g',
  status: 'buy',
  usedInRecipes: [],
  estimatedCost: 999999,
  alreadyPresent: false,
  shoppingStatus: null,
  transferCompleted: false,
  existingShoppingSources: [],
};
function proposal(
  items: PredictiveShoppingItem[],
  status: 'ready' | 'unknown' = 'ready'
): PredictiveShoppingProposal {
  return {
    status,
    horizonDays: 7,
    timeZone: 'UTC',
    fromDate: '2026-12-15',
    throughDate: '2026-12-21',
    scheduledMealCount: 21,
    consumedMealCount: 0,
    sourceFingerprint: 'fixture',
    items,
    cost: {
      status: 'complete',
      estimatedTotal: 999999,
      knownItemCount: items.length,
      itemCount: items.length,
    },
  };
}
const lots = [
  {
    ingredient_name: 'Arroz',
    estimated_unit_price: '80',
    price_currency: 'ARS',
    price_reference_quantity: '1',
    price_reference_unit: 'kg',
  },
];
function history(amount: string, currency: 'ARS' | 'USD' = 'ARS', unit = 'kg'): HistoricalPrice {
  return {
    normalized_name: 'arroz',
    quantity: '1',
    unit,
    notes: encodePurchasePrice({ amount, currency }),
    created_at: '2026-12-10T00:00:00Z',
  };
}
describe('budget-guided menu', () => {
  it('uses the smaller independent weekly/monthly balance', () => {
    expect(target.amount).toBe('50.00');
    expect(purchaseNowTarget({ ...settings, monthly: null }, spend)?.amount).toBe('70.00');
    expect(purchaseNowTarget({ ...settings, weekly: null, monthly: null }, spend)).toBeNull();
    expect(purchaseNowTarget({ ...settings, timeZone: 'America/Caracas' }, spend)).toBeNull();
  });
  it('also respects the active fourteen-day budget when calculating the purchasing target', () => {
    const configured = { ...settings, fortnight: '125.00', fortnightStart: '2026-12-01' };
    const active = { ...spend, fortnight: { start: '2026-12-15', end: '2026-12-29' }, fortnightSpend: { total: 1, covered: 1, subtotals: [{ currency: 'ARS' as const, amount: '100.00' }] } };
    expect(purchaseNowTarget(configured, active)?.amount).toBe('25.00');
    expect(purchaseNowTarget({ ...configured, weekly: null, monthly: null }, active)?.amount).toBe('25.00');
    expect(purchaseNowTarget({ ...configured, weekly: null, monthly: null }, { ...active, fortnight: null, fortnightSpend: null })).toBeNull();
  });
  it('clamps overspending including negative cents to zero and flags incomplete spend', () => {
    expect(purchaseNowTarget({ ...settings, weekly: '79.75' }, spend)).toMatchObject({
      amount: '0.00',
      incompleteSpend: true,
    });
    expect(
      purchaseNowTarget(settings, {
        ...spend,
        weeklySpend: {
          total: 3,
          covered: 2,
          subtotals: [
            { currency: 'ARS', amount: '80.00' },
            { currency: 'USD', amount: '2.00' },
          ],
        },
      })
    ).toMatchObject({ incompleteSpend: true });
  });
  it('gives the model the actual target and recorded references without claiming compliance', () => {
    const prompt = budgetGenerationInstructions(target, lots, [history('100')]);
    expect(prompt).toContain('50.00 ARS');
    expect(prompt).toContain('"arroz": 80 ARS por 1 kg');
    expect(prompt).toContain('No reduzcas porciones');
    expect(prompt).toContain('ni afirmes cumplimiento del presupuesto');
    expect(budgetGenerationInstructions(target, [], [history('100', 'USD')])).not.toContain(
      '100 USD'
    );
  });
  it('costs only missing stock in the selected currency, not legacy estimate or whole ingredient quantity', () => {
    expect(assessPurchaseBudget(target, proposal([item]), lots, [])).toMatchObject({
      status: 'within',
      cost: { status: 'complete', amount: '40.00' },
    });
  });
  it('uses compatible historic actual purchase prices when pantry price is missing', () => {
    expect(
      assessPurchaseBudget(
        target,
        proposal([item]),
        [],
        [history('500', 'USD'), history('500', 'ARS', 'l'), history('120')]
      )
    ).toMatchObject({ status: 'over', cost: { amount: '60.00' } });
    expect(assessPurchaseBudget(target, proposal([item]), lots, [history('120')])).toMatchObject({
      status: 'within',
      cost: { amount: '40.00' },
    });
  });
  it('does not assert compliance when prices, quantities or registered spending are incomplete', () => {
    expect(assessPurchaseBudget(target, proposal([item]), [], [])).toMatchObject({
      status: 'incomplete',
      cost: { amount: null },
    });
    expect(
      assessPurchaseBudget(
        target,
        proposal([item, { ...item, ingredientName: 'Sal', status: 'review', quantityToBuy: null }]),
        lots,
        []
      )
    ).toMatchObject({ status: 'incomplete', cost: { status: 'partial', amount: '40.00' } });
    expect(
      assessPurchaseBudget({ ...target, incompleteSpend: true }, proposal([item]), lots, []).status
    ).toBe('incomplete');
    expect(
      assessPurchaseBudget(
        target,
        proposal([item, { ...item, status: 'review', quantityToBuy: null }]),
        [],
        [history('120')]
      ).status
    ).toBe('over');
  });
  it('does not treat unconfirmed plans as free and handles fully covered menus', () => {
    expect(assessPurchaseBudget(target, proposal([], 'unknown'), lots, [])).toMatchObject({
      status: 'unavailable',
      cost: null,
    });
    expect(assessPurchaseBudget(target, proposal([]), lots, [])).toMatchObject({
      status: 'within',
      cost: { amount: '0.00' },
    });
  });
  it('handles zero-decimal CLP costs without mixing the minor units', () => {
    const clp = purchaseNowTarget(
      { ...settings, currency: 'CLP', weekly: '100', monthly: null },
      { ...spend, weeklySpend: empty }
    ) as BudgetTarget;
    expect(
      assessPurchaseBudget(
        clp,
        proposal([item]),
        [{ ...lots[0], price_currency: 'CLP', estimated_unit_price: '200' }],
        []
      )
    ).toMatchObject({ status: 'within', cost: { amount: '100' } });
    expect(
      assessPurchaseBudget(
        clp,
        proposal([item]),
        [{ ...lots[0], price_currency: 'CLP', estimated_unit_price: '202' }],
        []
      )
    ).toMatchObject({ status: 'over', cost: { amount: '101' } });
  });
});

it('matches historical plural names without rewriting purchase history', () => {
  const eggs = {
    ...item,
    ingredientName: 'Huevo',
    normalizedName: 'huevo',
    quantityToBuy: 2,
    unit: 'unidad',
  };
  const historical = { ...history('12', 'ARS', 'unidad'), normalized_name: 'huevos' };
  expect(assessPurchaseBudget(target, proposal([eggs]), [], [historical])).toMatchObject({
    status: 'within',
    cost: { status: 'complete', amount: '24.00' },
  });
});
