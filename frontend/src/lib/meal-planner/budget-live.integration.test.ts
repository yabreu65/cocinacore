import { describe, expect, it } from 'vitest';
import { generateOpenAIResponse } from '@/lib/ai/openai-generation';
import { getOpenAIModel } from '@/lib/ai/openai-config';
import {
  buildStructuredMealPlanInstructions,
  parseStructuredMealPlanResponse,
  structuredMealPlanResponseJsonSchema,
  hasRestrictedMealPlanContent,
} from './structured-plan';
import {
  assessPurchaseBudget,
  budgetGenerationInstructions,
  type BudgetTarget,
} from './budget-planning';
import { buildPredictiveShoppingProposal } from './predictive-shopping';
import type { RecipeInventoryItemRow } from '@/lib/db/types';

describe.runIf(process.env.CC_BUDGET_LIVE_TEST === '1')('Opt-in synthetic economic menu', () => {
  it('generates a seven-day menu and evaluates actual missing ingredients without invented prices', async () => {
    const now = new Date('2026-12-15T12:00:00Z');
    const target: BudgetTarget = {
      currency: 'ARS',
      amount: '25000.00',
      incompleteSpend: false,
      timeZone: 'UTC',
      week: { start: '2026-12-14', end: '2026-12-21' },
      month: { start: '2026-12-01', end: '2027-01-01' },
    };
    const items = [
      ['Arroz', '2', 'kg', '2000'],
      ['Lentejas', '1', 'kg', '3500'],
      ['Huevos', '8', 'unidad', '250'],
      ['Avena', '0.5', 'kg', '3000'],
      ['Leche', '1', 'l', '1800'],
      ['Papas', '2', 'kg', '1200'],
      ['Zanahoria', '1', 'kg', '1000'],
      ['Cebolla', '1', 'kg', '1200'],
      ['Tomate', '1', 'kg', '1800'],
      ['Pollo', '1', 'kg', '6500'],
      ['Manzana', '1', 'kg', '2000'],
      ['Banana', '1', 'kg', '2200'],
      ['Aceite', '0.3', 'l', '4500'],
      ['Sal', '0.2', 'kg', '1200'],
      ['Agua', '10', 'l', '0'],
      ['Harina', '1', 'kg', '1500'],
    ] as const;
    const inventory: RecipeInventoryItemRow[] = items.map(
      ([name, quantity, unit, price], index) => ({
        id: 'fixture-' + index,
        tenant_id: 'synthetic',
        user_id: 'synthetic',
        ingredient_name: name,
        quantity,
        unit,
        category: null,
        expiration_date: '2026-12-31',
        estimated_unit_price: Number(price),
        price_currency: 'ARS',
        price_reference_quantity: '1',
        price_reference_unit: unit,
        purchase_location: null,
        low_stock_threshold: null,
        normalized_name: null,
        notes: null,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
    );
    const prompt = [
      'Menú familiar casero en español para dos adultos, 21 comidas variadas y suficientes. Excluir maní y derivados. Usar preferentemente los nombres exactos de los ingredientes de esta despensa sintética. Si un alimento adicional es necesario, declararlo sin inventar precio.',
      'Existencias ficticias: ' +
        items.map(([name, qty, unit]) => name + ': ' + qty + ' ' + unit).join('; '),
      buildStructuredMealPlanInstructions('week', 2, 45),
      budgetGenerationInstructions(target, inventory, []),
      JSON.stringify(structuredMealPlanResponseJsonSchema),
    ].join('\n');
    const result = await generateOpenAIResponse({
      model: getOpenAIModel(),
      prompt,
      max_output_tokens: 8192,
      timeoutMs: 90000,
      format: { type: 'json_object' },
    });
    const parsed = parseStructuredMealPlanResponse(result.text, 'week');
    if (!parsed.success) throw new Error('Invalid menu contract: ' + parsed.reason);
    expect(parsed.plan.days).toHaveLength(7);
    expect(parsed.plan.days.every((day) => day.meals.length === 3)).toBe(true);
    expect(hasRestrictedMealPlanContent(parsed.plan, ['maní'])).toBe(false);
    parsed.plan.schedule = {
      startDate: '2026-12-15',
      timeZone: 'UTC',
      confirmedAt: now.toISOString(),
      portionConfirmation: { peopleCount: 2, confirmedAt: now.toISOString() },
    };
    const proposal = buildPredictiveShoppingProposal({
      plan: parsed.plan,
      inventoryItems: inventory,
      shoppingItems: [],
      consumptionPayload: {},
      horizonDays: 7,
      now,
    });
    const assessment = assessPurchaseBudget(target, proposal, inventory, []);
    console.log(
      JSON.stringify({
        live: 'economic_menu',
        model: getOpenAIModel(),
        meals: 21,
        usage: result.usage,
        assessment,
        menu: parsed.plan.days.map((day) => day.meals.map((meal) => meal.title)),
        shortages: proposal.items.map((item) => ({
          name: item.ingredientName,
          quantity: item.quantityToBuy,
          unit: item.unit,
        })),
      })
    );
    expect(proposal.status).toBe('ready');
    expect(assessment.status).toBe('within');
  }, 110000);
});
