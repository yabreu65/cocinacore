import { describe, expect, it } from 'vitest';
import { eligibleSwapDays, plannedCalendarDate, swapPlannedMeals, weeklyGroups } from './weekly-view';
import { parseStructuredMealPlanValue } from './structured-plan';
import type { StructuredMealPlan, StructuredMealType } from './structured-plan';
import type { MealConsumptionPayload } from './consumption';
import { validateAdaptivePlanReplacement } from './adaptive-planning';

function makePlan(dayCount = 30): StructuredMealPlan {
  return {
    period: dayCount === 7 ? 'week' : 'month', dayCount,
    days: Array.from({ length: dayCount }, (_, index) => ({
      dayIndex: index + 1, label: 'Día ' + (index + 1),
      meals: (['breakfast', 'lunch', 'dinner'] as const).map((mealType) => ({
        mealType, title: mealType + ' ' + (index + 1), description: null,
        prepMinutes: 20, ingredients: [{ name: 'arroz', quantity: index + 1, unit: 'g' }],
      })),
    })),
    schedule: { startDate: '2026-12-01', timeZone: 'America/Argentina/Buenos_Aires',
      confirmedAt: '2026-11-30T12:00:00.000Z', portionConfirmation: { peopleCount: 4, confirmedAt: '2026-11-30T12:00:00.000Z' } },
  };
}

describe('weekly overview and explicit meal exchange', () => {
  it('groups a month without dropping the final partial week', () => {
    const plan = makePlan();
    expect(weeklyGroups(plan).map((week) => week.length)).toEqual([7, 7, 7, 7, 2]);
    expect(plannedCalendarDate(plan, 30)).toBe('2026-12-30');
    expect(plannedCalendarDate({ ...plan, schedule: undefined }, 1)).toBeNull();
    expect(plannedCalendarDate(plan, 31)).toBeNull();
  });
  it('preserves the local calendar across a year boundary', () => {
    const plan = makePlan(7);
    plan.schedule!.startDate = '2026-12-30';
    expect(plannedCalendarDate(plan, 3)).toBe('2027-01-01');
  });
  it('exchanges just two whole meals, preserving schedule, quantities, portions and source', () => {
    const plan = makePlan(7);
    const original = JSON.stringify(plan);
    const result = swapPlannedMeals(plan, {}, 'lunch', 2, 3, new Date('2026-12-02T12:00:00Z'));
    expect(result).not.toBeNull();
    expect(result!.days[1].meals[1]).toEqual(plan.days[2].meals[1]);
    expect(result!.days[2].meals[1]).toEqual(plan.days[1].meals[1]);
    expect(result!.days[1].meals[0]).toEqual(plan.days[1].meals[0]);
    expect(result!.schedule).toEqual(plan.schedule);
    expect(validateAdaptivePlanReplacement(plan, result!, {}).valid).toBe(true);
    expect(JSON.stringify(plan)).toBe(original);
  });
  it('excludes past, cooked, linked, locked, identical and unconfirmed slots', () => {
    const plan = makePlan(7);
    const mealType: StructuredMealType = 'lunch';
    plan.days[3].meals[1].recipeRef = { recipeId: 'recipe', versionId: 'version' };
    const consumptions: MealConsumptionPayload = { '3:lunch': { consumedAt: '2026-12-02T12:00:00Z', dayIndex: 3, mealType, mealTitle: 'Comida', decrements: [], skipped: [] } };
    const now = new Date('2026-12-02T12:00:00Z');
    expect(eligibleSwapDays(plan, consumptions, mealType, now, ['5:lunch']).map((day) => day.dayIndex)).toEqual([2, 6, 7]);
    for (const target of [1, 2, 3, 4, 5, 8]) expect(swapPlannedMeals(plan, consumptions, mealType, 2, target, now, ['5:lunch'])).toBeNull();
    expect(swapPlannedMeals({ ...plan, schedule: undefined }, {}, mealType, 2, 6, now)).toBeNull();
    plan.days[5].meals[1] = plan.days[1].meals[1];
    expect(swapPlannedMeals(plan, {}, mealType, 2, 6, now)).toBeNull();
  });
});

it('retains the proposed date without confirming it and permits only whole-meal exchanges in the draft', () => {
  const raw = makePlan(7);
  const draft = { ...raw, days: raw.days.map((day, index) => ({ ...day, label: ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'][index] })), schedule: undefined, proposedStartDate: '2026-12-30' };
  const parsed = parseStructuredMealPlanValue(draft, 'week');
  expect(parsed.success).toBe(true);
  if (!parsed.success) throw new Error('invalid draft');
  expect(parsed.plan.schedule).toBeUndefined();
  expect(plannedCalendarDate(parsed.plan, 3)).toBe('2027-01-01');
  const swapped = swapPlannedMeals(parsed.plan, {}, 'lunch', 1, 2, new Date('2026-12-08'));
  expect(swapped).not.toBeNull();
  expect(validateAdaptivePlanReplacement(parsed.plan, swapped!, {}).valid).toBe(true);
  expect(validateAdaptivePlanReplacement(parsed.plan, { ...swapped!, proposedStartDate: '2027-01-05' }, {}).valid).toBe(false);
  expect(parseStructuredMealPlanValue({ ...draft, proposedStartDate: '2026-02-30' }, 'week').success).toBe(false);
});
